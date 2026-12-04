import {
  resumenPorCategoria,
  flujoMensual,
  ivaMensual,
} from "@/lib/services/reportes";
import { FlujoMensualChart } from "./flujo-mensual-chart";
import { BarrasCategoria } from "./barras-categoria";

function primerDiaAnio(anio: number) {
  return `${anio}-01-01`;
}
function ultimoDiaAnio(anio: number) {
  return `${anio}-12-31`;
}

export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; anio?: string }>;
}) {
  const sp = await searchParams;
  const anio = Number(sp.anio) || new Date().getFullYear();
  const desde = sp.desde || primerDiaAnio(anio);
  const hasta = sp.hasta || ultimoDiaAnio(anio);

  const [resumen, mensual, iva] = await Promise.all([
    resumenPorCategoria(desde, hasta),
    flujoMensual(anio),
    ivaMensual(anio),
  ]);

  const MESES_CORTOS = [
    "Ene", "Feb", "Mar", "Abr", "May", "Jun",
    "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
  ];

  const resultado = resumen.totalIngresos - resumen.totalEgresos;
  const inputClass =
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

  const anioActual = new Date().getFullYear();
  const anios = [anioActual, anioActual - 1, anioActual - 2];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Reportes</h1>
        <a
          href={`/api/reportes/export?desde=${desde}&hasta=${hasta}&anio=${anio}`}
          className="rounded-md border border-border px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-hover"
        >
          Exportar a Excel
        </a>
      </div>

      <form className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">
            Desde
          </label>
          <input type="date" name="desde" defaultValue={desde} className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">
            Hasta
          </label>
          <input type="date" name="hasta" defaultValue={hasta} className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">
            Año (flujo mensual)
          </label>
          <select name="anio" defaultValue={anio} className={inputClass}>
            {anios.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            className="w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            Filtrar
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">
            Ingresos ({desde} a {hasta})
          </p>
          <p className="mt-1 text-2xl font-semibold" style={{ color: "var(--chart-ingresos)" }}>
            ${resumen.totalIngresos.toLocaleString("es-CL")}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Egresos</p>
          <p className="mt-1 text-2xl font-semibold" style={{ color: "var(--chart-egresos)" }}>
            ${resumen.totalEgresos.toLocaleString("es-CL")}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Resultado</p>
          <p
            className={`mt-1 text-2xl font-semibold ${resultado >= 0 ? "text-success" : "text-danger"}`}
          >
            ${resultado.toLocaleString("es-CL")}
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Flujo anual {anio} — mes a mes
          </h2>
          <div className="flex items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: "var(--chart-ingresos)" }}
              />
              Ingresos
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: "var(--chart-egresos)" }}
              />
              Egresos
            </span>
          </div>
        </div>
        <FlujoMensualChart datos={mensual} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Ingresos por categoria
          </h2>
          <BarrasCategoria filas={resumen.ingresos} color="ingresos" />
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Egresos por categoria
          </h2>
          <BarrasCategoria filas={resumen.egresos} color="egresos" />
        </div>
      </div>

      <div className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          IVA por mes {anio}
        </h2>
        <p className="mb-3 text-xs text-muted">
          Solo lo del negocio. Debito fiscal: facturas (IVA aparte del neto) y
          boletas de venta (IVA incluido). Credito fiscal: solo facturas de
          compra. El detalle y el PPM estan en F29 del mes.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-2 py-1">Mes</th>
                <th className="px-2 py-1 text-right">Debito fiscal</th>
                <th className="px-2 py-1 text-right">Credito fiscal</th>
                <th className="px-2 py-1 text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {iva.map((m) => (
                <tr key={m.mes} className="border-b border-border last:border-0">
                  <td className="px-2 py-1 text-foreground">{MESES_CORTOS[m.mes - 1]}</td>
                  <td className="px-2 py-1 text-right text-muted">
                    ${Math.round(m.debitoFiscal).toLocaleString("es-CL")}
                  </td>
                  <td className="px-2 py-1 text-right text-muted">
                    ${Math.round(m.creditoFiscal).toLocaleString("es-CL")}
                  </td>
                  <td
                    className={`px-2 py-1 text-right font-medium ${m.balance >= 0 ? "text-danger" : "text-success"}`}
                  >
                    ${Math.round(m.balance).toLocaleString("es-CL")}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-medium">
                <td className="px-2 py-1 text-foreground">Total</td>
                <td className="px-2 py-1 text-right text-foreground">
                  ${Math.round(iva.reduce((a, m) => a + m.debitoFiscal, 0)).toLocaleString("es-CL")}
                </td>
                <td className="px-2 py-1 text-right text-foreground">
                  ${Math.round(iva.reduce((a, m) => a + m.creditoFiscal, 0)).toLocaleString("es-CL")}
                </td>
                <td className="px-2 py-1 text-right text-foreground">
                  ${Math.round(iva.reduce((a, m) => a + m.balance, 0)).toLocaleString("es-CL")}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

    </div>
  );
}
