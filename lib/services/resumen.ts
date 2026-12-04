import "server-only";
import { and, eq, gte, inArray, lte, sql as rawSql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { cotizaciones, movimientos } from "@/lib/db/schema";
import { cobradoConIva } from "@/lib/contabilidad/iva";
import { hoyEnChile } from "@/lib/fechas";
import { listarCotizaciones } from "@/lib/services/cotizaciones";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { ivaPorMes, obtenerPagoF29, vencimientoF29 } from "@/lib/services/f29";

// Lo que se ve en Inicio: el mes en curso, solo del negocio. Los montos de
// cobros y gastos se muestran con IVA (lo que realmente se movio), aunque en
// la contabilidad las facturas se anoten netas.
export async function resumenDelMes() {
  await requireRol("oficina");
  const hoy = hoyEnChile();
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7));
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  const cfg = await obtenerConfiguracion();
  const ivaPct = Number(cfg.ivaPct);

  const delMes = await db
    .select({
      tipo: movimientos.tipo,
      documento: movimientos.tipoDocumento,
      total: rawSql<string>`sum(${movimientos.valor})`,
    })
    .from(movimientos)
    .where(and(eq(movimientos.ambito, "negocio"), gte(movimientos.fecha, desde), lte(movimientos.fecha, hasta)))
    .groupBy(movimientos.tipo, movimientos.tipoDocumento);

  let cobrado = 0;
  let gastado = 0;
  for (const f of delMes) {
    const bruto = cobradoConIva(f.documento, Number(f.total), ivaPct);
    if (f.tipo === "ingreso") cobrado += bruto;
    else gastado += bruto;
  }

  // Por cobrar: lo que falta de las cotizaciones aceptadas.
  const aceptadas = await listarCotizaciones({ estado: ["aceptada", "terminada", "entregada"] });
  const cobrosPorCotizacion = await db
    .select({
      cotizacionId: movimientos.cotizacionId,
      documento: movimientos.tipoDocumento,
      total: rawSql<string>`sum(${movimientos.valor})`,
    })
    .from(movimientos)
    .innerJoin(cotizaciones, eq(cotizaciones.id, movimientos.cotizacionId))
    .where(and(eq(movimientos.origen, "cotizacion"), inArray(cotizaciones.estado, ["aceptada", "terminada", "entregada"])))
    .groupBy(movimientos.cotizacionId, movimientos.tipoDocumento);
  const cobradoDe = new Map<string, number>();
  for (const c of cobrosPorCotizacion) {
    if (!c.cotizacionId) continue;
    cobradoDe.set(c.cotizacionId, (cobradoDe.get(c.cotizacionId) ?? 0) + cobradoConIva(c.documento, Number(c.total), ivaPct));
  }
  const porCobrar = aceptadas.reduce((a, c) => a + Math.max(0, c.resultado.total - (cobradoDe.get(c.id) ?? 0)), 0);

  const meses = await ivaPorMes(anio);
  const m = meses[mes - 1];
  const vence = vencimientoF29(anio, mes, cfg.diaVencimientoF29);
  // El F29 que toca pagar ahora es el del mes anterior; se muestra ese si
  // todavia no esta pagado, y si no el del mes en curso.
  const mesAnterior = mes === 1 ? { a: anio - 1, m: 12 } : { a: anio, m: mes - 1 };
  const mesesAnterior = mesAnterior.a === anio ? meses : await ivaPorMes(mesAnterior.a);
  const f29Anterior = mesesAnterior[mesAnterior.m - 1];
  const pagoAnterior = await obtenerPagoF29(mesAnterior.a, mesAnterior.m);
  const venceAnterior = vencimientoF29(mesAnterior.a, mesAnterior.m, cfg.diaVencimientoF29);
  const hayAnterior = f29Anterior.totalAPagar > 0 || f29Anterior.ventasNetas > 0 || f29Anterior.comprasNetas > 0;

  const dias = (fecha: string) =>
    Math.round((new Date(`${fecha}T00:00:00Z`).getTime() - new Date(`${hoy}T00:00:00Z`).getTime()) / 86400000);

  return {
    mes,
    anio,
    cobrado,
    gastado,
    porCobrar,
    trabajosActivos: aceptadas.length,
    f29Actual: { total: m.totalAPagar, vence, dias: dias(vence) },
    f29Pendiente:
      hayAnterior && !pagoAnterior
        ? { anio: mesAnterior.a, mes: mesAnterior.m, total: f29Anterior.totalAPagar, vence: venceAnterior, dias: dias(venceAnterior) }
        : null,
  };
}
