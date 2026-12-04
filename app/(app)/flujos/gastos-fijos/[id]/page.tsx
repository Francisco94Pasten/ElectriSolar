import Link from "next/link";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { notFound } from "next/navigation";
import { obtenerGastoFijo } from "@/lib/services/gastosFijos";
import { listarCategoriasMovimiento } from "@/lib/services/movimientos";
import { GastoFijoForm } from "../gasto-fijo-form";
import { eliminarGastoFijoAction } from "../actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

export default async function EditarGastoFijoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // De donde se llego, para que la flecha de vuelta no pierda la lista ni
  // sus filtros (la aplicacion de escritorio no tiene boton atras).
  const atras = leerVolver(sp[PARAM_VOLVER], {
    href: "/flujos/gastos-fijos",
    texto: "Gastos Fijos",
  });
  const [gasto, categorias] = await Promise.all([
    obtenerGastoFijo(id),
    listarCategoriasMovimiento("egreso"),
  ]);
  if (!gasto || gasto.ambito !== "negocio") notFound();

  return (
    <div className="space-y-4">
      <Link
        href={atras.href}
        className="text-sm text-muted hover:text-accent hover:underline"
      >
        &larr; {atras.texto}
      </Link>
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">{gasto.nombre}</h1>
        <form action={eliminarGastoFijoAction.bind(null, "negocio", id)}>
          <ConfirmSubmitButton
            className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
            confirmMessage={`¿Eliminar el gasto fijo "${gasto.nombre}"? Esta accion no se puede deshacer.`}
          >
            Eliminar
          </ConfirmSubmitButton>
        </form>
      </div>

      <GastoFijoForm
        categorias={categorias}
        gastoFijoId={id}
        initial={{
          nombre: gasto.nombre,
          categoriaMovimientoId: gasto.categoriaMovimientoId,
          montoMensual: gasto.montoMensual,
          fechaInicio: gasto.fechaInicio,
          duracionTipo: gasto.duracionTipo,
          duracionMeses: gasto.duracionMeses,
        }}
      />
    </div>
  );
}
