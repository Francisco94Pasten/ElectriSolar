"use client";

import { useActionState, useState } from "react";
import { actualizarPublicacionAction, crearPublicacionAction } from "./actions";

const REDES = ["Instagram", "Facebook", "TikTok", "WhatsApp", "LinkedIn"];
const LIMITE_INSTAGRAM = 2200;

export type PublicacionInicial = {
  titulo: string;
  texto: string;
  hashtags: string | null;
  redes: string[];
  estado: "idea" | "borrador" | "programada" | "publicada";
  fecha: string | null;
  hora: string | null;
  cotizacionId: string | null;
  urlPublicacion: string | null;
  alcance: number | null;
  interacciones: number | null;
  notas: string | null;
};

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-sm font-medium text-foreground";

export function PublicacionForm({
  publicacionId,
  initial,
  trabajos,
}: {
  publicacionId?: string;
  initial: PublicacionInicial;
  trabajos: { id: string; numero: string; cliente: string | null }[];
}) {
  const accion = publicacionId ? actualizarPublicacionAction.bind(null, publicacionId) : crearPublicacionAction;
  const [state, formAction, pending] = useActionState(accion, undefined);
  const [texto, setTexto] = useState(initial.texto);
  const [hashtags, setHashtags] = useState(initial.hashtags ?? "");
  const [estado, setEstado] = useState(initial.estado);
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(hashtags.trim() ? `${texto}\n\n${hashtags.trim()}` : texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sin permiso del navegador: se puede copiar a mano desde el cuadro.
    }
  }

  return (
    <form action={formAction} className="space-y-4">
      <section className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className={labelClass}>Título (solo para ti, para encontrarla)</label>
          <input name="titulo" required defaultValue={initial.titulo} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Estado</label>
          <select
            name="estado"
            value={estado}
            onChange={(e) => setEstado(e.target.value as typeof estado)}
            className={inputClass}
          >
            <option value="idea">Idea</option>
            <option value="borrador">Borrador</option>
            <option value="programada">Programada</option>
            <option value="publicada">Publicada</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <div className="mb-1 flex items-center justify-between">
            <label className="text-sm font-medium text-foreground">Texto de la publicación</label>
            <span className={`text-xs ${texto.length > LIMITE_INSTAGRAM ? "text-danger" : "text-muted"}`}>
              {texto.length.toLocaleString("es-CL")} / {LIMITE_INSTAGRAM.toLocaleString("es-CL")} (límite de Instagram)
            </span>
          </div>
          <textarea
            name="texto"
            rows={8}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="sm:col-span-3">
          <label className={labelClass}>Hashtags</label>
          <input
            name="hashtags"
            value={hashtags}
            onChange={(e) => setHashtags(e.target.value)}
            placeholder="#energiasolar #electricidad #panelessolares"
            className={inputClass}
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="button"
            onClick={copiar}
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
          >
            {copiado ? "¡Copiado!" : "Copiar texto y hashtags"}
          </button>
        </div>

        <div className="sm:col-span-3">
          <span className={labelClass}>Redes</span>
          <div className="flex flex-wrap gap-4">
            {REDES.map((r) => (
              <label key={r} className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" name="redes" value={r} defaultChecked={initial.redes.includes(r)} />
                {r}
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className={labelClass}>Fecha {estado === "programada" ? "(obligatoria)" : ""}</label>
          <input type="date" name="fecha" defaultValue={initial.fecha ?? ""} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Hora</label>
          <input type="time" name="hora" defaultValue={initial.hora ?? ""} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Trabajo relacionado</label>
          <select name="cotizacionId" defaultValue={initial.cotizacionId ?? ""} className={inputClass}>
            <option value="">— Ninguno —</option>
            {trabajos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.numero}
                {t.cliente ? ` · ${t.cliente}` : ""}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3">
        <h2 className="text-sm font-semibold text-foreground sm:col-span-3">
          Después de publicar <span className="font-normal text-muted">(opcional)</span>
        </h2>
        <div className="sm:col-span-3">
          <label className={labelClass}>Enlace a la publicación</label>
          <input name="urlPublicacion" defaultValue={initial.urlPublicacion ?? ""} placeholder="https://..." className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Alcance</label>
          <input name="alcance" inputMode="numeric" defaultValue={initial.alcance ?? ""} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Interacciones</label>
          <input name="interacciones" inputMode="numeric" defaultValue={initial.interacciones ?? ""} className={inputClass} />
        </div>
        <div className="sm:col-span-3">
          <label className={labelClass}>Notas</label>
          <textarea name="notas" rows={2} defaultValue={initial.notas ?? ""} className={inputClass} />
        </div>
      </section>

      {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">Guardado.</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Guardando..." : publicacionId ? "Guardar cambios" : "Crear publicación"}
      </button>
    </form>
  );
}
