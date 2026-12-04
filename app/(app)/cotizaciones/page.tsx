import Link from "next/link";
import { direccionActual, enlaceFicha } from "@/lib/volver";
import { listarCotizaciones, type EstadoCotizacion } from "@/lib/services/cotizaciones";
import { FilaEnlace } from "@/components/fila-enlace";

const ESTADOS: { valor: EstadoCotizacion; texto: string; clase: string }[] = [
  { valor: "borrador", texto: "Borrador", clase: "bg-background text-muted" },
  { valor: "enviada", texto: "Enviada", clase: "bg-warning-bg text-warning" },
  { valor: "aceptada", texto: "Aceptada", clase: "bg-success-bg text-success" },
  { valor: "terminada", texto: "Terminada", clase: "bg-success-bg text-success" },
  { valor: "entregada", texto: "Entregada", clase: "bg-accent text-accent-foreground" },
  { valor: "rechazada", texto: "Rechazada", clase: "bg-danger-bg text-danger" },
];

const DOCUMENTO = { factura: "Factura", boleta: "Boleta", no_aplica: "Sin documento" } as const;

export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const { estado } = await searchParams;
  const filtro = ESTADOS.find((e) => e.valor === estado)?.valor;
  const volverAqui = direccionActual("/cotizaciones", { estado: filtro });
  const lista = await listarCotizaciones(filtro ? { estado: filtro } : undefined);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Cotizaciones</h1>
        <div className="flex items-center gap-2">
          <Link
            href="/cotizaciones/asistente"
            className="rounded-md border border-border px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-hover"
          >
            Asistente con IA
          </Link>
          <Link
            href="/cotizaciones/nueva"
            className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            + Nueva cotización
          </Link>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {/* <a> nativo: ver nota en clientes/page.tsx sobre Link y query string. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/cotizaciones" className={`rounded-full border px-3 py-1 ${!filtro ? "border-accent text-accent" : "border-border text-muted hover:text-foreground"}`}>
          Todas
        </a>
        {ESTADOS.map((e) => (
          <a
            key={e.valor}
            href={`/cotizaciones?estado=${e.valor}`}
            className={`rounded-full border px-3 py-1 ${filtro === e.valor ? "border-accent text-accent" : "border-border text-muted hover:text-foreground"}`}
          >
            {e.texto}
          </a>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2 sm:px-4">N°</th>
              <th className="px-3 py-2 sm:px-4">Cliente</th>
              <th className="hidden px-4 py-2 md:table-cell">Ciudad</th>
              <th className="hidden px-4 py-2 md:table-cell">Título</th>
              <th className="hidden px-4 py-2 lg:table-cell">Fecha</th>
              <th className="hidden px-4 py-2 lg:table-cell">Documento</th>
              <th className="px-4 py-2 text-right">Total</th>
              <th className="px-4 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const e = ESTADOS.find((x) => x.valor === c.estado)!;
              return (
                <FilaEnlace
                  key={c.id}
                  href={enlaceFicha(`/cotizaciones/${c.id}`, volverAqui)}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-3 py-2 align-top font-medium text-foreground sm:px-4">{c.numero}</td>
                  <td className="px-3 py-2 text-muted sm:px-4">
                    {c.clienteNombre ?? "—"}
                    {/* En el celular la ciudad y el título van bajo el nombre. */}
                    <span className="block text-xs text-muted/80 md:hidden">
                      {[c.clienteCiudad || c.clienteComuna, c.titulo].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="hidden px-4 py-2 text-muted md:table-cell">{c.clienteCiudad || c.clienteComuna || "—"}</td>
                  <td className="hidden px-4 py-2 text-foreground md:table-cell">{c.titulo || "—"}</td>
                  <td className="hidden px-4 py-2 text-muted lg:table-cell">
                    {new Date(c.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}
                  </td>
                  <td className="hidden px-4 py-2 text-muted lg:table-cell">{DOCUMENTO[c.documento]}</td>
                  <td className="px-3 py-2 text-right align-top text-foreground sm:px-4">
                    ${c.resultado.total.toLocaleString("es-CL")}
                  </td>
                  <td className="px-3 py-2 align-top sm:px-4">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${e.clase}`}>{e.texto}</span>
                  </td>
                </FilaEnlace>
              );
            })}
            {lista.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-sm text-muted">
                  {filtro ? "No hay cotizaciones con ese estado." : "Todavía no hay cotizaciones. Crea la primera con “+ Nueva cotización”."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
