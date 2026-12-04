"use client";

import { useActionState, useEffect, useRef } from "react";
import { quitarImagenAction, subirImagenesAction } from "./actions";

export function ImagenesPublicacion({
  publicacionId,
  imagenes,
}: {
  publicacionId: string;
  imagenes: { ruta: string; url: string }[];
}) {
  const [state, formAction, pending] = useActionState(subirImagenesAction.bind(null, publicacionId), undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold text-foreground">
        Imágenes <span className="font-normal text-muted">({imagenes.length} de 10)</span>
      </h2>
      <p className="mb-3 text-xs text-muted">
        JPG, PNG o WebP, hasta 8 MB cada una. Quedan guardadas para que las descargues al publicar.
      </p>

      {imagenes.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {imagenes.map((img, i) => (
            <div key={img.ruta} className="overflow-hidden rounded-md border border-border bg-background">
              {img.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Supabase que vence en 1 hora
                <img src={img.url} alt={`Imagen ${i + 1}`} className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center text-xs text-muted">No se pudo cargar</div>
              )}
              <div className="flex items-center justify-between px-2 py-1.5 text-xs">
                {img.url ? (
                  <a href={img.url} target="_blank" rel="noopener" className="text-accent hover:underline">
                    Abrir
                  </a>
                ) : (
                  <span />
                )}
                <form action={quitarImagenAction.bind(null, publicacionId, img.ruta)}>
                  <button type="submit" className="text-danger hover:underline">
                    Quitar
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}

      <form ref={formRef} action={formAction} className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          name="archivos"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="min-w-0 flex-1 text-sm text-muted file:mr-2 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-sm file:text-foreground"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover disabled:opacity-60"
        >
          {pending ? "Subiendo..." : "Subir"}
        </button>
      </form>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="mt-2 text-sm text-success">Imágenes guardadas.</p>}
    </section>
  );
}
