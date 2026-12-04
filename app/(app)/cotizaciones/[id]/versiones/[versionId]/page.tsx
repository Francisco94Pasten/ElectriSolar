import Link from "next/link";
import { notFound } from "next/navigation";
import { compararSnapshots } from "@/lib/cotizaciones/versiones";
import { armarSnapshot, obtenerVersion } from "@/lib/services/cotizacion-versiones";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const DOCUMENTO = { factura: "Con factura (suma IVA)", boleta: "Con boleta (IVA incluido)", no_aplica: "Sin documento, sin IVA" } as const;

function Fila({ etiqueta, valor, fuerte }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    <>
      <dt className={fuerte ? "font-semibold text-foreground" : "text-muted"}>{etiqueta}</dt>
      <dd className={`text-right ${fuerte ? "font-semibold" : ""} text-foreground`}>{valor}</dd>
    </>
  );
}

// Una versión guardada de la cotización: lo que se le mandó al cliente y todo lo interno de ese momento.
export default async function VersionPage({ params }: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await params;
  const v = await obtenerVersion(id, versionId);
  if (!v) notFound();
  const d = v.datos;
  const hoy = await armarSnapshot(id).catch(() => null);
  const cambios = hoy ? compararSnapshots(d, hoy) : [];
  const r = d.resultado;
  const c = d.cotizacion;

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/cotizaciones/${id}`} className="text-sm text-muted hover:text-accent hover:underline">
          &larr; Volver a {c.numero}
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-foreground">
            {c.numero} · Versión {v.numero}
            <span className="ml-2 text-sm font-normal text-muted">
              guardada el{" "}
              {v.createdAt.toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "long", year: "numeric" })} ·{" "}
              {v.motivo === "manual" ? "a mano" : "al enviarla"}
            </span>
          </h1>
          <a
            href={`/api/cotizaciones/${id}/versiones/${v.id}/pdf`}
            target="_blank"
            rel="noopener"
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover"
          >
            Ver PDF de esta versión
          </a>
        </div>
        <p className="text-sm text-muted">Es una copia de solo lectura: no cambia aunque edites la cotización.</p>
      </div>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Comparada con la cotización de hoy</h2>
        {hoy && (
          <p className="mb-2 text-sm text-foreground">
            Total entonces {$(r.total)} · hoy {$(hoy.resultado.total)}
            {Math.round(hoy.resultado.total) !== Math.round(r.total) && (
              <span className={hoy.resultado.total > r.total ? "text-warning" : "text-muted"}>
                {" "}
                ({hoy.resultado.total > r.total ? "+" : "−"}
                {$(Math.abs(hoy.resultado.total - r.total))})
              </span>
            )}
          </p>
        )}
        {cambios.length === 0 ? (
          <p className="text-sm text-success">Hoy está igual que cuando se guardó esta versión.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {cambios.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Lo que vio el cliente</h2>
        <div className="mb-3 grid gap-1 text-sm sm:grid-cols-2">
          <p className="text-foreground">
            <span className="text-muted">Cliente: </span>
            {d.cliente ? `${d.cliente.nombre}${d.cliente.ciudad || d.cliente.comuna ? ` · ${d.cliente.ciudad || d.cliente.comuna}` : ""}${d.cliente.rut ? ` · ${d.cliente.rut}` : ""}` : "sin cliente"}
          </p>
          <p className="text-foreground">
            <span className="text-muted">Fecha: </span>
            {c.fecha} · válida {c.validezDias} días
          </p>
          <p className="text-foreground">
            <span className="text-muted">Documento: </span>
            {DOCUMENTO[c.documento]}
          </p>
          <p className="text-foreground">
            <span className="text-muted">Plazo: </span>
            {c.plazo || "—"}
          </p>
        </div>
        <p className="mb-3 whitespace-pre-wrap rounded-md bg-background px-3 py-2 text-sm text-foreground">{c.descripcion}</p>
        <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          <Fila etiqueta={"Materiales e insumos"} valor={$(r.materiales)} />
          <Fila etiqueta="Mano de obra" valor={$(r.manoDeObra)} />
          {r.flete > 0 && <Fila etiqueta="Flete" valor={$(r.flete)} />}
          {(r.otros ?? 0) > 0 && <Fila etiqueta="Otros ítems" valor={$(r.otros)} />}
          <Fila etiqueta="Neto" valor={$(r.neto)} />
          <Fila etiqueta={c.documento === "no_aplica" ? "IVA (no aplica)" : `IVA ${c.ivaPct}%`} valor={$(r.iva)} />
          <Fila etiqueta="Total" valor={$(r.total)} fuerte />
          <Fila etiqueta={`Anticipo ${c.anticipoPct}%`} valor={$(r.anticipo)} />
          <Fila etiqueta="Saldo a la entrega" valor={$(r.saldo)} />
        </dl>
        {d.imagenes.length > 0 && (
          <p className="mt-3 text-xs text-muted">
            Diseño propuesto con {d.imagenes.length} {d.imagenes.length === 1 ? "imagen" : "imágenes"}
            {d.imagenes.some((i) => i.pie) ? `: ${d.imagenes.filter((i) => i.pie).map((i) => `«${i.pie}»`).join(", ")}` : ""}. Se ven en el PDF.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Reglas de precio de esa versión</h2>
        <p className="text-sm text-foreground">
          Margen de materiales {c.margenPct}% · mano de obra {c.manoDeObraManual !== null ? $(c.manoDeObraManual) : `${c.manoDeObraPct}%`} · anticipo{" "}
          {c.anticipoPct}% · IVA {c.ivaPct}%
        </p>
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-foreground">
          Costeo interno <span className="font-normal text-muted">(el cliente no lo ve)</span>
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-1 pr-3">Material</th>
                <th className="py-1 pr-3">Proveedor</th>
                <th className="py-1 pr-3 text-right">Cant.</th>
                <th className="py-1 pr-3 text-right">Valor unit.</th>
                <th className="py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.id} className="border-t border-border align-top">
                  <td className="py-1.5 pr-3 text-foreground">
                    {i.material}
                    {i.mueble || i.detalle ? <span className="block text-xs text-muted">{[i.mueble, i.detalle].filter(Boolean).join(" · ")}</span> : null}
                    {i.esFlete && <span className="block text-xs text-muted">Flete: a costo, sin margen</span>}
                    {i.esOtro && <span className="block text-xs text-muted">Otro ítem: se cobra tal cual</span>}
                  </td>
                  <td className="py-1.5 pr-3 text-muted">{i.proveedor ?? "—"}</td>
                  <td className="py-1.5 pr-3 text-right text-foreground">
                    {i.cantidad} {i.unidad ?? ""}
                  </td>
                  <td className="py-1.5 pr-3 text-right text-foreground">{$(i.valorUnitario)}</td>
                  <td className="py-1.5 text-right text-foreground">{$(i.cantidad * i.valorUnitario)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="mt-3 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          <Fila etiqueta="Costo de materiales + flete" valor={$(r.costoMateriales + r.costoFlete)} />
          <Fila etiqueta="Ganancia estimada (neto − costo)" valor={$(r.gananciaEstimada)} />
        </dl>
      </section>
    </div>
  );
}
