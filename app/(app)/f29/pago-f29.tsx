"use client";

import { useActionState } from "react";
import { hoyEnChile } from "@/lib/fechas";
import { quitarPagoF29Action, registrarPagoF29Action } from "./actions";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-xs text-muted";

export function PagoF29({
  anio,
  mes,
  calculado,
  pago,
}: {
  anio: number;
  mes: number;
  calculado: number;
  pago: { fechaPago: string; monto: number; nota: string | null } | null;
}) {
  const [state, formAction, pending] = useActionState(registrarPagoF29Action.bind(null, anio, mes), undefined);

  if (pago) {
    const diferencia = pago.monto - calculado;
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success bg-success-bg px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-success">
            F29 pagado el {new Date(pago.fechaPago).toLocaleDateString("es-CL", { timeZone: "UTC" })} por {$(pago.monto)}
          </p>
          <p className="text-xs text-muted">
            {diferencia === 0
              ? "Igual al cálculo de la app."
              : `El cálculo de la app daba ${$(calculado)}: pagaste ${$(Math.abs(diferencia))} ${diferencia > 0 ? "más" : "menos"}.`}
            {pago.nota ? ` · ${pago.nota}` : ""}
          </p>
        </div>
        <form action={quitarPagoF29Action.bind(null, anio, mes)}>
          <button type="submit" className="text-xs text-danger hover:underline">
            Quitar el pago
          </button>
        </form>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="grid grid-cols-2 items-end gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-5"
    >
      <p className="col-span-2 text-sm font-semibold text-foreground sm:col-span-5">
        ¿Ya pagaste este F29? Anótalo para que quede como pagado.
      </p>
      <div>
        <label className={labelClass}>Fecha de pago</label>
        <input type="date" name="fechaPago" required defaultValue={hoyEnChile()} className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Monto pagado</label>
        <input name="monto" inputMode="numeric" required defaultValue={String(Math.round(calculado))} className={inputClass} />
      </div>
      <div className="col-span-2">
        <label className={labelClass}>Nota (opcional)</label>
        <input name="nota" placeholder="Ej: folio, remanente, ajuste" className={inputClass} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Guardando..." : "Marcar como pagado"}
      </button>
      {state?.error && (
        <p className="col-span-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger sm:col-span-5">{state.error}</p>
      )}
    </form>
  );
}
