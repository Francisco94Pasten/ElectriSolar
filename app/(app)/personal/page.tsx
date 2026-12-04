import Link from "next/link";
import { hoyEnChile } from "@/lib/fechas";
import { resumenPersonal } from "@/lib/services/personal";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { AdministrarForm } from "./administrar-form";
import { AnotarForm } from "./anotar-form";
import { Saldos } from "./saldos";
import { PresupuestoForm } from "./presupuesto-form";
import {
  asignarCuentaMovimientoAction,
  eliminarMovimientoPersonalAction,
  eliminarTransferenciaPersonalAction,
} from "./actions";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const $ = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

export default async function MisGastosPage({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string; mes?: string }>;
}) {
  const sp = await searchParams;
  const hoy = hoyEnChile();
  const anio = Number(sp.anio) || Number(hoy.slice(0, 4));
  const mes = Math.min(12, Math.max(1, Number(sp.mes) || Number(hoy.slice(5, 7))));
  const anios = Array.from({ length: 4 }, (_, i) => Number(hoy.slice(0, 4)) - i);

  const r = await resumenPersonal(anio, mes);
  const queda = r.totalPresupuesto - r.totalGastado;
  const balance = r.ingresos - r.totalGastado;
  const conMovimiento = r.filas.filter((f) => f.presupuesto > 0 || f.gastado > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">
            Mis gastos · {MESES[mes - 1]} {anio}
          </h1>
          <p className="text-xs text-muted">
            Solo tú ves esta pantalla. No se mezcla con la contabilidad del negocio.{" "}
            <Link href="/personal/fijos" className="text-accent hover:underline">
              Gastos fijos personales
            </Link>
          </p>
        </div>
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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Gastado</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{$(r.totalGastado)}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Presupuesto</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{$(r.totalPresupuesto)}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">
            {r.totalPresupuesto === 0 ? "Queda" : queda >= 0 ? "Te queda" : "Te pasaste"}
          </p>
          <p className={`mt-1 text-xl font-semibold ${r.totalPresupuesto === 0 ? "text-muted" : queda >= 0 ? "text-success" : "text-danger"}`}>
            {r.totalPresupuesto === 0 ? "—" : $(Math.abs(queda))}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Ingresos − gastos</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{$(balance)}</p>
          <p className="text-xs text-muted">Ingresos del mes: {$(r.ingresos)}</p>
        </div>
      </div>

      <Saldos filas={r.saldos.filas} total={r.saldos.total} sinCuenta={r.saldos.sinCuenta} />

      <AnotarForm
        categorias={r.categorias.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo }))}
        cuentas={r.cuentas.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo as "cuenta" | "tarjeta" | "linea" }))}
        categoriasTransferencia={r.categoriasTransferencia.map((c) => ({ id: c.id, nombre: c.nombre }))}
      />

      <AdministrarForm
        egresos={r.categorias.filter((c) => c.tipo === "egreso").map((c) => ({ id: c.id, nombre: c.nombre.replace(/^personal:\s*/i, "") }))}
        ingresos={r.categorias.filter((c) => c.tipo === "ingreso").map((c) => ({ id: c.id, nombre: c.nombre.replace(/^personal:\s*/i, "") }))}
        transferencias={r.categoriasTransferencia.map((c) => ({ id: c.id, nombre: c.nombre }))}
        cuentas={r.cuentas.map((c) => ({ id: c.id, nombre: c.nombre }))}
      />

      <section className="overflow-x-auto rounded-lg border border-border bg-surface">
        <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
          Presupuesto contra lo gastado
        </h2>
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Categoría</th>
              <th className="px-3 py-2 text-right">Presupuesto</th>
              <th className="px-3 py-2 text-right">Gastado</th>
              <th className="px-3 py-2 text-right">Diferencia</th>
              <th className="w-40 px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {conMovimiento.map((f) => {
              const dif = f.presupuesto - f.gastado;
              const pct = f.presupuesto > 0 ? Math.min(100, (f.gastado / f.presupuesto) * 100) : 0;
              const pasado = f.presupuesto > 0 && f.gastado > f.presupuesto;
              return (
                <tr key={f.categoriaId} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 text-foreground">{f.nombre}</td>
                  <td className="px-3 py-2 text-right text-muted">{f.presupuesto > 0 ? $(f.presupuesto) : "—"}</td>
                  <td className="px-3 py-2 text-right text-foreground">{$(f.gastado)}</td>
                  <td className={`px-3 py-2 text-right ${f.presupuesto === 0 ? "text-muted" : dif >= 0 ? "text-success" : "text-danger"}`}>
                    {f.presupuesto === 0 ? "sin presupuesto" : $(dif)}
                  </td>
                  <td className="px-3 py-2">
                    {f.presupuesto > 0 && (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-background">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, background: pasado ? "var(--danger)" : "var(--accent)" }}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {conMovimiento.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-sm text-muted">
                  Todavía no hay presupuesto ni gastos este mes. Anota un gasto arriba o define el presupuesto abajo.
                </td>
              </tr>
            )}
          </tbody>
          {conMovimiento.length > 0 && (
            <tfoot>
              <tr className="border-t border-border font-medium">
                <td className="px-3 py-2 text-foreground">Total</td>
                <td className="px-3 py-2 text-right text-foreground">{$(r.totalPresupuesto)}</td>
                <td className="px-3 py-2 text-right text-foreground">{$(r.totalGastado)}</td>
                <td className="px-3 py-2 text-right text-foreground">{r.totalPresupuesto > 0 ? $(queda) : "—"}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </section>

      <PresupuestoForm
        key={`${anio}-${mes}`}
        anio={anio}
        mes={mes}
        mesTexto={`${MESES[mes - 1].toLowerCase()} de ${anio}`}
        filas={r.filas.map((f) => ({ categoriaId: f.categoriaId, nombre: f.nombre, presupuesto: f.presupuesto }))}
      />

      <section className="overflow-x-auto rounded-lg border border-border bg-surface">
        <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
          Movimientos de {MESES[mes - 1].toLowerCase()}
        </h2>
        <table className="w-full text-sm">
          <tbody>
            {r.movimientos.map((m) => (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="whitespace-nowrap px-3 py-2 text-muted">
                  {new Date(m.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}
                </td>
                <td className="px-3 py-2 text-foreground">
                  {m.concepto}
                  <span className="block text-xs text-muted">
                    {(m.categoria ?? "").replace(/^personal:\s*/i, "")}
                    {m.cuentaId && ` · ${r.cuentas.find((c) => c.id === m.cuentaId)?.nombre ?? "cuenta quitada"}`}
                    {r.cuotasPorMovimiento[m.id]?.total > 1 &&
                      ` · ${r.cuotasPorMovimiento[m.id].total} cuotas de ${$(r.cuotasPorMovimiento[m.id].monto)}`}
                  </span>
                  {!m.cuentaId && r.cuentas.length > 0 && (
                    <form action={asignarCuentaMovimientoAction.bind(null, m.id)} className="mt-1 flex gap-1">
                      <select name="cuentaId" required defaultValue="" className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground">
                        <option value="" disabled>
                          Sin cuenta: elegir...
                        </option>
                        {r.cuentas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className="text-xs text-accent hover:underline">
                        Asignar
                      </button>
                    </form>
                  )}
                </td>
                <td className="px-3 py-2 capitalize text-muted">{m.tipoPago}</td>
                <td className={`px-3 py-2 text-right ${m.tipo === "ingreso" ? "text-success" : "text-foreground"}`}>
                  {m.tipo === "ingreso" ? "+" : ""}
                  {$(Number(m.valor))}
                </td>
                <td className="px-3 py-2 text-right">
                  <form action={eliminarMovimientoPersonalAction.bind(null, m.id)}>
                    <ConfirmSubmitButton
                      className="text-xs text-danger hover:underline"
                      confirmMessage={`¿Eliminar "${m.concepto}"? Esta acción no se puede deshacer.`}
                    >
                      Eliminar
                    </ConfirmSubmitButton>
                  </form>
                </td>
              </tr>
            ))}
            {r.movimientos.length === 0 && (
              <tr>
                <td className="px-3 py-6 text-center text-sm text-muted">Sin movimientos este mes.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="overflow-x-auto rounded-lg border border-border bg-surface">
        <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
          Transferencias entre mis cuentas · {MESES[mes - 1].toLowerCase()}
        </h2>
        <table className="w-full text-sm">
          <tbody>
            {r.transferencias.map((t) => (
              <tr key={t.id} className="border-b border-border last:border-0">
                <td className="whitespace-nowrap px-3 py-2 text-muted">
                  {new Date(t.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}
                </td>
                <td className="px-3 py-2 text-foreground">
                  {t.origen} → {t.destino}
                  <span className="block text-xs text-muted">
                    {[t.categoria, t.concepto].filter(Boolean).join(" · ") || "Sin categoría"}
                  </span>
                </td>
                <td className="px-3 py-2 text-right text-foreground">{$(Number(t.monto))}</td>
                <td className="px-3 py-2 text-right">
                  <form action={eliminarTransferenciaPersonalAction.bind(null, t.id)}>
                    <ConfirmSubmitButton
                      className="text-xs text-danger hover:underline"
                      confirmMessage="¿Eliminar esta transferencia? Esta acción no se puede deshacer."
                    >
                      Eliminar
                    </ConfirmSubmitButton>
                  </form>
                </td>
              </tr>
            ))}
            {r.transferencias.length === 0 && (
              <tr>
                <td className="px-3 py-6 text-center text-sm text-muted">Sin transferencias este mes.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
