"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { responderPropuestaAction } from "../asistente/actions";

// Cambios que Claude Cowork propuso para esta cotización: no se aplican hasta que se aprueban aquí
// (o con los botones de Telegram).
export function PropuestasCowork({ propuestas }: { propuestas: { id: string; resumen: string }[] }) {
  const router = useRouter();
  const [trabajando, empezar] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);

  function responder(id: string, acepta: boolean) {
    setMensaje(null);
    empezar(async () => {
      const r = await responderPropuestaAction(id, acepta);
      setMensaje(r.respuesta ?? r.error ?? null);
      router.refresh();
    });
  }

  if (propuestas.length === 0 && !mensaje) return null;
  return (
    <section className="mb-4 space-y-3 rounded-lg border border-accent bg-surface p-4">
      <h2 className="text-sm font-semibold text-foreground">Cambios propuestos por Cowork</h2>
      {propuestas.map((p) => (
        <div key={p.id} className="space-y-2 rounded-md bg-background p-3">
          <p className="whitespace-pre-wrap text-sm text-foreground">{p.resumen}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={trabajando}
              onClick={() => responder(p.id, true)}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
            >
              Aplicar cambios
            </button>
            <button
              type="button"
              disabled={trabajando}
              onClick={() => responder(p.id, false)}
              className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover disabled:opacity-60"
            >
              Rechazar
            </button>
          </div>
        </div>
      ))}
      {mensaje && <p className="text-sm text-muted">{mensaje}</p>}
    </section>
  );
}
