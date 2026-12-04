import "server-only";
import { and, eq, gte, lte, sql as rawSql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  movimientos,
} from "@/lib/db/schema";
import { ivaPorMes } from "@/lib/services/f29";

export async function resumenPorCategoria(desde: string, hasta: string) {
  await requireRol("oficina");

  const filas = await db
    .select({
      tipo: movimientos.tipo,
      categoria: categoriasMovimiento.nombre,
      total: rawSql<string>`sum(${movimientos.valor})`,
    })
    .from(movimientos)
    .leftJoin(
      categoriasMovimiento,
      eq(movimientos.categoriaMovimientoId, categoriasMovimiento.id),
    )
    .where(
      and(
        eq(movimientos.ambito, "negocio"),
        gte(movimientos.fecha, desde),
        lte(movimientos.fecha, hasta),
      ),
    )
    .groupBy(movimientos.tipo, categoriasMovimiento.nombre);

  const ingresos = filas
    .filter((f) => f.tipo === "ingreso")
    .map((f) => ({ categoria: f.categoria ?? "Sin categoria", total: Number(f.total) }))
    .sort((a, b) => b.total - a.total);

  const egresos = filas
    .filter((f) => f.tipo === "egreso")
    .map((f) => ({ categoria: f.categoria ?? "Sin categoria", total: Number(f.total) }))
    .sort((a, b) => b.total - a.total);

  return {
    ingresos,
    egresos,
    totalIngresos: ingresos.reduce((a, r) => a + r.total, 0),
    totalEgresos: egresos.reduce((a, r) => a + r.total, 0),
  };
}

export async function flujoMensual(anio: number) {
  await requireRol("oficina");

  const desde = `${anio}-01-01`;
  const hasta = `${anio}-12-31`;

  const filas = await db
    .select({
      tipo: movimientos.tipo,
      mes: rawSql<string>`extract(month from ${movimientos.fecha})`,
      total: rawSql<string>`sum(${movimientos.valor})`,
    })
    .from(movimientos)
    .where(
      and(
        eq(movimientos.ambito, "negocio"),
        gte(movimientos.fecha, desde),
        lte(movimientos.fecha, hasta),
      ),
    )
    .groupBy(movimientos.tipo, rawSql`extract(month from ${movimientos.fecha})`);

  const porMes = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    ingresos: 0,
    egresos: 0,
  }));

  for (const f of filas) {
    const idx = Number(f.mes) - 1;
    if (idx < 0 || idx > 11) continue;
    if (f.tipo === "ingreso") porMes[idx].ingresos = Number(f.total);
    else porMes[idx].egresos = Number(f.total);
  }

  return porMes;
}

// IVA por mes para la pantalla de Reportes. El calculo vive en f29.ts (una sola
// regla para el F29 y para este resumen): solo lo del negocio; factura = valor
// neto + IVA aparte; boleta de venta = IVA incluido; boleta de compra no da credito.
export async function ivaMensual(anio: number) {
  const meses = await ivaPorMes(anio);
  return meses.map((m) => ({
    mes: m.mes,
    debitoFiscal: m.debitoFiscal,
    creditoFiscal: m.creditoFiscal,
    balance: m.debitoFiscal - m.creditoFiscal,
  }));
}
