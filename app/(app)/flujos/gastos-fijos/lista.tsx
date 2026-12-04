import Link from "next/link";
import { FilaEnlace } from "@/components/fila-enlace";
import { cambiarEstadoGastoFijoAction } from "./actions";

type Gasto = {
  id: string;
  nombre: string;
  categoriaNombre: string | null;
  montoMensual: string;
  fechaInicio: string;
  duracionTipo: "meses" | "indefinido";
  duracionMeses: number | null;
  estado: "activo" | "pausado" | "finalizado";
  cuentaNombre?: string | null;
  automatico?: boolean;
  moneda?: string;
  montoUf?: string | null;
  diaVencimiento?: number | null;
};

const ESTADO_LABEL: Record<string, string> = {
  activo: "Activo",
  pausado: "Pausado",
  finalizado: "Finalizado",
};

const ESTADO_CLASS: Record<string, string> = {
  activo: "text-success",
  pausado: "text-warning",
  finalizado: "text-muted",
};

// La tabla de gastos fijos, igual para los del negocio y los personales:
// solo cambia la ruta base de cada uno.
export function ListaGastosFijos({ gastos, base }: { gastos: Gasto[]; base: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-2">Nombre</th>
            <th className="px-4 py-2">Categoria</th>
            <th className="px-4 py-2 text-right">Monto mensual</th>
            <th className="px-4 py-2">Inicio</th>
            <th className="px-4 py-2">Duracion</th>
            <th className="px-4 py-2">Estado</th>
            <th className="px-4 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {gastos.map((g) => (
            <FilaEnlace key={g.id} href={`${base}/${g.id}`} className="border-b border-border last:border-0">
              <td className="px-4 py-2 text-foreground">
                <Link href={`${base}/${g.id}`} className="hover:text-accent hover:underline">
                  {g.nombre}
                </Link>
                {(g.cuentaNombre || g.diaVencimiento) && (
                  <span className="block text-xs text-muted">
                    {[
                      g.diaVencimiento ? `vence el día ${g.diaVencimiento}` : null,
                      g.cuentaNombre ? `${g.cuentaNombre} · ${g.automatico ? "se anota solo" : "se paga a mano"}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </td>
              <td className="px-4 py-2 text-muted">{(g.categoriaNombre ?? "").replace(/^personal:\s*/i, "")}</td>
              <td className="px-4 py-2 text-right text-foreground">
                {g.moneda === "UF" ? (
                  <>
                    UF {Number(g.montoUf).toLocaleString("es-CL", { maximumFractionDigits: 4 })}
                    <span className="block text-xs text-muted">≈ ${Number(g.montoMensual).toLocaleString("es-CL")}</span>
                  </>
                ) : (
                  <>${Number(g.montoMensual).toLocaleString("es-CL")}</>
                )}
              </td>
              <td className="px-4 py-2 text-muted">{g.fechaInicio}</td>
              <td className="px-4 py-2 text-muted">
                {g.duracionTipo === "indefinido" ? "Indefinido" : `${g.duracionMeses} meses`}
              </td>
              <td className="px-4 py-2">
                <span className={ESTADO_CLASS[g.estado]}>{ESTADO_LABEL[g.estado]}</span>
              </td>
              <td className="px-4 py-2 text-right">
                <div className="flex justify-end gap-3">
                  {g.estado === "activo" && (
                    <>
                      <form action={cambiarEstadoGastoFijoAction.bind(null, g.id, "pausado")}>
                        <button type="submit" className="text-xs text-accent hover:underline">
                          Pausar
                        </button>
                      </form>
                      <form action={cambiarEstadoGastoFijoAction.bind(null, g.id, "finalizado")}>
                        <button type="submit" className="text-xs text-muted hover:underline">
                          Finalizar
                        </button>
                      </form>
                    </>
                  )}
                  {g.estado !== "activo" && (
                    <form action={cambiarEstadoGastoFijoAction.bind(null, g.id, "activo")}>
                      <button type="submit" className="text-xs text-accent hover:underline">
                        Reactivar
                      </button>
                    </form>
                  )}
                  <Link href={`${base}/${g.id}`} className="text-xs text-muted hover:text-accent hover:underline">
                    Editar
                  </Link>
                </div>
              </td>
            </FilaEnlace>
          ))}
          {gastos.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-6 text-center text-sm text-muted">
                Todavia no hay gastos fijos cargados.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
