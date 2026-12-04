"use client";

import { useActionState } from "react";
import { guardarConfiguracionAction } from "./actions";

type Config = {
  margenMaterialesPct: string;
  manoDeObraPct: string;
  anticipoPct: string;
  validezDias: number;
  ivaPct: string;
  ppmPct: string;
  diaVencimientoF29: number;
  usdClp: number;
  agenteTopeMensualUsd: string;
  negocioNombre: string;
  negocioRut: string | null;
  negocioGiro: string | null;
  negocioDireccion: string | null;
  negocioFono: string | null;
  negocioCorreo: string | null;
  transferenciaBanco: string | null;
  transferenciaTipoCuenta: string | null;
  transferenciaNumero: string | null;
  transferenciaTitular: string | null;
  transferenciaRut: string | null;
};

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-60";
const labelClass = "mb-1 block text-sm font-medium text-foreground";

export function NegocioForm({ config, puedeEditar }: { config: Config; puedeEditar: boolean }) {
  const [state, formAction, pending] = useActionState(guardarConfiguracionAction, undefined);

  const campo = (
    name: string,
    label: string,
    valor: string | number | null,
    inputMode?: "decimal" | "numeric",
  ) => (
    <div key={name}>
      <label className={labelClass}>{label}</label>
      <input
        name={name}
        defaultValue={valor ?? ""}
        inputMode={inputMode}
        disabled={!puedeEditar}
        className={inputClass}
      />
    </div>
  );

  return (
    <form action={formAction} className="max-w-3xl space-y-4">
      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">Reglas de precio</h2>
        <p className="mb-3 text-xs text-muted">
          Son los valores con que parte cada cotización nueva. Cambiarlos no mueve las cotizaciones ya hechas.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {campo("margenMaterialesPct", "Margen materiales %", Number(config.margenMaterialesPct), "decimal")}
          {campo("manoDeObraPct", "Mano de obra %", Number(config.manoDeObraPct), "decimal")}
          {campo("anticipoPct", "Anticipo %", Number(config.anticipoPct), "decimal")}
          {campo("validezDias", "Validez (días)", config.validezDias, "numeric")}
          {campo("ivaPct", "IVA %", Number(config.ivaPct), "decimal")}
          {campo("ppmPct", "PPM %", Number(config.ppmPct), "decimal")}
          {campo("diaVencimientoF29", "Día de vencimiento F29", config.diaVencimientoF29, "numeric")}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">Agentes con IA</h2>
        <p className="mb-3 text-xs text-muted">
          Usar los agentes cuesta dinero (se paga en dólares a Anthropic). Cuando el gasto del mes llega al tope, los
          agentes se detienen solos hasta el mes siguiente o hasta que lo subas.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {campo("agenteTopeMensualUsd", "Tope mensual (US$)", Number(config.agenteTopeMensualUsd), "decimal")}
          {campo("usdClp", "Valor del dólar ($)", config.usdClp, "numeric")}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Datos del negocio (salen en la cotización)</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {campo("negocioNombre", "Nombre del negocio", config.negocioNombre)}
          {campo("negocioRut", "RUT", config.negocioRut)}
          {campo("negocioGiro", "Giro", config.negocioGiro)}
          {campo("negocioDireccion", "Dirección", config.negocioDireccion)}
          {campo("negocioFono", "Teléfono", config.negocioFono)}
          {campo("negocioCorreo", "Correo", config.negocioCorreo)}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Datos de transferencia</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {campo("transferenciaTitular", "Titular", config.transferenciaTitular)}
          {campo("transferenciaRut", "RUT del titular", config.transferenciaRut)}
          {campo("transferenciaBanco", "Banco", config.transferenciaBanco)}
          {campo("transferenciaTipoCuenta", "Tipo de cuenta", config.transferenciaTipoCuenta)}
          {campo("transferenciaNumero", "Número de cuenta", config.transferenciaNumero)}
        </div>
      </section>

      {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">Guardado.</p>}

      {puedeEditar ? (
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Guardando..." : "Guardar"}
        </button>
      ) : (
        <p className="text-sm text-muted">Solo un administrador puede cambiar estos datos.</p>
      )}
    </form>
  );
}
