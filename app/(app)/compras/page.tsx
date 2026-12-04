import Link from "next/link";
import { enlaceFicha } from "@/lib/volver";
import { comprasPendientes } from "@/lib/services/cotizaciones";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

export default async function ComprasPorTrabajoPage() {
  const grupos = await comprasPendientes();
  const totalGeneral = grupos.reduce((a, g) => a + g.total, 0);

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <h1 className="text-lg font-semibold text-foreground">Compras por trabajo</h1>
        {grupos.length > 0 && (
          <span className="text-sm text-muted">Por comprar: {$(totalGeneral)}</span>
        )}
      </div>
      <p className="mb-4 text-sm text-muted">
        Lo que falta comprar de las cotizaciones aceptadas, agrupado por proveedor. Para marcar algo como
        comprado, ábrelo desde su cotización.
      </p>

      {grupos.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
          No hay nada por comprar. Aquí aparecen los materiales de las cotizaciones que marques como aceptadas.
        </p>
      ) : (
        <div className="space-y-4">
          {grupos.map((g) => (
            <section key={g.proveedor} className="overflow-x-auto rounded-lg border border-border bg-surface">
              <div className="flex items-center justify-between border-b border-border bg-background px-4 py-2">
                <h2 className="text-sm font-semibold text-foreground">{g.proveedor}</h2>
                <span className="text-sm text-muted">{$(g.total)}</span>
              </div>
              <table className="w-full text-sm">
                <tbody>
                  {g.filas.map((f) => (
                    <tr key={f.item.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2">
                        <Link
                          href={enlaceFicha(`/cotizaciones/${f.cotizacionId}`, "/compras")}
                          className="font-medium text-foreground hover:text-accent hover:underline"
                        >
                          {f.numero}
                        </Link>
                        <div className="text-xs text-muted">{f.clienteNombre ?? "Sin cliente"}</div>
                      </td>
                      <td className="px-4 py-2 text-foreground">
                        {f.item.material}
                        {f.item.detalle && <div className="text-xs text-muted">{f.item.detalle}</div>}
                      </td>
                      <td className="px-4 py-2 text-right text-muted">
                        {Number(f.item.cantidad).toLocaleString("es-CL")} {f.item.unidad ?? ""}
                      </td>
                      <td className="px-4 py-2 text-right text-foreground">
                        {$(Number(f.item.cantidad) * Number(f.item.valorUnitario))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
