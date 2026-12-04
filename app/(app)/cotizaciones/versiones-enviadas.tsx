import Link from "next/link";
import { guardarVersionManualAction } from "./actions";

type Version = { id: string; numero: number; motivo: string; total: string; createdAt: Date };

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

// Respaldo de lo que se le mandó al cliente: cada versión guardada se puede abrir con todos sus valores.
export function VersionesEnviadas({ cotizacionId, versiones, estado }: { cotizacionId: string; versiones: Version[]; estado: string }) {
  if (estado === "borrador" && versiones.length === 0) return null;
  return (
    <section className="mb-4 rounded-lg border border-border bg-surface p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Versiones enviadas al cliente</h2>
        <form action={guardarVersionManualAction.bind(null, cotizacionId)}>
          <button type="submit" className="text-xs text-accent hover:underline">
            Guardar la cotización de hoy como versión enviada
          </button>
        </form>
      </div>
      {versiones.length === 0 ? (
        <p className="text-sm text-muted">
          Todavía no hay una versión guardada. Se guarda sola cuando marcas la cotización como enviada; si ya la enviaste antes, guarda la de hoy
          con el enlace de arriba.
        </p>
      ) : (
        <ul className="divide-y divide-border text-sm">
          {[...versiones].reverse().map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-foreground">
                Versión {v.numero}
                <span className="ml-2 text-xs text-muted">
                  {v.createdAt.toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric" })} ·{" "}
                  {v.motivo === "manual" ? "guardada a mano" : "al enviarla"} · total {$(Number(v.total))}
                </span>
              </span>
              <span className="flex gap-3 text-xs">
                <Link href={`/cotizaciones/${cotizacionId}/versiones/${v.id}`} className="text-accent hover:underline">
                  Ver todo
                </Link>
                <a href={`/api/cotizaciones/${cotizacionId}/versiones/${v.id}/pdf`} target="_blank" rel="noopener" className="text-accent hover:underline">
                  PDF
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
