"use client";

import { useActionState } from "react";
import { guardarPresupuestoAction } from "./actions";

const inputClass =
  "w-32 rounded-md border border-border bg-background px-3 py-1.5 text-right text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

export function PresupuestoForm({
  anio,
  mes,
  mesTexto,
  filas,
}: {
  anio: number;
  mes: number;
  mesTexto: string;
  filas: { categoriaId: string; nombre: string; presupuesto: number }[];
}) {
  const [state, formAction, pending] = useActionState(guardarPresupuestoAction.bind(null, anio, mes), undefined);
  return (
    <details className="rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-foreground">
        Cambiar el presupuesto mensual
      </summary>
      <form action={formAction} className="border-t border-border p-4">
        <p className="mb-3 text-xs text-muted">
          Lo que pongas rige desde {mesTexto} en adelante; los meses anteriores no cambian. Deja en 0 las categorías que no presupuestas.
        </p>
        <div className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
          {filas.map((f) => (
            <label key={f.categoriaId} className="flex items-center justify-between gap-3 text-sm text-foreground">
              {f.nombre}
              <input name={`p_${f.categoriaId}`} inputMode="numeric" defaultValue={String(f.presupuesto)} className={inputClass} />
            </label>
          ))}
        </div>
        {state?.error && <p className="mt-3 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
        {state?.ok && <p className="mt-3 rounded-md bg-success-bg px-3 py-2 text-sm text-success">{state.mensaje}</p>}
        <button
          type="submit"
          disabled={pending}
          className="mt-4 rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Guardando..." : "Guardar presupuesto"}
        </button>
      </form>
    </details>
  );
}
