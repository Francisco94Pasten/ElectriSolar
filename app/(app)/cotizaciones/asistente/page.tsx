import Link from "next/link";
import { calcularCotizacion } from "@/lib/cotizaciones/calculo";
import { listarClientes } from "@/lib/services/clientes";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { listarConversaciones, obtenerConversacion, resumenDeGasto } from "@/lib/agentes/cotizaciones/conversaciones";
import { aVisibles } from "@/lib/agentes/cotizaciones/visibles";
import { ChatForm } from "./chat-form";
import { CrearDesdeBorrador } from "./crear-desde-borrador";

// El asistente puede tardar uno o dos minutos en un turno (busca varias veces
// y arma el costeo): se le da margen a la funcion en Vercel.
export const maxDuration = 300;

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const usd = (n: number) => `US$${n.toFixed(n < 1 ? 3 : 2)}`;

export default async function AsistentePage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const [conversaciones, conv, gasto, clientes, cfg] = await Promise.all([
    listarConversaciones(),
    c ? obtenerConversacion(c) : Promise.resolve(null),
    resumenDeGasto(),
    listarClientes(),
    obtenerConfiguracion(),
  ]);

  const visibles = conv ? aVisibles(conv.mensajes as never) : [];
  const b = conv?.borrador ?? null;
  const resultado = b
    ? calcularCotizacion(
        b.items.map((i) => ({ cantidad: i.cantidad, valorUnitario: i.valorUnitario, esFlete: i.esFlete })),
        {
          documento: b.documento,
          margenPct: b.margenPct ?? Number(cfg.margenMaterialesPct),
          manoDeObraPct: b.manoDeObraPct ?? Number(cfg.manoDeObraPct),
          manoDeObraManual: b.manoDeObraManual ?? null,
          anticipoPct: Number(cfg.anticipoPct),
          ivaPct: Number(cfg.ivaPct),
        },
      )
    : null;
  const sinPrecio = b ? b.items.filter((i) => i.fuentePrecio === "sin_precio").length : 0;
  const pctTope = gasto.topeUsd > 0 ? Math.min(100, (gasto.gastoMesUsd / gasto.topeUsd) * 100) : 0;

  return (
    <div className="space-y-4">
      <div>
        <Link href="/cotizaciones" className="text-sm text-muted hover:text-accent hover:underline">
          &larr; Cotizaciones
        </Link>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-lg font-semibold text-foreground">Asistente de cotizaciones</h1>
          <p className="text-xs text-muted">
            Gasto del mes: {usd(gasto.gastoMesUsd)} de {usd(gasto.topeUsd)} (≈ {$(gasto.gastoMesUsd * gasto.usdClp)})
            {conv && <> · esta conversación: {usd(conv.costoUsd)}</>}
          </p>
        </div>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-surface">
          <div className="h-full" style={{ width: `${pctTope}%`, background: pctTope >= 90 ? "var(--danger)" : "var(--accent)" }} />
        </div>
      </div>

      {!gasto.activo && (
        <p className="rounded-lg bg-warning-bg px-4 py-3 text-sm text-warning">
          El asistente todavía no está activado: falta la clave de la API de Claude en la configuración de Vercel
          (variable ANTHROPIC_API_KEY). Puedes ver cómo funciona, pero no responderá hasta que se agregue.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <section className="space-y-4 lg:col-span-3">
          <details className="rounded-lg border border-border bg-surface">
            <summary className="cursor-pointer px-4 py-2 text-sm text-foreground">
              Conversaciones ({conversaciones.length}) ·{" "}
              <Link href="/cotizaciones/asistente" className="text-accent hover:underline">
                Nueva
              </Link>
            </summary>
            <ul className="border-t border-border">
              {conversaciones.map((x) => (
                <li key={x.id} className="border-b border-border last:border-0">
                  <Link
                    href={`/cotizaciones/asistente?c=${x.id}`}
                    className={`flex items-center justify-between gap-2 px-4 py-2 text-sm hover:bg-surface-hover ${x.id === c ? "text-accent" : "text-foreground"}`}
                  >
                    <span className="truncate">{x.titulo}</span>
                    <span className="shrink-0 text-xs text-muted">
                      {x.cotizacionId ? "cotización creada" : x.tieneBorrador ? "con borrador" : ""}
                    </span>
                  </Link>
                </li>
              ))}
              {conversaciones.length === 0 && <li className="px-4 py-3 text-sm text-muted">Todavía no hay conversaciones.</li>}
            </ul>
          </details>

          <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
            {visibles.length === 0 && (
              <p className="text-sm text-muted">
                Cuéntame el trabajo y armo un borrador de cotización con precios de tu historial. Yo no invento precios:
                lo que no encuentre queda marcado para que lo completes. Siempre te preguntaré el plazo de trabajo.
              </p>
            )}
            {visibles.map((m, i) => (
              <div key={i} className={m.rol === "usuario" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={`max-w-[92%] space-y-1 rounded-lg px-3 py-2 text-sm ${m.rol === "usuario" ? "bg-accent text-accent-foreground" : "bg-background text-foreground"}`}
                >
                  {m.archivos.length > 0 && <p className="text-xs opacity-80">📎 {m.archivos.join(" · ")}</p>}
                  {m.texto && <p className="whitespace-pre-wrap">{m.texto}</p>}
                  {m.acciones.length > 0 && (
                    <ul className="space-y-0.5 pt-1 text-xs text-muted">
                      {m.acciones.map((a, j) => (
                        <li key={j}>· {a}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ))}
          </div>

          <ChatForm key={conv?.id ?? "nueva"} conversacionId={conv?.id ?? null} activo={gasto.activo} />
        </section>

        <aside className="space-y-4 lg:col-span-2">
          {!b || !resultado ? (
            <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
              Aquí aparecerá el borrador de la cotización cuando el asistente lo tenga listo.
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-border bg-surface p-4">
                <h2 className="text-sm font-semibold text-foreground">{b.titulo}</h2>
                <p className="mt-2 text-sm text-foreground">{b.descripcion}</p>
                <p className="mt-2 text-xs text-muted">
                  {b.documento === "factura" ? "Con factura" : b.documento === "boleta" ? "Con boleta" : "Sin documento (sin IVA)"} ·
                  plazo {b.plazo}
                  {b.clienteSugerido ? ` · ${b.clienteSugerido}` : ""}
                </p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full text-xs">
                  <thead className="border-b border-border text-left uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-2 py-1.5">Material</th>
                      <th className="px-2 py-1.5 text-right">Cant.</th>
                      <th className="px-2 py-1.5 text-right">Unit.</th>
                      <th className="px-2 py-1.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.items.map((i, k) => (
                      <tr key={k} className="border-b border-border last:border-0 align-top">
                        <td className="px-2 py-1.5 text-foreground">
                          {i.material}
                          {i.esFlete && <span className="text-muted"> (flete)</span>}
                          <span className="block text-muted">
                            {[i.detalle, i.proveedor].filter(Boolean).join(" · ")}
                          </span>
                          {i.fuentePrecio === "sin_precio" ? (
                            <span className="text-warning">Falta el precio</span>
                          ) : (
                            <span className="text-muted">Precio de {i.referencia}</span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right text-muted">
                          {i.cantidad.toLocaleString("es-CL")} {i.unidad}
                        </td>
                        <td className="px-2 py-1.5 text-right text-muted">{i.valorUnitario ? $(i.valorUnitario) : "—"}</td>
                        <td className="px-2 py-1.5 text-right text-foreground">{$(i.cantidad * i.valorUnitario)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg border border-border bg-surface p-4 text-sm">
                <dt className="text-muted">Materiales e insumos</dt>
                <dd className="text-right text-foreground">{$(resultado.materiales)}</dd>
                <dt className="text-muted">Mano de obra</dt>
                <dd className="text-right text-foreground">{$(resultado.manoDeObra)}</dd>
                <dt className="text-muted">Flete</dt>
                <dd className="text-right text-foreground">{$(resultado.flete)}</dd>
                <dt className="text-muted">Neto</dt>
                <dd className="text-right text-foreground">{$(resultado.neto)}</dd>
                <dt className="text-muted">IVA</dt>
                <dd className="text-right text-foreground">{$(resultado.iva)}</dd>
                <dt className="border-t border-border pt-1 font-semibold text-foreground">Total</dt>
                <dd className="border-t border-border pt-1 text-right font-semibold text-foreground">{$(resultado.total)}</dd>
              </dl>

              {b.supuestos.length > 0 && (
                <div className="rounded-lg border border-border bg-surface p-4">
                  <h3 className="mb-1 text-sm font-semibold text-foreground">Supuestos para confirmar</h3>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
                    {b.supuestos.map((s, k) => (
                      <li key={k}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              {conv?.cotizacionId ? (
                <Link
                  href={`/cotizaciones/${conv.cotizacionId}`}
                  className="block rounded-lg border border-success bg-success-bg px-4 py-3 text-center text-sm text-success hover:underline"
                >
                  Ya se creó la cotización con este borrador: abrirla
                </Link>
              ) : (
                conv && (
                  <CrearDesdeBorrador
                    conversacionId={conv.id}
                    clientes={clientes.map((x) => ({ id: x.id, nombre: x.programa ? `${x.nombre} · ${x.programa}` : x.nombre }))}
                    sinPrecio={sinPrecio}
                  />
                )
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
