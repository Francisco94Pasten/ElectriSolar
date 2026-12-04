"use client";

import { useActionState, useEffect, useState } from "react";
import { hoyEnChile } from "@/lib/fechas";
import { pagarGastoFijoPersonalAction, valorUfAction } from "../actions";

type Cuenta = { id: string; nombre: string; tipo: "cuenta" | "tarjeta" | "linea"; saldo: number };
type Gasto = {
  id: string;
  nombre: string;
  categoriaNombre: string | null;
  monto: number;
  cuentaPersonalId: string | null;
  moneda: "CLP" | "UF";
  montoUf: number | null;
  vence: string | null;
};

const $ = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;

const inputClass =
  "rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-xs text-muted";

// "vence en 3 días", "vence hoy", "venció hace 2 días", con su color.
function estadoVencimiento(vence: string, hoy: string) {
  const dias = Math.round((Date.parse(vence) - Date.parse(hoy)) / 86400000);
  const fecha = new Date(vence).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" });
  if (dias < 0) return { texto: `venció el ${fecha} (hace ${-dias} día${dias === -1 ? "" : "s"})`, clase: "text-danger" };
  if (dias === 0) return { texto: `vence hoy (${fecha})`, clase: "text-warning" };
  if (dias <= 5) return { texto: `vence el ${fecha} (en ${dias} día${dias === 1 ? "" : "s"})`, clase: "text-warning" };
  return { texto: `vence el ${fecha}`, clase: "text-muted" };
}

function FilaPago({ gasto, cuentas }: { gasto: Gasto; cuentas: Cuenta[] }) {
  const [state, formAction, pending] = useActionState(pagarGastoFijoPersonalAction.bind(null, gasto.id), undefined);
  const [cuentaId, setCuentaId] = useState(gasto.cuentaPersonalId ?? "");
  const esUf = gasto.moneda === "UF" && gasto.montoUf !== null;
  const [fecha, setFecha] = useState(hoyEnChile());
  const [uf, setUf] = useState("");
  const [pesos, setPesos] = useState("");
  const [ufNoDisponible, setUfNoDisponible] = useState(false);

  // Propone el valor de la UF del dia del pago; se puede corregir a mano.
  useEffect(() => {
    if (!esUf) return;
    let vigente = true;
    valorUfAction(fecha).then((valor) => {
      if (!vigente) return;
      setUfNoDisponible(valor === null);
      if (valor !== null) {
        setUf(String(valor));
        setPesos(String(Math.round((gasto.montoUf ?? 0) * valor)));
      }
    });
    return () => {
      vigente = false;
    };
  }, [fecha, esUf, gasto.montoUf]);

  function cambiarUf(texto: string) {
    setUf(texto);
    const valor = Number(texto.replace(",", "."));
    if (valor > 0) setPesos(String(Math.round((gasto.montoUf ?? 0) * valor)));
  }

  const venc = gasto.vence ? estadoVencimiento(gasto.vence, hoyEnChile()) : null;
  const monto = esUf ? Number(pesos) || 0 : gasto.monto;
  const cuenta = cuentas.find((c) => c.id === cuentaId);
  const faltante = cuenta && cuenta.tipo === "cuenta" && monto > 0 ? monto - cuenta.saldo : 0;

  if (state?.ok) {
    return (
      <li className="px-3 py-3 text-sm text-success">
        {gasto.nombre}: {state.mensaje}
      </li>
    );
  }

  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm text-foreground">
          {gasto.nombre}
          <span className="ml-2 text-xs text-muted">{(gasto.categoriaNombre ?? "").replace(/^personal:\s*/i, "")}</span>
          {venc && <span className={`ml-2 text-xs ${venc.clase}`}>{venc.texto}</span>}
        </span>
        <span className="text-sm font-semibold text-foreground">
          {esUf ? `UF ${gasto.montoUf!.toLocaleString("es-CL", { maximumFractionDigits: 4 })}` : $(gasto.monto)}
        </span>
      </div>
      <form action={formAction} className="flex flex-wrap items-end gap-2">
        <div>
          <label className={labelClass}>Cuenta</label>
          <select
            name="cuentaId"
            required
            value={cuentaId}
            onChange={(e) => setCuentaId(e.target.value)}
            className={inputClass}
          >
            <option value="" disabled>
              ¿Con qué cuenta pagaste?
            </option>
            {cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
                {c.tipo === "cuenta" ? ` (saldo ${$(c.saldo)})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Fecha del pago</label>
          <input
            type="date"
            name="fecha"
            required
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className={inputClass}
          />
        </div>
        {esUf && (
          <>
            <div>
              <label className={labelClass}>Valor de la UF</label>
              <input
                inputMode="decimal"
                value={uf}
                onChange={(e) => cambiarUf(e.target.value)}
                placeholder="Ej: 39500,12"
                className={`${inputClass} w-32`}
              />
            </div>
            <div>
              <label className={labelClass}>Monto en pesos</label>
              <input
                name="montoPesos"
                inputMode="numeric"
                required
                value={pesos}
                onChange={(e) => setPesos(e.target.value)}
                className={`${inputClass} w-32`}
              />
            </div>
          </>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Anotando..." : "Anotar pago"}
        </button>
      </form>
      {esUf && (
        <p className="text-xs text-muted">
          {ufNoDisponible
            ? "No pude traer la UF de esa fecha: escribe su valor o el monto en pesos."
            : "La UF se propone según la fecha. Si el banco te cobró otro monto, corrige los pesos."}
        </p>
      )}
      {faltante > 0 && (
        <p className="text-xs text-warning">
          {cuenta?.nombre} no alcanza: te faltan {$(faltante)}. Puedes anotar el pago igual, pero antes transfiere plata
          a esa cuenta desde otra (en Mis gastos).
        </p>
      )}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </li>
  );
}

export function PorPagar({ gastos, cuentas }: { gastos: Gasto[]; cuentas: Cuenta[] }) {
  return (
    <section className="rounded-lg border border-border bg-surface">
      <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
        Por pagar este mes
      </h2>
      <ul className="divide-y divide-border">
        {gastos.map((g) => (
          <FilaPago key={g.id} gasto={g} cuentas={cuentas} />
        ))}
        {gastos.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-muted">
            No hay gastos fijos por pagar a mano este mes.
          </li>
        )}
      </ul>
    </section>
  );
}
