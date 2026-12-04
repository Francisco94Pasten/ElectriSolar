import Link from "next/link";
import { direccionActual, enlaceFicha } from "@/lib/volver";
import { listarProveedoresAdmin, totalesPorProveedor } from "@/lib/services/proveedores";
import { FilaEnlace } from "@/components/fila-enlace";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

export default async function ProveedoresPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const volverAqui = direccionActual("/proveedores", { q });
  const [proveedores, totales] = await Promise.all([
    listarProveedoresAdmin(q ? { texto: q } : undefined),
    totalesPorProveedor(),
  ]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Proveedores</h1>
        <Link
          href="/proveedores/nuevo"
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          + Nuevo proveedor
        </Link>
      </div>

      <form className="mb-4 flex max-w-2xl items-center gap-2">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Buscar por nombre o contacto..."
          className="w-full min-w-0 flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        />
        <button
          type="submit"
          className="shrink-0 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          Buscar
        </button>
        {q && (
          // <a> nativo: ver nota en clientes/page.tsx sobre Link y query string.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/proveedores" className="text-sm text-muted hover:text-accent hover:underline">
            Limpiar
          </a>
        )}
      </form>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2">Nombre</th>
              <th className="px-4 py-2">Contacto</th>
              <th className="px-4 py-2">Teléfono</th>
              <th className="px-4 py-2 text-right">Comprado</th>
              <th className="px-4 py-2 text-right">Por comprar</th>
              <th className="px-4 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {proveedores.map((p) => {
              const t = totales.get(p.id);
              return (
                <FilaEnlace
                  key={p.id}
                  href={enlaceFicha(`/proveedores/${p.id}`, volverAqui)}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-4 py-2 font-medium text-foreground">{p.nombre}</td>
                  <td className="px-4 py-2 text-muted">{p.contacto ?? "—"}</td>
                  <td className="px-4 py-2 text-muted">{p.telefono ?? "—"}</td>
                  <td className="px-4 py-2 text-right text-foreground">{t && t.gastado > 0 ? $(t.gastado) : "—"}</td>
                  <td className="px-4 py-2 text-right text-muted">{t && t.porComprar > 0 ? $(t.porComprar) : "—"}</td>
                  <td className="px-4 py-2">
                    <span className={p.activo ? "text-success" : "text-muted"}>{p.activo ? "Activo" : "Inactivo"}</span>
                  </td>
                </FilaEnlace>
              );
            })}
            {proveedores.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted">
                  {q ? "No hay proveedores que coincidan con la búsqueda." : "Todavía no hay proveedores cargados."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
