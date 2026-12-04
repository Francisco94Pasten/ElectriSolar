import Link from "next/link";
import { hoyEnChile } from "@/lib/fechas";
import { direccionActual, enlaceFicha } from "@/lib/volver";
import { listarPublicaciones, type EstadoPublicacion } from "@/lib/services/redes";
import { FilaEnlace } from "@/components/fila-enlace";

const ESTADOS: { valor: EstadoPublicacion; texto: string; clase: string }[] = [
  { valor: "idea", texto: "Idea", clase: "bg-background text-muted" },
  { valor: "borrador", texto: "Borrador", clase: "bg-background text-foreground" },
  { valor: "programada", texto: "Programada", clase: "bg-warning-bg text-warning" },
  { valor: "publicada", texto: "Publicada", clase: "bg-success-bg text-success" },
];

type Fila = Awaited<ReturnType<typeof listarPublicaciones>>[number];

function Tabla({ filas, volver, hoy }: { filas: Fila[]; volver: string; hoy: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <tbody>
          {filas.map((p) => {
            const e = ESTADOS.find((x) => x.valor === p.estado)!;
            const vencida = p.estado === "programada" && !!p.fecha && p.fecha < hoy;
            return (
              <FilaEnlace key={p.id} href={enlaceFicha(`/redes/${p.id}`, volver)} className="border-b border-border last:border-0">
                <td className="whitespace-nowrap px-4 py-2 text-muted">
                  {p.fecha ? new Date(p.fecha).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" }) : "Sin fecha"}
                  {p.hora && <span className="block text-xs">{p.hora}</span>}
                </td>
                <td className="px-4 py-2 text-foreground">
                  <span className="font-medium">{p.titulo}</span>
                  <span className="block text-xs text-muted">
                    {p.numeroCotizacion ? `Trabajo ${p.numeroCotizacion} · ` : ""}
                    {p.imagenes.length} imagen{p.imagenes.length === 1 ? "" : "es"}
                  </span>
                </td>
                <td className="px-4 py-2 text-xs text-muted">{p.redes.join(" · ") || "—"}</td>
                <td className="px-4 py-2 text-right">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${e.clase}`}>{e.texto}</span>
                  {vencida && <span className="ml-2 text-xs text-danger">fecha pasada</span>}
                </td>
              </FilaEnlace>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function RedesPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const { estado } = await searchParams;
  const filtro = ESTADOS.find((e) => e.valor === estado)?.valor;
  const volver = direccionActual("/redes", { estado: filtro });
  const hoy = hoyEnChile();
  const todas = await listarPublicaciones(filtro ? { estado: filtro } : undefined);

  const programadas = todas.filter((p) => p.estado === "programada");
  const pendientes = todas.filter((p) => p.estado === "idea" || p.estado === "borrador");
  const publicadas = todas.filter((p) => p.estado === "publicada").sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""));

  const seccion = (titulo: string, filas: Fila[], vacio?: string) => (
    <section key={titulo}>
      <h2 className="mb-2 text-sm font-semibold text-foreground">
        {titulo} <span className="font-normal text-muted">({filas.length})</span>
      </h2>
      {filas.length ? <Tabla filas={filas} volver={volver} hoy={hoy} /> : vacio ? <p className="text-sm text-muted">{vacio}</p> : null}
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Publicaciones</h1>
        <Link
          href="/redes/nueva"
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          + Nueva publicación
        </Link>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {/* <a> nativo: ver nota en clientes/page.tsx sobre Link y query string. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/redes" className={`rounded-full border px-3 py-1 ${!filtro ? "border-accent text-accent" : "border-border text-muted hover:text-foreground"}`}>
          Todas
        </a>
        {ESTADOS.map((e) => (
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a
            key={e.valor}
            href={`/redes?estado=${e.valor}`}
            className={`rounded-full border px-3 py-1 ${filtro === e.valor ? "border-accent text-accent" : "border-border text-muted hover:text-foreground"}`}
          >
            {e.texto}
          </a>
        ))}
      </div>

      {todas.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
          Todavía no hay publicaciones. Crea la primera, o desde una cotización con “Crear publicación de este trabajo”.
        </p>
      ) : filtro ? (
        seccion(ESTADOS.find((e) => e.valor === filtro)!.texto, todas)
      ) : (
        <>
          {seccion("Programadas", programadas, "No hay publicaciones programadas.")}
          {seccion("Ideas y borradores", pendientes)}
          {seccion("Publicadas", publicadas)}
        </>
      )}
    </div>
  );
}
