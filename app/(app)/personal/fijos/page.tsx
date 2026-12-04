import Link from "next/link";
import { listarGastosFijos } from "@/lib/services/gastosFijos";
import { listarCategoriasPersonales, saldosCuentas } from "@/lib/services/personal";
import { listarPorPagarPersonales } from "@/lib/services/gastosFijos";
import { PorPagar } from "./por-pagar";
import { GastoFijoForm } from "../../flujos/gastos-fijos/gasto-fijo-form";
import { GenerarEgresosButton } from "../../flujos/gastos-fijos/generar-egresos-button";
import { ListaGastosFijos } from "../../flujos/gastos-fijos/lista";

export default async function GastosFijosPersonalesPage() {
  const [gastos, categorias, porPagar, saldos] = await Promise.all([
    listarGastosFijos("personal"),
    listarCategoriasPersonales(),
    listarPorPagarPersonales(),
    saldosCuentas(),
  ]);
  const cuentas = saldos.filas.map((f) => ({ id: f.cuentaId, nombre: f.nombre, tipo: f.tipo, saldo: f.saldo }));

  return (
    <div className="space-y-4">
      <Link href="/personal" className="text-sm text-muted hover:text-accent hover:underline">
        &larr; Mis gastos
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Gastos fijos personales</h1>
          <p className="text-xs text-muted">
            Arriendo, cuentas, cuotas y suscripciones tuyas. Solo tú los ves y no se mezclan con los del negocio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/personal/fijos/anual"
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
          >
            Ver el año completo
          </Link>
          <GenerarEgresosButton ambito="personal" />
        </div>
      </div>
      <p className="text-sm text-muted">
        Los gastos marcados “se anotan solos” entran a Mis gastos el día de su fecha de inicio, descontados de su
        cuenta (el botón “Generar gastos del mes” los adelanta). Los demás, como los créditos, los pagas abajo
        eligiendo la cuenta.
      </p>

      <PorPagar gastos={porPagar} cuentas={cuentas} />

      <GastoFijoForm
        ambito="personal"
        cuentas={cuentas.map((c) => ({ id: c.id, nombre: c.nombre }))}
        categorias={categorias
          .filter((c) => c.tipo === "egreso")
          .map((c) => ({ id: c.id, nombre: c.nombre.replace(/^personal:\s*/i, "") }))}
      />

      <ListaGastosFijos gastos={gastos} base="/personal/fijos" />
    </div>
  );
}
