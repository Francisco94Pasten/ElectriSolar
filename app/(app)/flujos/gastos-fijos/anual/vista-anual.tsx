import Link from "next/link";
import { enlaceFicha } from "@/lib/volver";
import { gastosFijosDelAnio, type AmbitoGastoFijo } from "@/lib/services/gastosFijos";
import { hoyEnChile } from "@/lib/fechas";

const MESES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

function miles(n: number) {
  return `$${Math.round(n).toLocaleString("es-CL")}`;
}

// Vista anual de los gastos fijos, al estilo de la planilla que se usaba
// antes: los 12 meses de un vistazo, con lo pagado y lo pendiente. La usan
// los gastos fijos del negocio y los personales; cambian las rutas.
export async function VistaAnualGastosFijos({
  anioParam,
  ambito,
  base,
}: {
  anioParam?: string;
  ambito: AmbitoGastoFijo;
  // Ruta de la lista de gastos fijos de ese ambito.
  base: string;
}) {
  const anioActual = Number(hoyEnChile().slice(0, 4));
  const anio = Number(anioParam) || anioActual;
  // El detalle vuelve a este mismo anio, no al listado de gastos fijos.
  const volverAqui = `${base}/anual?anio=${anio}`;

  const { filas, anios } = await gastosFijosDelAnio(anio, ambito);

  // Totales por mes, para el pie de la tabla.
  const totalPorMes = MESES.map((_, mes) =>
    filas.reduce((a, f) => {
      const c = f.meses[mes];
      return a + (c.estado === "pagado" ? Number(c.valor) : 0);
    }, 0),
  );
  const totalAnio = totalPorMes.reduce((a, b) => a + b, 0);
  const pendientesTotal = filas.reduce((a, f) => a + f.mesesPendientes, 0);

  return (
    <div className="space-y-4">
      <Link
        href={base}
        className="text-sm text-muted hover:text-accent hover:underline"
      >
        &larr; Gastos fijos
      </Link>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Gastos fijos {anio}</h1>
          <p className="mt-1 text-sm text-muted">
            Pagado en el año: <span className="font-semibold text-foreground">{miles(totalAnio)}</span>
            {pendientesTotal > 0 && (
              <>
                {" · "}
                <span className="text-warning">
                  {pendientesTotal} {pendientesTotal === 1 ? "mes pendiente" : "meses pendientes"}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {anios.map((a) => (
            // Link nativo a proposito: cambiar solo el query string hacia la
            // misma ruta no dispara navegacion con <Link> en esta version de
            // Next (ver el mismo caso en Clientes y Catalogo).
            <a
              key={a}
              href={`${base}/anual?anio=${a}`}
              className={`rounded-md border px-2 py-1 text-sm ${
                a === anio
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border text-foreground hover:bg-surface-hover"
              }`}
            >
              {a}
            </a>
          ))}
        </div>
      </div>

      {filas.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          No hay gastos fijos cargados todavia.{" "}
          <Link href={base} className="text-accent hover:underline">
            Cargarlos aca
          </Link>
          .
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface px-3 py-2">Gasto</th>
                    <th className="px-3 py-2 text-right">Mensual</th>
                    {MESES.map((m) => (
                      <th key={m} className="px-2 py-2 text-center">
                        {m}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.id} className="border-b border-border last:border-0">
                      <td className="sticky left-0 z-10 bg-surface px-3 py-2">
                        <Link
                          href={enlaceFicha(`${base}/${f.id}`, volverAqui)}
                          className="font-medium text-foreground hover:text-accent hover:underline"
                        >
                          {f.nombre}
                        </Link>
                        <span className="block text-xs text-muted">
                          {f.categoria}
                          {f.estadoGasto !== "activo" && ` · ${f.estadoGasto}`}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted">
                        {miles(Number(f.montoMensual))}
                      </td>
                      {f.meses.map((c, mes) => (
                        <td key={mes} className="px-1 py-2 text-center">
                          {c.estado === "pagado" ? (
                            ambito === "negocio" ? (
                              <Link
                                href={enlaceFicha(`/flujos/egresos/${c.movimientoId}`, volverAqui)}
                                title={`Pagado el ${c.fecha}`}
                                className="block rounded bg-success-bg px-1 py-1 text-[11px] font-medium tabular-nums text-success hover:underline"
                              >
                                {miles(Number(c.valor))}
                              </Link>
                            ) : (
                              <span
                                title={`Pagado el ${c.fecha}`}
                                className="block rounded bg-success-bg px-1 py-1 text-[11px] font-medium tabular-nums text-success"
                              >
                                {miles(Number(c.valor))}
                              </span>
                            )
                          ) : c.estado === "pendiente" ? (
                            <span className="block rounded bg-warning-bg px-1 py-1 text-[11px] font-medium text-warning">
                              Pendiente
                            </span>
                          ) : (
                            <span className="block px-1 py-1 text-[11px] text-muted">-</span>
                          )}
                        </td>
                      ))}
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                        {miles(f.totalPagado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border">
                    <td className="sticky left-0 z-10 bg-surface px-3 py-2 text-xs uppercase text-muted">
                      Total pagado
                    </td>
                    <td />
                    {totalPorMes.map((t, mes) => (
                      <td
                        key={mes}
                        className="px-1 py-2 text-center text-[11px] font-semibold tabular-nums"
                      >
                        {t > 0 ? miles(t) : "-"}
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                      {miles(totalAnio)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <p className="text-xs text-muted">
            Verde = pagado{ambito === "negocio" ? " (se abre el egreso al hacer clic)" : ""}. Amarillo = el gasto estaba vigente
            ese mes y no tiene egreso registrado. Raya = el gasto no corresponde ese mes (todavia
            no empezaba, ya termino sus cuotas, o el mes no ha llegado).
          </p>
        </>
      )}
    </div>
  );
}
