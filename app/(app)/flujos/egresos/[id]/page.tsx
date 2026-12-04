import Link from "next/link";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { notFound } from "next/navigation";
import { obtenerMovimiento, listarCategoriasMovimiento } from "@/lib/services/movimientos";
import { listarTrabajosParaGastos } from "@/lib/services/cotizaciones";
import { MovimientoForm } from "../../movimiento-form";
import { eliminarMovimientoYVolverAction } from "../../actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

export default async function EditarEgresoPage({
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
    href: "/flujos/egresos",
    texto: "Egresos",
  });
  const [movimiento, categorias, trabajos] = await Promise.all([
    obtenerMovimiento(id),
    listarCategoriasMovimiento("egreso"),
    listarTrabajosParaGastos(),
  ]);
  if (!movimiento || movimiento.tipo !== "egreso") notFound();

  return (
    <div className="space-y-4">
      <Link
        href={atras.href}
        className="text-sm text-muted hover:text-accent hover:underline"
      >
        &larr; {atras.texto}
      </Link>
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">{movimiento.concepto}</h1>
        {(movimiento.origen === "manual" || movimiento.origen === "gasto_fijo") && (
          <form action={eliminarMovimientoYVolverAction.bind(null, "egreso", id)}>
            <ConfirmSubmitButton
              className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
              confirmMessage={`¿Eliminar el egreso "${movimiento.concepto}"? Esta accion no se puede deshacer.`}
            >
              Eliminar
            </ConfirmSubmitButton>
          </form>
        )}
      </div>


      {movimiento.origen === "compra_trabajo" || movimiento.origen === "compra" ? (
        <p className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          Este gasto no se edita aca: sale del costeo de un trabajo. Si algo quedo mal, corrigelo en
          la cotizacion y el gasto se actualiza con ella.
        </p>
      ) : (
        <MovimientoForm
          tipo="egreso"
          categorias={categorias}
          movimientoId={id}
          initial={movimiento}
          trabajos={
            movimiento.origen === "manual" && movimiento.ambito === "negocio" ? trabajos : undefined
          }
        />
      )}
    </div>
  );
}
