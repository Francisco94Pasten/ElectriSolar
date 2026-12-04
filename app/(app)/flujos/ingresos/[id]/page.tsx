import Link from "next/link";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { notFound } from "next/navigation";
import { obtenerMovimiento, listarCategoriasMovimiento } from "@/lib/services/movimientos";
import { MovimientoForm } from "../../movimiento-form";
import { eliminarMovimientoYVolverAction } from "../../actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

export default async function EditarIngresoPage({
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
    href: "/flujos/ingresos",
    texto: "Ingresos",
  });
  const [movimiento, categorias] = await Promise.all([
    obtenerMovimiento(id),
    listarCategoriasMovimiento("ingreso"),
  ]);
  if (!movimiento || movimiento.tipo !== "ingreso") notFound();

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
        {(movimiento.origen === "manual" || movimiento.origen === "cotizacion") && (
          <form action={eliminarMovimientoYVolverAction.bind(null, "ingreso", id)}>
            <ConfirmSubmitButton
              className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
              confirmMessage={
                movimiento.origen === "cotizacion"
                  ? `¿Eliminar "${movimiento.concepto}"? Se generó solo al cobrar un trabajo — borrarlo NO cambia la cotización, solo saca este registro de dinero. No se puede deshacer.`
                  : `¿Eliminar el ingreso "${movimiento.concepto}"? Esta accion no se puede deshacer.`
              }
            >
              Eliminar
            </ConfirmSubmitButton>
          </form>
        )}
      </div>


      <MovimientoForm
        tipo="ingreso"
        categorias={categorias}
        movimientoId={id}
        initial={movimiento}
      />
    </div>
  );
}
