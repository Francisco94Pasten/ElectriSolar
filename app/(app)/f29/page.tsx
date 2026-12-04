import Link from "next/link";
import { hoyEnChile } from "@/lib/fechas";
import { desgloseIva } from "@/lib/contabilidad/iva";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { documentosDelMes, ivaPorMes, obtenerPagoF29, vencimientoF29 } from "@/lib/services/f29";
import { PagoF29 } from "./pago-f29";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const DOCUMENTO = {
  factura: "Factura",
  boleta: "Boleta",
  nota_credito: "Nota de crédito",
  sin_documento: "Sin documento",
} as const;

const $ = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

export default async function F29Page({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string; mes?: string }>;
}) {
  const sp = await searchParams;
  const hoy = hoyEnChile();
  const anio = Number(sp.anio) || Number(hoy.slice(0, 4));
  const mes = Math.min(12, Math.max(1, Number(sp.mes) || Number(hoy.slice(5, 7))));

  const [meses, docs, cfg, pago] = await Promise.all([
    ivaPorMes(anio),
    documentosDelMes(anio, mes),
    obtenerConfiguracion(),
    obtenerPagoF29(anio, mes),
  ]);
  const m = meses[mes - 1];
  const ivaPct = Number(cfg.ivaPct);
  const ppmPct = Number(cfg.ppmPct);
  const vence = vencimientoF29(anio, mes, cfg.diaVencimientoF29);
  const diasParaVencer = Math.round(
    (new Date(`${vence}T00:00:00Z`).getTime() - new Date(`${hoy}T00:00:00Z`).getTime()) / 86400000,
  );

  const anios = Array.from({ length: 4 }, (_, i) => Number(hoy.slice(0, 4)) - i);
  const hayMovimientos = docs.length > 0;
  const mesDeclarable = m.totalAPagar > 0 || m.remanenteSiguiente > 0 || hayMovimientos;

  const fila = (etiqueta: string, valor: number, opciones?: { fuerte?: boolean; nota?: string }) => (
    <tr className={`border-b border-border last:border-0 ${opciones?.fuerte ? "font-semibold" : ""}`}>
      <td className="px-3 py-2 text-foreground">
        {etiqueta}
        {opciones?.nota && <span className="block text-xs font-normal text-muted">{opciones.nota}</span>}
      </td>
      <td className="px-3 py-2 text-right text-foreground">{$(valor)}</td>
    </tr>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-lg font-semibold text-foreground">
          F29 de {MESES[mes - 1]} {anio}
        </h1>
        <form className="flex items-end gap-2">
          <div>
            <label className="mb-1 block text-xs text-muted">Mes</label>
            <select name="mes" defaultValue={mes} className={inputClass}>
              {MESES.map((nombre, i) => (
                <option key={nombre} value={i + 1}>
                  {nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Año</label>
            <select name="anio" defaultValue={anio} className={inputClass}>
              {anios.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            Ver
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Total a pagar</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{$(m.totalAPagar)}</p>
          <p className="mt-1 text-xs text-muted">
            IVA {$(m.ivaAPagar)} + PPM {$(m.ppm)}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">{pago ? "Vencía" : "Vence"}</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">
            {new Date(vence).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "long" })}
          </p>
          <p className={`mt-1 text-xs ${pago ? "text-success" : diasParaVencer < 0 ? "text-danger" : diasParaVencer <= 5 ? "text-warning" : "text-muted"}`}>
            {pago
              ? "Pagado"
              : diasParaVencer < 0
              ? `Pasó hace ${-diasParaVencer} días`
              : diasParaVencer === 0
                ? "Vence hoy"
                : `Faltan ${diasParaVencer} días`}{" "}
            · si cae en fin de semana o feriado, revisa la fecha en el SII
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Crédito que pasa al mes siguiente</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{$(m.remanenteSiguiente)}</p>
          <p className="mt-1 text-xs text-muted">Solo si el IVA de compras superó al de ventas</p>
        </div>
      </div>

      <PagoF29
        key={`${anio}-${mes}-${pago ? "pagado" : "pendiente"}`}
        anio={anio}
        mes={mes}
        calculado={m.totalAPagar}
        pago={pago ? { fechaPago: pago.fechaPago, monto: Number(pago.monto), nota: pago.nota } : null}
      />

      {!mesDeclarable && (
        <p className="rounded-lg border border-border bg-surface px-4 py-3 text-sm text-muted">
          Este mes no tiene movimientos del negocio. Los cobros de las cotizaciones y las compras de los
          trabajos aparecen aquí solos.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-border bg-surface">
          <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
            Cómo sale el cálculo
          </h2>
          <table className="w-full text-sm">
            <tbody>
              {fila("Ventas netas del mes", m.ventasNetas, { nota: "Facturas y boletas de venta, sin IVA" })}
              {fila(`IVA de ventas (${ivaPct}%) — débito`, m.debitoFiscal)}
              {fila("Compras netas con factura", m.comprasNetas)}
              {fila(`IVA de compras (${ivaPct}%) — crédito`, m.creditoFiscal)}
              {fila("Crédito de meses anteriores", m.remanenteAnterior, {
                nota: m.mes === 1 ? "Enero parte en $0: el remanente de diciembre no se conoce" : undefined,
              })}
              {fila("IVA a pagar", m.ivaAPagar, { fuerte: true, nota: "Débito − crédito − remanente (mínimo $0)" })}
              {fila(`PPM (${ppmPct}% de las ventas netas)`, m.ppm)}
              {fila("Total a pagar", m.totalAPagar, { fuerte: true })}
            </tbody>
          </table>
        </section>

        <section className="space-y-3">
          {m.comprasSinCredito > 0 && (
            <p className="rounded-lg bg-warning-bg px-4 py-3 text-sm text-warning">
              Compras sin factura este mes: {$(m.comprasSinCredito)}. Pagaste unos {$(m.ivaNoRecuperable)} de IVA
              que no se recupera, y eso le quita margen a los trabajos.
            </p>
          )}
          {m.ventasSinDocumento > 0 && (
            <p className="rounded-lg bg-warning-bg px-4 py-3 text-sm text-warning">
              Ventas sin factura ni boleta este mes: {$(m.ventasSinDocumento)}. No entran al F29 (no tienen IVA ni
              PPM calculado aquí).
            </p>
          )}
          <p className="rounded-lg border border-border bg-surface px-4 py-3 text-xs text-muted">
            Es un cálculo de referencia con lo anotado en la app: antes de declarar, cotéjalo con el Registro de
            Compras y Ventas del SII. Solo cuenta lo del negocio (lo personal no entra). Las notas de crédito
            restan; el SII no descuenta solas las recibidas.
          </p>
        </section>
      </div>

      <section className="overflow-x-auto rounded-lg border border-border bg-surface">
        <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
          Documentos de {MESES[mes - 1].toLowerCase()}
        </h2>
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Detalle</th>
              <th className="px-3 py-2">Documento</th>
              <th className="px-3 py-2 text-right">Anotado</th>
              <th className="px-3 py-2 text-right">Neto</th>
              <th className="px-3 py-2 text-right">IVA</th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => {
              const g = desgloseIva(d.tipo, d.tipoDocumento, Number(d.valor), ivaPct);
              return (
                <tr key={d.id} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 text-muted">
                    {new Date(d.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}
                  </td>
                  <td className="px-3 py-2 text-foreground">
                    <Link
                      href={`/flujos/${d.tipo === "ingreso" ? "ingresos" : "egresos"}/${d.id}`}
                      className="hover:text-accent hover:underline"
                    >
                      {d.concepto}
                    </Link>
                    <span className="block text-xs text-muted">
                      {d.tipo === "ingreso" ? "Venta" : "Compra"}
                      {d.numeroCotizacion ? ` · ${d.numeroCotizacion}` : d.esTaller ? " · taller" : ""}
                      {d.categoria ? ` · ${d.categoria}` : ""}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted">
                    {DOCUMENTO[d.tipoDocumento]}
                    {!g.entraAlF29 && <span className="block text-xs text-warning">no entra al F29</span>}
                  </td>
                  <td className="px-3 py-2 text-right text-muted">{$(Number(d.valor))}</td>
                  <td className="px-3 py-2 text-right text-foreground">{g.entraAlF29 ? $(g.neto) : "—"}</td>
                  <td className="px-3 py-2 text-right text-foreground">
                    {g.entraAlF29 ? $(d.tipo === "ingreso" ? g.iva : -g.iva) : "—"}
                  </td>
                </tr>
              );
            })}
            {docs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted">
                  Sin movimientos del negocio este mes.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="border-t border-border px-3 py-2 text-xs text-muted">
          En la columna IVA, las ventas suman (débito) y las compras restan (crédito).
        </p>
      </section>
    </div>
  );
}
