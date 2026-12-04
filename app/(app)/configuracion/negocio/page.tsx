import { verifySession } from "@/lib/auth/dal";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { gastoPorMes } from "@/lib/agentes/cotizaciones/conversaciones";
import { NegocioForm } from "./negocio-form";

const NOMBRE_AGENTE: Record<string, string> = { cotizaciones: "Asistente de cotizaciones" };

export default async function NegocioPage() {
  const [session, config, gasto] = await Promise.all([verifySession(), obtenerConfiguracion(), gastoPorMes()]);
  return (
    <div>
      <h1 className="mb-4 text-lg font-semibold text-foreground">Datos y reglas</h1>
      <NegocioForm config={config} puedeEditar={session.rol === "administrador"} />

      <section className="mt-6 max-w-3xl overflow-x-auto rounded-lg border border-border bg-surface">
        <h2 className="border-b border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
          Gasto de los agentes con IA
        </h2>
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Mes</th>
              <th className="px-3 py-2">Agente</th>
              <th className="px-3 py-2 text-right">Llamadas</th>
              <th className="px-3 py-2 text-right">Gasto</th>
            </tr>
          </thead>
          <tbody>
            {gasto.map((g) => (
              <tr key={`${g.mes}-${g.agente}`} className="border-b border-border last:border-0">
                <td className="px-3 py-2 text-foreground">{g.mes}</td>
                <td className="px-3 py-2 text-muted">{NOMBRE_AGENTE[g.agente] ?? g.agente}</td>
                <td className="px-3 py-2 text-right text-muted">{g.llamadas}</td>
                <td className="px-3 py-2 text-right text-foreground">
                  US${g.costoUsd.toFixed(2)} (≈ ${Math.round(g.costoUsd * config.usdClp).toLocaleString("es-CL")})
                </td>
              </tr>
            ))}
            {gasto.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-sm text-muted">
                  Todavía no se ha usado ningún agente.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
