"use client";

import { useActionState, useState } from "react";
import { hoyEnChile } from "@/lib/fechas";
import { quitarCobroAction, registrarCobroAction } from "./actions";

type Cobro = {
  id: string;
  fecha: string;
  concepto: string;
  tipoPago: string;
  documento: string | null;
  cobradoConIva: number;
};

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-sm font-medium text-foreground";

const DOCUMENTO_TEXTO = {
  factura: "factura (se anota el neto; el IVA va aparte)",
  boleta: "boleta (IVA incluido)",
  no_aplica: "sin documento (sin IVA)",
} as const;

export function Cobros({
  cotizacionId,
  estado,
  documento,
  total,
  anticipo,
  cobros,
  cobradoTotal,
  categorias,
}: {
  cotizacionId: string;
  estado: "borrador" | "enviada" | "aceptada" | "rechazada" | "terminada" | "entregada";
  documento: "factura" | "boleta" | "no_aplica";
  total: number;
  anticipo: number;
  cobros: Cobro[];
  cobradoTotal: number;
  categorias: { id: string; nombre: string }[];
}) {
  const [state, formAction, pending] = useActionState(registrarCobroAction.bind(null, cotizacionId), undefined);
  const pendiente = Math.max(0, total - cobradoTotal);
  const [tipo, setTipo] = useState<"anticipo" | "saldo" | "total" | "otro">(cobradoTotal > 0 ? "saldo" : "anticipo");
  const sugerido = (t: typeof tipo) => (t === "anticipo" ? anticipo : t === "saldo" || t === "total" ? pendiente : 0);
  const [monto, setMonto] = useState(String(sugerido(tipo) || ""));

  const puedeCobrar = estado !== "borrador" && estado !== "rechazada";

  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          Cobros <span className="font-normal text-muted">(lo que paga el cliente)</span>
        </h2>
        <span className="text-sm text-muted">
          Cobrado {$(cobradoTotal)} de {$(total)}
          {pendiente > 0 ? ` · falta ${$(pendiente)}` : cobradoTotal >= total ? " · pagada completa" : ""}
        </span>
      </div>

      {cobros.length > 0 && (
        <div className="mb-4 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <tbody>
            {cobros.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0">
                <td className="py-2 pr-3 text-muted">
                  {new Date(c.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}
                </td>
                <td className="py-2 pr-3 text-foreground">
                  {c.concepto}
                  {c.documento && <span className="ml-2 text-xs text-muted">{c.documento}</span>}
                </td>
                <td className="py-2 pr-3 capitalize text-muted">{c.tipoPago}</td>
                <td className="py-2 pr-3 text-right text-foreground">{$(c.cobradoConIva)}</td>
                <td className="py-2 text-right">
                  <form action={quitarCobroAction.bind(null, cotizacionId, c.id)}>
                    <button type="submit" className="text-xs text-danger hover:underline">
                      Quitar
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {!puedeCobrar ? (
        <p className="text-sm text-muted">
          Los cobros se registran cuando la cotización está enviada. Al anotar el primero pasa a “aceptada” y
          sus materiales aparecen en Compras por trabajo.
        </p>
      ) : (
        <form action={formAction} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <div>
            <label className={labelClass}>Qué es</label>
            <select
              name="tipo"
              value={tipo}
              onChange={(e) => {
                const t = e.target.value as typeof tipo;
                setTipo(t);
                setMonto(sugerido(t) ? String(sugerido(t)) : "");
              }}
              className={inputClass}
            >
              <option value="anticipo">Anticipo</option>
              <option value="saldo">Saldo</option>
              <option value="total">Pago total</option>
              <option value="otro">Otro pago</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Monto (con IVA)</label>
            <input
              name="montoConIva"
              inputMode="numeric"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Fecha</label>
            <input type="date" name="fecha" required defaultValue={hoyEnChile()} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Cómo pagó</label>
            <select name="tipoPago" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                Elegir...
              </option>
              <option value="transferencia">Transferencia</option>
              <option value="efectivo">Efectivo</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>N° documento</label>
            <input name="documentoRef" placeholder="Opcional" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Categoría</label>
            <select name="categoriaMovimientoId" required defaultValue={categorias[0]?.id} className={inputClass}>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <p className="col-span-2 text-xs text-muted sm:col-span-6">
            Esta cotización va con {DOCUMENTO_TEXTO[documento]}. El cobro se anota solo en Ventas.
          </p>
          {state?.error && (
            <p className="col-span-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger sm:col-span-6">
              {state.error}
            </p>
          )}
          <div className="col-span-2 sm:col-span-6">
            <button
              type="submit"
              disabled={pending}
              className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-hover disabled:opacity-60"
            >
              {pending ? "Registrando..." : "Registrar cobro"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
