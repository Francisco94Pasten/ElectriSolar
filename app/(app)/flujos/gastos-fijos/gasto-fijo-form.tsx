"use client";

import { useActionState, useRef, useEffect, useState } from "react";
import { crearGastoFijoAction, actualizarGastoFijoAction } from "./actions";
import { hoyEnChile } from "@/lib/fechas";

type CategoriaMovimiento = { id: string; nombre: string };

export function GastoFijoForm({
  categorias,
  gastoFijoId,
  initial,
  ambito = "negocio",
  cuentas = [],
}: {
  ambito?: "negocio" | "personal";
  cuentas?: { id: string; nombre: string }[];
  categorias: CategoriaMovimiento[];
  gastoFijoId?: string;
  initial?: {
    nombre: string;
    categoriaMovimientoId: string;
    montoMensual: string;
    fechaInicio: string;
    duracionTipo: "meses" | "indefinido";
    duracionMeses: number | null;
    cuentaPersonalId?: string | null;
    automatico?: boolean;
    moneda?: "CLP" | "UF";
    montoUf?: string | null;
    diaVencimiento?: number | null;
  };
}) {
  const accion = gastoFijoId
    ? actualizarGastoFijoAction.bind(null, gastoFijoId)
    : crearGastoFijoAction;
  const [state, formAction, pending] = useActionState(accion, undefined);
  const [duracionTipo, setDuracionTipo] = useState<"meses" | "indefinido">(
    initial?.duracionTipo ?? "indefinido",
  );
  const [moneda, setMoneda] = useState<"CLP" | "UF">(initial?.moneda === "UF" ? "UF" : "CLP");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && !gastoFijoId) formRef.current?.reset();
  }, [state, gastoFijoId]);

  const inputClass =
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
  const labelClass = "mb-1 block text-sm font-medium text-foreground";

  return (
    <form
      ref={formRef}
      action={formAction}
      className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3"
    >
      <input type="hidden" name="ambito" value={ambito} />
      <div>
        <label className={labelClass}>Nombre</label>
        <input
          name="nombre"
          required
          defaultValue={initial?.nombre}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Categoria</label>
        <select
          name="categoriaMovimientoId"
          required
          defaultValue={initial?.categoriaMovimientoId}
          className={inputClass}
        >
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      {ambito === "personal" && (
        <div>
          <label className={labelClass}>Moneda</label>
          <select
            name="moneda"
            value={moneda}
            onChange={(e) => setMoneda(e.target.value as "CLP" | "UF")}
            className={inputClass}
          >
            <option value="CLP">Pesos</option>
            <option value="UF">UF (el valor en pesos cambia cada mes)</option>
          </select>
        </div>
      )}
      {moneda === "UF" ? (
        <div>
          <label className={labelClass}>Cuota mensual en UF</label>
          <input type="hidden" name="montoMensual" value="0" />
          <input
            name="montoUf"
            type="number"
            step="0.0001"
            min="0"
            required
            defaultValue={initial?.montoUf ? Number(initial.montoUf) : undefined}
            placeholder="Ej: 8,1234"
            className={inputClass}
          />
        </div>
      ) : (
        <div>
          <label className={labelClass}>Monto mensual</label>
          <input
            name="montoMensual"
            type="number"
            step="any"
            required
            defaultValue={initial?.montoMensual}
            className={inputClass}
          />
        </div>
      )}

      <div>
        <label className={labelClass}>Fecha de inicio</label>
        <input
          name="fechaInicio"
          type="date"
          required
          defaultValue={initial?.fechaInicio ?? hoyEnChile()}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Duracion</label>
        <select
          name="duracionTipo"
          value={duracionTipo}
          onChange={(e) => setDuracionTipo(e.target.value as typeof duracionTipo)}
          className={inputClass}
        >
          <option value="indefinido">Indefinido</option>
          <option value="meses">N° de meses (cuotas)</option>
        </select>
      </div>
      {duracionTipo === "meses" && (
        <div>
          <label className={labelClass}>N° de meses</label>
          <input
            name="duracionMeses"
            type="number"
            step="1"
            min="1"
            defaultValue={initial?.duracionMeses ?? undefined}
            className={inputClass}
          />
        </div>
      )}

      {ambito === "personal" && (
        <>
          <div>
            <label className={labelClass}>Día de vencimiento (cada mes)</label>
            <input
              name="diaVencimiento"
              type="number"
              min="1"
              max="31"
              step="1"
              defaultValue={initial?.diaVencimiento ?? undefined}
              placeholder="Ej: 5"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Cuenta con que se paga</label>
            <select name="cuentaPersonalId" defaultValue={initial?.cuentaPersonalId ?? ""} className={inputClass}>
              <option value="">Sin cuenta (la elijo al pagar)</option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-foreground sm:col-span-2">
            <input type="checkbox" name="automatico" defaultChecked={initial?.automatico ?? false} />
            Se anota solo cada mes en esa cuenta (el día de vencimiento; si no lo pones, el de la fecha de inicio). Úsalo para tarjetas de crédito; los
            créditos se pagan a mano.
          </label>
        </>
      )}

      {state?.error && (
        <p className="sm:col-span-3 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && gastoFijoId && (
        <p className="sm:col-span-3 rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          Guardado.
        </p>
      )}

      <div className="sm:col-span-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending
            ? "Guardando..."
            : gastoFijoId
              ? "Guardar cambios"
              : "Crear gasto fijo"}
        </button>
      </div>
    </form>
  );
}
