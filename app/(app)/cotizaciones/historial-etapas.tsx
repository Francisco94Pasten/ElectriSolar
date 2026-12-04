"use client";

import { useActionState, useState } from "react";
import { diasEntre, ETAPAS, etapasEditables, textoDias, type EtapaCotizacion } from "@/lib/cotizaciones/etapas";
import { editarFechasEtapasAction } from "./actions";

const NOMBRE: Record<EtapaCotizacion, string> = {
  enviada: "Enviada",
  aceptada: "Aceptada",
  terminada: "Terminada",
  entregada: "Entregada",
};

const fmt = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

const inputClass =
  "rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

// Cuándo se llegó a cada etapa y cuánto pasó entre una y otra. Las fechas se
// pueden corregir a mano (trabajos anteriores a la app, olvidos).
export function HistorialEtapas({
  cotizacionId,
  estado,
  fechas,
}: {
  cotizacionId: string;
  estado: string;
  fechas: Record<EtapaCotizacion, string | null>;
}) {
  const [editando, setEditando] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: Parameters<typeof editarFechasEtapasAction>[1], fd: FormData) => {
      const r = await editarFechasEtapasAction(cotizacionId, prev, fd);
      if (r?.ok) setEditando(false);
      return r;
    },
    undefined,
  );

  const editables = etapasEditables(estado);
  if (editables.length === 0) return null;

  const hechas = ETAPAS.filter((e) => fechas[e]);
  const entregada = fechas.entregada;

  return (
    <section className="mb-4 rounded-lg border border-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Historial</h2>
        {!editando && (
          <button type="button" onClick={() => setEditando(true)} className="text-xs text-accent hover:underline">
            Editar fechas
          </button>
        )}
      </div>

      {editando ? (
        <form action={formAction} className="space-y-3">
          <div className="flex flex-wrap gap-3">
            {editables.map((e) => (
              <div key={e}>
                <label className="mb-1 block text-xs text-muted">{NOMBRE[e]}</label>
                <input type="date" name={e} defaultValue={fechas[e] ?? ""} className={inputClass} />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">Si dejas una fecha vacía, esa etapa queda sin fecha.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
            >
              {pending ? "Guardando..." : "Guardar fechas"}
            </button>
            <button type="button" onClick={() => setEditando(false)} className="text-sm text-muted hover:text-foreground">
              Cancelar
            </button>
            {state?.error && <span className="text-sm text-danger">{state.error}</span>}
          </div>
        </form>
      ) : hechas.length === 0 ? (
        <p className="text-sm text-muted">Todavía no hay fechas anotadas.</p>
      ) : (
        <>
          <ol className="flex flex-wrap items-stretch gap-y-3 text-sm">
            {hechas.map((e, i) => {
              const anterior = i > 0 ? hechas[i - 1] : null;
              return (
                <li key={e} className="flex items-center">
                  {anterior && (
                    <span className="mx-3 text-center text-xs text-muted">
                      → <span className="block text-foreground">{textoDias(diasEntre(fechas[anterior]!, fechas[e]!))}</span>
                    </span>
                  )}
                  <div className="rounded-md border border-border bg-background px-3 py-2">
                    <div className="text-xs text-muted">{NOMBRE[e]}</div>
                    <div className="text-foreground">{fmt(fechas[e]!)}</div>
                  </div>
                </li>
              );
            })}
          </ol>
          {entregada && fechas.enviada && (
            <p className="mt-3 text-sm text-muted">
              Desde que la enviaste hasta la entrega pasaron{" "}
              <span className="font-medium text-foreground">{textoDias(diasEntre(fechas.enviada, entregada))}</span>.
            </p>
          )}
        </>
      )}
    </section>
  );
}
