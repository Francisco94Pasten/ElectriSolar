import Link from "next/link";
import { notFound } from "next/navigation";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { obtenerGastoFijo } from "@/lib/services/gastosFijos";
import { listarCategoriasPersonales, listarCuentasPersonales } from "@/lib/services/personal";
import { GastoFijoForm } from "../../../flujos/gastos-fijos/gasto-fijo-form";
import { eliminarGastoFijoAction } from "../../../flujos/gastos-fijos/actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

export default async function EditarGastoFijoPersonalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const atras = leerVolver(sp[PARAM_VOLVER], { href: "/personal/fijos", texto: "Gastos fijos personales" });
  const [gasto, categorias, cuentas] = await Promise.all([
    obtenerGastoFijo(id),
    listarCategoriasPersonales(),
    listarCuentasPersonales(),
  ]);
  if (!gasto || gasto.ambito !== "personal") notFound();

  return (
    <div className="space-y-4">
      <Link href={atras.href} className="text-sm text-muted hover:text-accent hover:underline">
        &larr; {atras.texto}
      </Link>
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">{gasto.nombre}</h1>
        <form action={eliminarGastoFijoAction.bind(null, "personal", id)}>
          <ConfirmSubmitButton
            className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
            confirmMessage={`¿Eliminar el gasto fijo "${gasto.nombre}"? Los gastos ya anotados no se borran.`}
          >
            Eliminar
          </ConfirmSubmitButton>
        </form>
      </div>

      <GastoFijoForm
        ambito="personal"
        categorias={categorias
          .filter((c) => c.tipo === "egreso")
          .map((c) => ({ id: c.id, nombre: c.nombre.replace(/^personal:\s*/i, "") }))}
        cuentas={cuentas.map((c) => ({ id: c.id, nombre: c.nombre }))}
        gastoFijoId={id}
        initial={{
          nombre: gasto.nombre,
          categoriaMovimientoId: gasto.categoriaMovimientoId,
          montoMensual: gasto.montoMensual,
          fechaInicio: gasto.fechaInicio,
          duracionTipo: gasto.duracionTipo,
          duracionMeses: gasto.duracionMeses,
          cuentaPersonalId: gasto.cuentaPersonalId,
          automatico: gasto.automatico,
          moneda: gasto.moneda === "UF" ? "UF" : "CLP",
          diaVencimiento: gasto.diaVencimiento,
          montoUf: gasto.montoUf,
        }}
      />
    </div>
  );
}
