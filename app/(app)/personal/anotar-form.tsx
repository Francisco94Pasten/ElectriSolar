"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { hoyEnChile } from "@/lib/fechas";
import { crearMovimientoPersonalAction, crearTransferenciaPersonalAction } from "./actions";

type Categoria = { id: string; nombre: string; tipo: "ingreso" | "egreso" };
type Opcion = { id: string; nombre: string };
type CuentaOpcion = Opcion & { tipo: "cuenta" | "tarjeta" | "linea" };
type Tipo = "egreso" | "ingreso" | "transferencia";

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-xs text-muted";

const TIPOS: { valor: Tipo; texto: string }[] = [
  { valor: "egreso", texto: "Egreso" },
  { valor: "ingreso", texto: "Ingreso" },
  { valor: "transferencia", texto: "Transferencia entre mis cuentas" },
];

export function AnotarForm({
  categorias,
  cuentas,
  categoriasTransferencia,
}: {
  categorias: Categoria[];
  cuentas: CuentaOpcion[];
  categoriasTransferencia: Opcion[];
}) {
  const [stateMov, actionMov, pendingMov] = useActionState(crearMovimientoPersonalAction, undefined);
  const [stateTransf, actionTransf, pendingTransf] = useActionState(crearTransferenciaPersonalAction, undefined);
  const [tipo, setTipo] = useState<Tipo>("egreso");
  const [cuentaId, setCuentaId] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const esTransferencia = tipo === "transferencia";
  const state = esTransferencia ? stateTransf : stateMov;
  const pending = esTransferencia ? pendingTransf : pendingMov;

  useEffect(() => {
    if (stateMov?.ok || stateTransf?.ok) formRef.current?.reset();
  }, [stateMov, stateTransf]);

  const opciones = categorias.filter((c) => c.tipo === tipo);
  const conTarjeta = tipo === "egreso" && cuentas.find((c) => c.id === cuentaId)?.tipo === "tarjeta";

  return (
    <form
      ref={formRef}
      onReset={() => setCuentaId("")}
      action={esTransferencia ? actionTransf : actionMov}
      className="grid grid-cols-2 items-end gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-6"
    >
      <div className="col-span-2 flex flex-wrap gap-x-4 gap-y-2 sm:col-span-6">
        {TIPOS.map((t) => (
          <label key={t.valor} className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="radio"
              name="tipo"
              value={t.valor}
              checked={tipo === t.valor}
              onChange={() => setTipo(t.valor)}
            />
            {t.texto}
          </label>
        ))}
      </div>

      <div>
        <label className={labelClass}>Fecha</label>
        <input type="date" name="fecha" required defaultValue={hoyEnChile()} className={inputClass} />
      </div>

      {esTransferencia ? (
        <>
          <div>
            <label className={labelClass}>Desde la cuenta</label>
            <select name="cuentaOrigenId" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                Elegir...
              </option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Hacia la cuenta</label>
            <select name="cuentaDestinoId" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                Elegir...
              </option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Categoría</label>
            <select name="categoriaId" defaultValue="" className={inputClass}>
              <option value="">Sin categoría</option>
              {categoriasTransferencia.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Monto</label>
            <input name="monto" inputMode="numeric" required className={inputClass} />
          </div>
          <div className="col-span-2 sm:col-span-6">
            <label className={labelClass}>Nota (opcional)</label>
            <input name="concepto" placeholder="Ej: Retiro para gastos de la semana" className={inputClass} />
          </div>
        </>
      ) : (
        <>
          <div className="col-span-2">
            <label className={labelClass}>Concepto</label>
            <input name="concepto" required placeholder="Ej: Supermercado" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Categoría</label>
            <select key={tipo} name="categoriaMovimientoId" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                Elegir...
              </option>
              {opciones.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre.replace(/^personal:\s*/i, "")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Valor</label>
            <input name="valor" inputMode="numeric" required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Cuenta</label>
            <select
              name="cuentaPersonalId"
              required
              defaultValue=""
              onChange={(e) => setCuentaId(e.target.value)}
              className={inputClass}
            >
              <option value="" disabled>
                Elegir...
              </option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          {conTarjeta ? (
            <>
              <input type="hidden" name="tipoPago" value="tarjeta" />
              <div>
                <label className={labelClass}>N° de cuotas</label>
                <input name="cuotas" type="number" min={1} max={60} defaultValue={1} required className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Valor de cada cuota</label>
                <input
                  name="valorCuota"
                  inputMode="numeric"
                  placeholder="Si no hay interés, déjalo vacío"
                  className={inputClass}
                />
              </div>
            </>
          ) : (
            <div>
              <label className={labelClass}>Cómo se pagó</label>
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
          )}
        </>
      )}

      {state?.error && (
        <p className="col-span-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger sm:col-span-6">{state.error}</p>
      )}
      <div className="col-span-2 sm:col-span-6">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending
            ? "Guardando..."
            : tipo === "egreso"
              ? "Anotar egreso"
              : tipo === "ingreso"
                ? "Anotar ingreso"
                : "Anotar transferencia"}
        </button>
        {esTransferencia && (
          <span className="ml-3 text-xs text-muted">No cuenta como gasto ni ingreso.</span>
        )}
      </div>
    </form>
  );
}
