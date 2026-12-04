"use client";

import { startTransition, useActionState, useRef } from "react";
import { achicar } from "@/lib/achicar-imagen";
import {
  editarPieImagenAction,
  moverImagenAction,
  quitarImagenAction,
  subirImagenesAction,
} from "./actions";

type Tipo = "isometrica" | "ambientacion";
export type ImagenVista = { id: string; tipo: "vista" | "ambientacion"; pie: string };

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

function Imagen({ cotizacionId, im, primera, ultima }: { cotizacionId: string; im: ImagenVista; primera: boolean; ultima: boolean }) {
  const [state, formAction, pending] = useActionState(editarPieImagenAction.bind(null, cotizacionId, im.id), undefined);
  return (
    <li className="rounded-md border border-border p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/cotizaciones/${cotizacionId}/imagenes/${im.id}`}
        alt={im.pie || "Imagen del diseño"}
        className="mx-auto max-h-56 w-auto max-w-full rounded bg-background object-contain"
      />
      <form action={formAction} className="mt-2 flex gap-2">
        <input name="pie" defaultValue={im.pie} placeholder="Pie de foto (sale debajo de la imagen en el PDF)" maxLength={300} className={inputClass} />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-md border border-border px-3 py-2 text-sm text-foreground hover:bg-surface-hover disabled:opacity-60"
        >
          {pending ? "…" : "Guardar"}
        </button>
      </form>
      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
        {!primera && (
          <button type="button" onClick={() => startTransition(() => void moverImagenAction(cotizacionId, im.id, "arriba"))} className="text-muted hover:text-foreground">
            ↑ Subir
          </button>
        )}
        {!ultima && (
          <button type="button" onClick={() => startTransition(() => void moverImagenAction(cotizacionId, im.id, "abajo"))} className="text-muted hover:text-foreground">
            ↓ Bajar
          </button>
        )}
        <button type="button" onClick={() => startTransition(() => void quitarImagenAction(cotizacionId, im.id))} className="text-danger hover:underline">
          Quitar
        </button>
        {state?.error && <span className="text-danger">{state.error}</span>}
        {state?.ok && <span className="text-success">Guardado.</span>}
      </div>
    </li>
  );
}

function Bloque({
  cotizacionId,
  tipo,
  titulo,
  ayuda,
  imagenes,
}: {
  cotizacionId: string;
  tipo: Tipo;
  titulo: string;
  ayuda: string;
  imagenes: ImagenVista[];
}) {
  const [state, formAction, pending] = useActionState(subirImagenesAction.bind(null, cotizacionId, tipo), undefined);
  const formRef = useRef<HTMLFormElement>(null);

  // Las fotos del celular pesan varios MB: se achican antes de enviarlas (el servidor admite ~4 MB por envío).
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const datos = new FormData(form);
    const archivos = datos.getAll("archivos").filter((f): f is File => f instanceof File && f.size > 0);
    datos.delete("archivos");
    for (const a of archivos) datos.append("archivos", a.type.startsWith("image/") ? await achicar(a) : a);
    startTransition(() => formAction(datos));
    form.reset();
  }

  return (
    <div className="rounded-md border border-border p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-foreground">{titulo}</h3>
        <span className="text-xs text-muted">{imagenes.length === 0 ? "Sin imágenes" : `${imagenes.length} ${imagenes.length === 1 ? "imagen" : "imágenes"}`}</span>
      </div>
      <p className="mb-2 text-xs text-muted">{ayuda}</p>

      {imagenes.length > 0 && (
        <ul className="mb-3 space-y-3">
          {imagenes.map((im, i) => (
            <Imagen key={`${im.id}-${im.pie}`} cotizacionId={cotizacionId} im={im} primera={i === 0} ultima={i === imagenes.length - 1} />
          ))}
        </ul>
      )}

      <form ref={formRef} onSubmit={enviar} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            name="archivos"
            multiple
            accept="image/jpeg,image/png"
            className="min-w-0 flex-1 text-sm text-muted file:mr-2 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-sm file:text-foreground"
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover disabled:opacity-60"
          >
            {pending ? "Subiendo..." : "Subir"}
          </button>
        </div>
        <input name="pie" placeholder="Pie de foto (solo si subes una imagen; con varias lo escribes después en cada una)" maxLength={300} className={inputClass} />
      </form>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && !state.error && <p className="mt-2 text-sm text-success">Imágenes guardadas.</p>}
    </div>
  );
}

export function ImagenesDiseno({ cotizacionId, imagenes }: { cotizacionId: string; imagenes: ImagenVista[] }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold text-foreground">
        Diseño propuesto <span className="font-normal text-muted">(páginas siguientes del PDF)</span>
      </h2>
      <p className="mb-3 text-xs text-muted">
        Sube todas las imágenes que necesites (JPG o PNG) y escribe el pie de foto de cada una. Si no subes ninguna, el PDF sale solo
        con la cotización. Salen en el orden en que las ves aquí.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <Bloque
          cotizacionId={cotizacionId}
          tipo="isometrica"
          titulo="Vistas con medidas"
          ayuda="Diagrama unilineal, plano o esquema con medidas."
          imagenes={imagenes.filter((i) => i.tipo === "vista")}
        />
        <Bloque
          cotizacionId={cotizacionId}
          tipo="ambientacion"
          titulo="Ambientación"
          ayuda="Fotos o renders de cómo quedará la instalación."
          imagenes={imagenes.filter((i) => i.tipo === "ambientacion")}
        />
      </div>
    </section>
  );
}
