import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRol } from "@/lib/auth/dal";
import { formatoCantidad, obtenerCompra } from "@/lib/services/compras";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { anularCompraAction } from "../../actions";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const DOC: Record<string, string> = { factura: "Factura", boleta: "Boleta", sin_documento: "Sin documento" };

export default async function CompraPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requireRol("administrador");
  const { id } = await params;
  const { error } = await searchParams;
  const data = await obtenerCompra(id);
  if (!data) notFound();
  const { compra, lineas } = data;
  return (
    <div className="space-y-4">
      <Link href="/compras/facturas" className="text-sm text-muted hover:text-accent hover:underline">
        &larr; Compras (facturas y boletas)
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-foreground">{compra.proveedorNombre ?? "Compra"}</h1>
          <p className="text-sm text-muted">
            {DOC[compra.documento] ?? compra.documento}
            {compra.numeroDocumento ? ` ${compra.numeroDocumento}` : ""} · {compra.fecha} · {compra.tipoPago} · {$(Number(compra.totalConIva))} con IVA
          </p>
        </div>
        <form action={anularCompraAction.bind(null, id)}>
          <ConfirmSubmitButton
            className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
            confirmMessage="¿Anular esta compra? Se borra su gasto, su costo en los trabajos y su remanente del inventario."
          >
            Anular compra
          </ConfirmSubmitButton>
        </form>
      </div>
      {error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>}
      <div className="space-y-2">
        {lineas.map((l) => (
          <div key={l.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
            <div className="flex justify-between gap-3">
              <span className="font-medium text-foreground">{l.descripcion}</span>
              <span className="tabular-nums text-foreground">{$(Number(l.totalConIva))}</span>
            </div>
            <p className="text-xs text-muted">Compraste {formatoCantidad(Number(l.cantidad), l.unidad)}</p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted">
              {l.asignaciones.map((a) => (
                <li key={a.id}>
                  {formatoCantidad(Number(a.cantidad), l.unidad)} →{" "}
                  {a.destino === "cotizacion" ? (a.numero ?? "cotización") : a.destino === "inventario" ? "inventario (remanente)" : "taller"} · {$(Number(a.costoConIva))}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
