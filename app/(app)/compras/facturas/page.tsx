import { MARCA } from "@/lib/marca";
import Link from "next/link";
import { requireRol } from "@/lib/auth/dal";
import { listarCompras } from "@/lib/services/compras";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const fechaCorta = (f: string) => new Date(f).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const DOC: Record<string, string> = { factura: "Factura", boleta: "Boleta", sin_documento: "Sin documento" };

export default async function ComprasPage() {
  await requireRol("administrador");
  const filas = await listarCompras();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Compras</h1>
        <p className="text-sm text-muted">
          Cada factura o boleta completa, repartida entre trabajos, inventario y taller. Se anotan hablando con {MARCA.asistente}: pásale la foto o cuéntale qué compraste.
        </p>
      </div>
      {filas.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-4 py-6 text-center text-sm text-muted">Aún no hay compras completas registradas.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-sm">
            <tbody>
              {filas.map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0 hover:bg-surface-hover">
                  <td className="px-4 py-2 text-muted">{fechaCorta(c.fecha)}</td>
                  <td className="px-4 py-2">
                    <Link href={`/compras/facturas/${c.id}`} className="font-medium text-foreground hover:text-accent hover:underline">
                      {c.proveedorNombre ?? "Sin proveedor"}
                    </Link>
                    <span className="block text-xs text-muted">
                      {DOC[c.documento] ?? c.documento}
                      {c.numeroDocumento ? ` ${c.numeroDocumento}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">{$(Number(c.totalConIva))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
