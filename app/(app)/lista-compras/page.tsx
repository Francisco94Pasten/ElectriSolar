import { MARCA } from "@/lib/marca";
import { requireRol } from "@/lib/auth/dal";
import { hoyEnChile } from "@/lib/fechas";
import { direccionActual, enlaceFicha } from "@/lib/volver";
import {
  DIAS_ESPERA_PERSONAL,
  categoriasEnUso,
  listarItems,
  type Ambito,
  type EstadoItem,
} from "@/lib/services/lista-compras";
import { FilaEnlace } from "@/components/fila-enlace";
import { AnotarForm } from "./anotar-form";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

const ESTADO_CLASE: Record<EstadoItem, string> = {
  necesidad: "bg-background text-muted",
  investigando: "bg-warning-bg text-warning",
  decidido: "bg-success-bg text-success",
  comprado: "bg-success-bg text-success",
  descartado: "bg-background text-muted",
};
const ESTADO_TEXTO: Record<EstadoItem, string> = {
  necesidad: "Necesidad",
  investigando: "Investigando",
  decidido: "Decidido",
  comprado: "Comprado",
  descartado: "Descartado",
};

const fechaCorta = (f: string) =>
  new Date(f).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" });

type Fila = Awaited<ReturnType<typeof listarItems>>[number];

function Tabla({ filas, volver, hoy }: { filas: Fila[]; volver: string; hoy: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <tbody>
          {filas.map((it) => {
            const esperando = !!it.esperaHasta && it.esperaHasta > hoy && it.estado !== "comprado" && it.estado !== "descartado";
            const precio = it.estado === "comprado" ? it.precioPagado : (it.referencia?.precio ?? null);
            return (
              <FilaEnlace key={it.id} href={enlaceFicha(`/lista-compras/${it.id}`, volver)} className="border-b border-border last:border-0">
                <td className="px-4 py-2 text-foreground">
                  <span className="font-medium">{it.nombre}</span>
                  {it.necesidad && <span className="block text-xs text-muted">{it.necesidad}</span>}
                  {esperando && (
                    <span className="block text-xs text-warning">Esperar hasta el {fechaCorta(it.esperaHasta!)}</span>
                  )}
                </td>
                <td className="px-4 py-2 text-xs text-muted">
                  {it.estado === "comprado"
                    ? it.fechaCompra && `Comprado el ${fechaCorta(it.fechaCompra)}`
                    : it.referencia
                      ? `${it.referencia.proveedor}${it.opciones.length > 1 ? ` (+${it.opciones.length - 1})` : ""}`
                      : "Sin opciones aún"}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-foreground">
                  {precio != null ? $(precio) : <span className="text-muted">—</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO_CLASE[it.estado]}`}>{ESTADO_TEXTO[it.estado]}</span>
                </td>
              </FilaEnlace>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function ListaComprasPage({
  searchParams,
}: {
  searchParams: Promise<{ ambito?: string }>;
}) {
  const session = await requireRol("oficina");
  const esAdmin = session.rol === "administrador";
  const { ambito: ambitoParam } = await searchParams;
  const ambito: Ambito = ambitoParam === "personal" && esAdmin ? "personal" : "negocio";
  const volver = direccionActual("/lista-compras", { ambito });
  const hoy = hoyEnChile();

  const [items, categorias] = await Promise.all([listarItems(ambito), categoriasEnUso(ambito)]);
  const pendientes = items.filter((i) => i.estado !== "comprado" && i.estado !== "descartado");
  const cerrados = items.filter((i) => i.estado === "comprado" || i.estado === "descartado");

  const porCategoria = new Map<string, Fila[]>();
  for (const it of pendientes) porCategoria.set(it.categoria, [...(porCategoria.get(it.categoria) ?? []), it]);

  const suma = (xs: Fila[]) => xs.reduce((s, i) => s + (i.referencia?.precio ?? 0), 0);
  const sinPrecio = pendientes.filter((i) => i.referencia?.precio == null).length;
  const decididos = pendientes.filter((i) => i.estado === "decidido");

  const tab = (valor: Ambito, texto: string) => (
    <a
      href={`/lista-compras?ambito=${valor}`}
      className={`rounded-full border px-3 py-1 ${ambito === valor ? "border-accent text-accent" : "border-border text-muted hover:text-foreground"}`}
    >
      {texto}
    </a>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Lista de compras</h1>
        <p className="text-sm text-muted">Primero anota la necesidad; el proveedor y el precio los vas sumando de a poco.</p>
      </div>

      {esAdmin && (
        <div className="flex flex-wrap gap-2 text-sm">
          {tab("negocio", MARCA.nombreCorto)}
          {tab("personal", "Personal")}
        </div>
      )}

      <AnotarForm ambito={ambito} categorias={categorias} diasEspera={ambito === "personal" ? DIAS_ESPERA_PERSONAL : 0} />

      {pendientes.length > 0 && (
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="text-xs text-muted">Pendiente estimado ({pendientes.length})</p>
            <p className="text-base font-semibold tabular-nums text-foreground">{$(suma(pendientes))}</p>
            {sinPrecio > 0 && <p className="text-xs text-muted">{sinPrecio} sin precio todavía</p>}
          </div>
          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="text-xs text-muted">Ya decididos ({decididos.length})</p>
            <p className="text-base font-semibold tabular-nums text-foreground">{$(suma(decididos))}</p>
          </div>
        </div>
      )}

      {pendientes.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
          La lista está vacía. Anota arriba lo que vayas necesitando.
        </p>
      ) : (
        [...porCategoria.entries()].map(([cat, filas]) => (
          <section key={cat}>
            <h2 className="mb-2 text-sm font-semibold text-foreground">
              {cat}{" "}
              <span className="font-normal text-muted">
                ({filas.length} · {$(suma(filas))})
              </span>
            </h2>
            <Tabla filas={filas} volver={volver} hoy={hoy} />
          </section>
        ))
      )}

      {cerrados.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-foreground">
            Comprados y descartados <span className="font-normal text-muted">({cerrados.length})</span>
          </summary>
          <div className="mt-2">
            <Tabla filas={cerrados} volver={volver} hoy={hoy} />
          </div>
        </details>
      )}
    </div>
  );
}
