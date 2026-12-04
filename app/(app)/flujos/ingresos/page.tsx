import { listarCategoriasMovimiento, listarMovimientos } from "@/lib/services/movimientos";
import { direccionActual } from "@/lib/volver";
import { MovimientoForm } from "../movimiento-form";
import { MovimientoLista } from "../movimiento-lista";
import { NuevaCategoria } from "../nueva-categoria";
import { hoyEnChile } from "@/lib/fechas";

const INPUT_CLASS =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

export default async function IngresosPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; todo?: string }>;
}) {
  const sp = await searchParams;
  const mostrarTodo = sp.todo === "1";
  const hoy = hoyEnChile();
  const primerDiaMes = `${hoy.slice(0, 7)}-01`;
  const desde = sp.desde || primerDiaMes;
  const hasta = sp.hasta || hoy;

  // Por defecto solo se carga el mes actual — con miles de movimientos
  // historicos ya migrados, traerlos todos en cada visita a la pagina
  // era la razon real de que Ingresos/Egresos tardaran en cargar. "Ver
  // todo el historial" sigue disponible para cuando se necesita buscar
  // mas atras.
  const [categorias, movimientos] = await Promise.all([
    listarCategoriasMovimiento("ingreso"),
    listarMovimientos({
      tipo: "ingreso",
      ...(mostrarTodo ? {} : { desde, hasta }),
    }),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-foreground">Ingresos</h1>
      <NuevaCategoria tipo="ingreso" />
      <MovimientoForm tipo="ingreso" categorias={categorias} />

      <div className="rounded-lg border border-border bg-surface p-4">
        {mostrarTodo ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p className="text-muted">Mostrando todo el historial.</p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- misma ruta sin query string, next/link no dispara la navegacion en esta version de Next */}
            <a href="/flujos/ingresos" className="text-accent hover:underline">
              Volver al mes actual
            </a>
          </div>
        ) : (
          <form className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">Desde</label>
              <input type="date" name="desde" defaultValue={desde} className={INPUT_CLASS} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">Hasta</label>
              <input type="date" name="hasta" defaultValue={hasta} className={INPUT_CLASS} />
            </div>
            <button
              type="submit"
              className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
            >
              Filtrar
            </button>
            <a href="?todo=1" className="self-center text-sm text-accent hover:underline">
              Ver todo el historial
            </a>
          </form>
        )}
      </div>

      <MovimientoLista tipo="ingreso" movimientos={movimientos} volver={direccionActual("/flujos/ingresos", sp)} />
    </div>
  );
}
