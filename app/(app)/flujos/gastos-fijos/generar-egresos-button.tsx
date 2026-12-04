"use client";

import { useState } from "react";
import { generarEgresosDelMesAction } from "./actions";

export function GenerarEgresosButton({ ambito = "negocio" }: { ambito?: "negocio" | "personal" }) {
  const [pending, setPending] = useState(false);
  const [resumen, setResumen] = useState<{
    generados: number;
    omitidos: number;
  } | null>(null);

  async function ejecutar() {
    setPending(true);
    setResumen(null);
    try {
      const r = await generarEgresosDelMesAction(ambito);
      setResumen(r);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={ejecutar}
        disabled={pending}
        className="rounded-md border border-border px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
      >
        {pending ? "Generando..." : ambito === "personal" ? "Generar gastos del mes" : "Generar egresos del mes"}
      </button>
      {resumen && (
        <span className="text-sm text-muted">
          {resumen.generados} generados, {resumen.omitidos} ya estaban al dia.
        </span>
      )}
    </div>
  );
}
