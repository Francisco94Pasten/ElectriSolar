import Link from "next/link";
import { listarGastosFijos } from "@/lib/services/gastosFijos";
import { listarCategoriasMovimiento } from "@/lib/services/movimientos";
import { GastoFijoForm } from "./gasto-fijo-form";
import { GenerarEgresosButton } from "./generar-egresos-button";
import { ListaGastosFijos } from "./lista";

export default async function GastosFijosPage() {
  const [gastos, categorias] = await Promise.all([
    listarGastosFijos("negocio"),
    listarCategoriasMovimiento("egreso"),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold text-foreground">Gastos Fijos</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/flujos/gastos-fijos/anual"
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
          >
            Ver el año completo
          </Link>
          <GenerarEgresosButton />
        </div>
      </div>
      <p className="text-sm text-muted">
        El egreso mensual de cada gasto fijo activo se genera solo (boton
        de arriba por ahora; mas adelante un cron mensual lo hace
        automatico sin que nadie tenga que apretar nada).
      </p>

      <GastoFijoForm categorias={categorias} />

      <ListaGastosFijos gastos={gastos} base="/flujos/gastos-fijos" />
    </div>
  );
}
