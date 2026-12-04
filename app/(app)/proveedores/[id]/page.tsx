import Link from "next/link";
import { notFound } from "next/navigation";
import { enlaceFicha, leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { comprasDeProveedor, obtenerProveedor } from "@/lib/services/proveedores";
import { ProveedorForm } from "../proveedor-form";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

export default async function ProveedorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const atras = leerVolver(sp[PARAM_VOLVER], { href: "/proveedores", texto: "Proveedores" });
  const [proveedor, compras] = await Promise.all([obtenerProveedor(id), comprasDeProveedor(id)]);
  if (!proveedor) notFound();

  const gastado = compras.filter((c) => c.comprado).reduce((a, c) => a + Number(c.precioReal ?? 0), 0);
  const porComprar = compras
    .filter((c) => !c.comprado && c.estado === "aceptada")
    .reduce((a, c) => a + Number(c.cantidad) * Number(c.valorUnitario), 0);
  const volverAqui = `/proveedores/${id}`;

  return (
    <div className="space-y-4">
      <Link href={atras.href} className="text-sm text-muted hover:text-accent hover:underline">
        &larr; {atras.texto}
      </Link>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold text-foreground">{proveedor.nombre}</h1>
        <p className="text-sm text-muted">
          Comprado {$(gastado)}
          {porComprar > 0 && <> · por comprar {$(porComprar)}</>}
        </p>
      </div>

      <ProveedorForm proveedorId={id} initial={proveedor} />

      <section className="overflow-x-auto rounded-lg border border-border bg-surface">
        <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
          Materiales de las cotizaciones
        </h2>
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Trabajo</th>
              <th className="px-3 py-2">Material</th>
              <th className="px-3 py-2 text-right">Cantidad</th>
              <th className="px-3 py-2 text-right">Presupuestado</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2 text-right">Pagado</th>
            </tr>
          </thead>
          <tbody>
            {compras.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0">
                <td className="px-3 py-2">
                  <Link
                    href={enlaceFicha(`/cotizaciones/${c.cotizacionId}`, volverAqui)}
                    className="text-foreground hover:text-accent hover:underline"
                  >
                    {c.numero}
                  </Link>
                </td>
                <td className="px-3 py-2 text-foreground">{c.material}</td>
                <td className="px-3 py-2 text-right text-muted">
                  {Number(c.cantidad).toLocaleString("es-CL")} {c.unidad ?? ""}
                </td>
                <td className="px-3 py-2 text-right text-muted">{$(Number(c.cantidad) * Number(c.valorUnitario))}</td>
                <td className="px-3 py-2">
                  {c.comprado ? (
                    <span className="text-success">
                      Comprado{c.fechaCompra ? ` el ${new Date(c.fechaCompra).toLocaleDateString("es-CL", { timeZone: "UTC" })}` : ""}
                    </span>
                  ) : (
                    <span className="text-muted">Pendiente</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right text-foreground">{c.comprado && c.precioReal ? $(Number(c.precioReal)) : "—"}</td>
              </tr>
            ))}
            {compras.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted">
                  Todavía no hay materiales de cotizaciones asignados a este proveedor.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
