import Link from "next/link";
import { verifySession } from "@/lib/auth/dal";
import { NAV, puedeVerNav } from "@/lib/nav";
import { ZONA_HORARIA } from "@/lib/fechas";
import { resumenDelMes } from "@/lib/services/resumen";

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

// Inicio: saluda, resume el mes del negocio (cobrado, por cobrar, gastado y el
// F29) y deja los accesos a mano.
function fechaLarga() {
  return new Date().toLocaleDateString("es-CL", {
    day: "numeric",
    month: "long",
    timeZone: ZONA_HORARIA,
  });
}

export default async function InicioPage() {
  const session = await verifySession();
  // El resumen trae plata del negocio: el rol "taller" no lo ve (y requireRol
  // lo devolveria a esta misma pantalla).
  const resumen = session.rol === "taller" ? null : await resumenDelMes();
  const textoDias = (d: number) => (d < 0 ? `pasó hace ${-d} días` : d === 0 ? "vence hoy" : `faltan ${d} días`);

  const grupos = NAV.filter((g) => g.label !== null).map((g) => ({
    label: g.label,
    items: g.items.filter((i) => i.implemented && puedeVerNav(session.rol, i.minRol)),
  }));

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground">
        Hola, {session.nombre?.split(" ")[0] ?? ""}
      </h1>
      <p className="mt-1 text-sm text-muted">{fechaLarga()}</p>

      {resumen && (
      <div className="mt-6 rounded-lg border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Resumen de {MESES[resumen.mes - 1]}</h2>
        <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Cobrado</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{$(resumen.cobrado)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Por cobrar</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{$(resumen.porCobrar)}</p>
            <p className="text-xs text-muted">
              {resumen.trabajosActivos} trabajo{resumen.trabajosActivos === 1 ? "" : "s"} aceptado{resumen.trabajosActivos === 1 ? "" : "s"}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Gastado</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{$(resumen.gastado)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">F29 de {MESES[resumen.mes - 1]}</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{$(resumen.f29Actual.total)}</p>
            <p className="text-xs text-muted">se paga hasta el {resumen.f29Actual.vence.split("-").reverse().join("-")}</p>
          </div>
        </div>
        {resumen.f29Pendiente && (
          <Link
            href={`/f29?anio=${resumen.f29Pendiente.anio}&mes=${resumen.f29Pendiente.mes}`}
            className={`mt-4 block rounded-md px-3 py-2 text-sm ${resumen.f29Pendiente.dias < 0 ? "bg-danger-bg text-danger" : resumen.f29Pendiente.dias <= 5 ? "bg-warning-bg text-warning" : "bg-background text-muted"}`}
          >
            F29 de {MESES[resumen.f29Pendiente.mes - 1]} sin pagar: {$(resumen.f29Pendiente.total)} ·{" "}
            {textoDias(resumen.f29Pendiente.dias)}
          </Link>
        )}
      </div>
      )}

      <h2 className="mb-3 mt-8 text-sm font-semibold text-foreground">Ir a</h2>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
        {grupos.map(
          (grupo) =>
            grupo.items.length > 0 && (
              <div key={grupo.label}>
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-accent">
                  {grupo.label}
                </p>
                <ul className="space-y-1">
                  {grupo.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="text-sm text-foreground hover:text-accent hover:underline"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ),
        )}
      </div>
    </div>
  );
}
