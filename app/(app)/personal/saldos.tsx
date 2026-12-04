"use client";

import { useActionState } from "react";
import { hoyEnChile } from "@/lib/fechas";
import { actualizarCuentaAction, guardarSaldoInicialAction } from "./actions";

export type FilaSaldo = {
  cuentaId: string;
  nombre: string;
  tipo: "cuenta" | "tarjeta" | "linea";
  diaCorte: number | null;
  diaPago: number | null;
  cupo: number | null;
  saldoInicial: number;
  saldoInicialFecha: string | null;
  ingresos: number;
  egresos: number;
  transferenciasEntrada: number;
  transferenciasSalida: number;
  saldo: number;
  deuda: number;
  disponible: number | null;
  proximosPagos: { fecha: string; monto: number }[];
};

const $ = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;
const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" });

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-xs text-muted";
const botonClass =
  "rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60";

const TIPO_TEXTO = { cuenta: "Cuenta", tarjeta: "Tarjeta de crédito", linea: "Línea de crédito" } as const;

function Mensaje({ state }: { state: { error?: string; ok?: boolean; mensaje?: string } | undefined }) {
  return (
    <div className="text-sm">
      {state?.error && <span className="text-danger">{state.error}</span>}
      {state?.ok && <span className="text-success">{state.mensaje}</span>}
    </div>
  );
}

function SaldoInicialForm({ fila }: { fila: FilaSaldo }) {
  const [state, formAction, pending] = useActionState(guardarSaldoInicialAction.bind(null, fila.cuentaId), undefined);
  const esDeuda = fila.tipo !== "cuenta";
  return (
    <form action={formAction} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
      <div>
        <label className={labelClass}>{esDeuda ? "Deuda inicial" : "Saldo inicial"}</label>
        <input
          name="saldo"
          inputMode="numeric"
          defaultValue={fila.saldoInicial ? String(esDeuda ? -fila.saldoInicial : fila.saldoInicial) : ""}
          placeholder="0"
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Vale desde el día</label>
        <input type="date" name="fecha" required defaultValue={fila.saldoInicialFecha ?? hoyEnChile()} className={inputClass} />
      </div>
      <div>
        <button type="submit" disabled={pending} className={botonClass}>
          {pending ? "Guardando..." : "Guardar"}
        </button>
      </div>
      <Mensaje state={state} />
    </form>
  );
}

