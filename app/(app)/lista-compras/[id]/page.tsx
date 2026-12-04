import Link from "next/link";
import { notFound } from "next/navigation";
import { hoyEnChile } from "@/lib/fechas";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { ESTADOS_ITEM, categoriasEnUso, obtenerItem, opcionesDeGasto, type Ambito } from "@/lib/services/lista-compras";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { CompradoForm, ItemForm, OpcionForm } from "../ficha-forms";
import {
  cambiarEstadoItemAction,
  eliminarItemAction,
  elegirOpcionAction,
  quitarOpcionAction,
} from "../actions";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const fechaLarga = (f: string) =>
  new Date(f).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "long" });

export default async function ItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const it = await obtenerItem(id);
  if (!it) notFound();
  const ambito = it.ambito as Ambito;
  const atras = leerVolver(sp[PARAM_VOLVER], { href: `/lista-compras?ambito=${ambito}`, texto: "Lista de compras" });
  const [categorias, gastoOpciones] = await Promise.all([categoriasEnUso(ambito), opcionesDeGasto(ambito)]);

  const hoy = hoyEnChile();
  const esperando = !!it.esperaHasta && it.esperaHasta > hoy;
  const cerrado = it.estado === "comprado" || it.estado === "descartado";
  const elegida = it.opciones.find((o) => o.id === it.opcionElegidaId);
  const sugerido = (elegida ?? it.opciones.find((o) => o.precio != null))?.precio ?? null;

  return (
    <div className="space-y-4">
      <Link href={atras.href} className="text-sm text-muted hover:text-accent hover:underline">
        &larr; {atras.texto}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold text-foreground">{it.nombre}</h1>
        <div className="flex flex-wrap gap-2">
          {!cerrado && (
            <form action={cambiarEstadoItemAction.bind(null, id, "descartado")}>
              <ConfirmSubmitButton
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
                confirmMessage="¿Descartar esto? Queda guardado en “Comprados y descartados”."
              >
                Ya no lo necesito
              </ConfirmSubmitButton>
            </form>
          )}
          {cerrado && (
            <form action={cambiarEstadoItemAction.bind(null, id, "necesidad")}>
              <button type="submit" className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover">
                Volver a la lista
              </button>
            </form>
          )}
          <form action={eliminarItemAction.bind(null, id, ambito)}>
            <ConfirmSubmitButton
              className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
              confirmMessage={`¿Eliminar "${it.nombre}" y sus opciones? No se puede deshacer.`}
            >
              Eliminar
            </ConfirmSubmitButton>
          </form>
        </div>
      </div>

      {esperando && !cerrado && (
        <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
          En espera hasta el {fechaLarga(it.esperaHasta!)}. Si para entonces todavía lo necesitas, es una buena señal de que
          no es un impulso.
        </p>
      )}
      {it.estado === "comprado" && (
        <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          Comprado{it.fechaCompra ? ` el ${fechaLarga(it.fechaCompra)}` : ""}
          {it.precioPagado != null ? ` por ${$(it.precioPagado)}` : ""}.
          {it.movimientoId
            ? " Quedó anotado como gasto (se borra solo si lo devuelves a la lista)."
            : " No se anotó como gasto."}
        </p>
      )}

      <ItemForm
        id={id}
        categorias={categorias}
        estados={ESTADOS_ITEM}
        initial={{
          nombre: it.nombre,
          categoria: it.categoria,
          necesidad: it.necesidad,
          estado: it.estado,
          esperaHasta: it.esperaHasta,
          notas: it.notas,
        }}
      />

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">
          Opciones investigadas <span className="font-normal text-muted">({it.opciones.length})</span>
        </h2>
        {it.opciones.length === 0 ? (
          <p className="text-sm text-muted">Todavía no hay opciones. Suma dónde se vende y a qué precio.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-sm">
              <tbody>
                {it.opciones.map((o) => {
                  const esElegida = o.id === it.opcionElegidaId;
                  return (
                    <tr key={o.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2 text-foreground">
                        <span className="font-medium">{o.proveedor}</span>
                        {esElegida && (
                          <span className="ml-2 rounded-full bg-success-bg px-2 py-0.5 text-xs text-success">Elegida</span>
                        )}
                        {o.nota && <span className="block text-xs text-muted">{o.nota}</span>}
                        {o.enlace && (
                          <a
                            href={/^https?:\/\//.test(o.enlace) ? o.enlace : `https://${o.enlace}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-xs text-accent hover:underline"
                          >
                            Abrir enlace
                          </a>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-foreground">
                        {o.precio != null ? $(o.precio) : <span className="text-muted">sin precio</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right">
                        {!esElegida && !cerrado && (
                          <form action={elegirOpcionAction.bind(null, id, o.id)} className="inline">
                            <button type="submit" className="mr-3 text-xs text-accent hover:underline">
                              Elegir esta
                            </button>
                          </form>
                        )}
                        <form action={quitarOpcionAction.bind(null, id, o.id)} className="inline">
                          <ConfirmSubmitButton
                            className="text-xs text-danger hover:underline"
                            confirmMessage={`¿Quitar la opción de ${o.proveedor}?`}
                          >
                            Quitar
                          </ConfirmSubmitButton>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!cerrado && <OpcionForm itemId={id} />}
      </section>

      {!cerrado && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">Cuando lo compres</h2>
          {esperando && (
            <p className="text-xs text-warning">
              Todavía estás dentro de tu tiempo de espera. Puedes marcarlo igual si ya es necesario.
            </p>
          )}
          <CompradoForm
            itemId={id}
            ambito={ambito}
            sugerido={sugerido}
            categorias={gastoOpciones.categorias}
            trabajos={gastoOpciones.trabajos}
          />
        </section>
      )}
    </div>
  );
}
