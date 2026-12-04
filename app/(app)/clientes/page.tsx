import Link from "next/link";
import { direccionActual, enlaceFicha } from "@/lib/volver";
import { listarClientes } from "@/lib/services/clientes";
import { eliminarClienteAction } from "./actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { FilaEnlace } from "@/components/fila-enlace";

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  // La ficha vuelve a esta lista, con el filtro puesto.
  const volverAqui = direccionActual("/clientes", { q });
  const clientes = await listarClientes(q ? { texto: q } : undefined);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Clientes</h1>
        <Link
          href="/clientes/nuevo"
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          + Nuevo cliente
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Buscar por nombre, razon social o RUT..."
            className="w-full min-w-0 max-w-2xl flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
          />
          <button
            type="submit"
            className="shrink-0 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            Buscar
          </button>
        </form>
        {q && (
          // <a> nativo, no next/link: Link a la misma ruta solo cambiando el
          // query string no estaba disparando la navegacion (bug observado
          // en esta version de Next) — un <a> fuerza la navegacion real.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a
            href="/clientes"
            className="text-sm text-muted hover:text-accent hover:underline"
          >
            Limpiar busqueda
          </a>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2">Nombre</th>
              <th className="px-4 py-2">RUT</th>
              <th className="px-4 py-2">Telefono</th>
              <th className="px-4 py-2">Contacto</th>
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {clientes.map((c) => (
              <FilaEnlace key={c.id} href={enlaceFicha(`/clientes/${c.id}`, volverAqui)} className="border-b border-border last:border-0">
                <td className="px-4 py-2 font-medium text-foreground">
                  <Link
                    href={enlaceFicha(`/clientes/${c.id}`, volverAqui)}
                    className="hover:text-accent hover:underline"
                  >
                    {c.nombre}
                  </Link>
                </td>
                <td className="px-4 py-2 text-muted">{c.rut ?? "-"}</td>
                <td className="px-4 py-2 text-muted">{c.telefono ?? "-"}</td>
                <td className="px-4 py-2 text-muted">{c.contacto ?? "-"}</td>
                <td className="px-4 py-2 text-muted">{c.email ?? "-"}</td>
                <td className="px-4 py-2 text-right">
                  <form action={eliminarClienteAction.bind(null, c.id)}>
                    <ConfirmSubmitButton
                      className="text-xs text-danger hover:underline"
                      confirmMessage={`¿Eliminar al cliente "${c.nombre}"? Esta accion no se puede deshacer.`}
                    >
                      Eliminar
                    </ConfirmSubmitButton>
                  </form>
                </td>
              </FilaEnlace>
            ))}
            {clientes.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted">
                  {q
                    ? "No hay clientes que coincidan con la busqueda."
                    : "Todavia no hay clientes cargados."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