function ConfigurarCuentaForm({ fila }: { fila: FilaSaldo }) {
  const [state, formAction, pending] = useActionState(actualizarCuentaAction.bind(null, fila.cuentaId), undefined);
  return (
    <form action={formAction} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-5">
      <div>
        <label className={labelClass}>Tipo</label>
        <select name="tipo" defaultValue={fila.tipo} className={inputClass}>
          {(Object.keys(TIPO_TEXTO) as (keyof typeof TIPO_TEXTO)[]).map((t) => (
            <option key={t} value={t}>
              {TIPO_TEXTO[t]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass}>Día de corte</label>
        <input name="diaCorte" type="number" min={1} max={31} defaultValue={fila.diaCorte ?? ""} className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Día de pago</label>
        <input name="diaPago" type="number" min={1} max={31} defaultValue={fila.diaPago ?? ""} className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Cupo</label>
        <input name="cupo" inputMode="numeric" defaultValue={fila.cupo ?? ""} className={inputClass} />
      </div>
      <div>
        <button type="submit" disabled={pending} className={botonClass}>
          {pending ? "Guardando..." : "Guardar"}
        </button>
      </div>
      <div className="col-span-2 sm:col-span-5">
        <Mensaje state={state} />
        <p className="text-xs text-muted">
          Corte y pago solo se usan en tarjetas de crédito; el cupo, en tarjetas y líneas de crédito. Cambiar las
          fechas afecta solo a las compras nuevas.
        </p>
      </div>
    </form>
  );
}

function Resumen({ f }: { f: FilaSaldo }) {
  const deudaTexto = f.tipo === "tarjeta" ? "Deuda" : "Usado";
  return (
    <>
      {f.tipo !== "cuenta" && (
        <div className="space-y-1 text-sm">
          <p className="text-foreground">
            {deudaTexto}: <strong>{$(f.deuda)}</strong>
            {f.disponible !== null && (
              <>
                {" · "}Cupo disponible: <strong>{$(f.disponible)}</strong> de {$(f.cupo ?? 0)}
              </>
            )}
          </p>
          {f.tipo === "tarjeta" && (
            <>
              <p className="text-xs text-muted">
                {f.diaCorte && f.diaPago
                  ? `Corta el ${f.diaCorte} y se paga el ${f.diaPago} de cada mes.`
                  : "Falta definir el día de corte y el de pago (abajo, en Configuración)."}
              </p>
              {f.proximosPagos.length > 0 ? (
                <ul className="text-sm text-foreground">
                  {f.proximosPagos.map((p) => (
                    <li key={p.fecha}>
                      A pagar el {fechaCorta(p.fecha)}: <strong>{$(p.monto)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">No hay cuotas por pagar anotadas.</p>
              )}
              <p className="text-xs text-muted">
                Los montos a pagar suman solo las compras anotadas aquí. Para pagar la tarjeta, anota una
                transferencia desde tu cuenta hacia ella.
              </p>
            </>
          )}
        </div>
      )}
      <p className="text-xs text-muted">
        {$(f.saldoInicial)} de {f.tipo === "cuenta" ? "saldo" : "deuda"} inicial
        {f.saldoInicialFecha
          ? ` (desde el ${new Date(f.saldoInicialFecha).toLocaleDateString("es-CL", { timeZone: "UTC" })})`
          : " (sin fecha: se cuenta todo lo anotado)"}
        {" + "}
        {$(f.ingresos)} ingresos {" − "}
        {$(f.egresos)} {f.tipo === "tarjeta" ? "en cuotas" : "egresos"} {" + "}
        {$(f.transferenciasEntrada)} recibido {" − "}
        {$(f.transferenciasSalida)} enviado
      </p>
    </>
  );
}

export function Saldos({ filas, total, sinCuenta }: { filas: FilaSaldo[]; total: number; sinCuenta: number }) {
  return (
    <section className="rounded-lg border border-border bg-surface">
      <h2 className="flex items-baseline justify-between border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
        <span>Saldos de mis cuentas</span>
        <span className="text-muted">Total {$(total)}</span>
      </h2>
      <ul>
        {filas.map((f) => (
          <li key={f.cuentaId} className="border-b border-border last:border-0">
            <details>
              <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="text-foreground">
                  {f.nombre}
                  {f.tipo !== "cuenta" && <span className="ml-2 text-xs text-muted">{TIPO_TEXTO[f.tipo]}</span>}
                </span>
                <span className="text-right">
                  <span className={`font-semibold ${f.saldo < 0 ? "text-danger" : "text-foreground"}`}>{$(f.saldo)}</span>
                  {f.tipo === "tarjeta" && f.proximosPagos[0] && (
                    <span className="block text-xs text-muted">
                      paga {$(f.proximosPagos[0].monto)} el {fechaCorta(f.proximosPagos[0].fecha)}
                    </span>
                  )}
                </span>
              </summary>
              <div className="space-y-4 border-t border-border bg-background px-3 py-3">
                <Resumen f={f} />
                <SaldoInicialForm fila={f} />
                <div className="border-t border-border pt-3">
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted">Configuración</p>
                  <ConfigurarCuentaForm fila={f} />
                </div>
              </div>
            </details>
          </li>
        ))}
        {filas.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Aún no hay cuentas.</li>}
      </ul>
      <p className="border-t border-border px-3 py-2 text-xs text-muted">
        Para que cuadre con el banco: abre cada cuenta, escribe el saldo real de un día y esa fecha; desde ahí la app
        suma y resta lo que anotes. En tarjetas y líneas de crédito escribe lo que debes.
        {sinCuenta > 0 &&
          ` Hay ${sinCuenta} movimiento${sinCuenta === 1 ? "" : "s"} sin cuenta que no entran a ningún saldo: asígnalos en la lista de movimientos.`}
      </p>
    </section>
  );
}
