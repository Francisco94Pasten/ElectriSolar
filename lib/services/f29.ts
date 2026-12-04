import "server-only";
import { and, asc, eq, gte, lte, sql as rawSql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { categoriasMovimiento, cotizaciones, f29Pagos, movimientos } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { desgloseIva, type TipoDocumentoMovimiento } from "@/lib/contabilidad/iva";
import { obtenerConfiguracion } from "@/lib/services/configuracion";

export type MesIva = {
  mes: number;
  ventasNetas: number;
  debitoFiscal: number;
  comprasNetas: number;
  creditoFiscal: number;
  // Credito de meses anteriores que se descuenta este mes.
  remanenteAnterior: number;
  ivaAPagar: number;
  // Credito que sobra y pasa al mes siguiente.
  remanenteSiguiente: number;
  ppm: number;
  totalAPagar: number;
  // Compras con boleta o sin documento: su IVA no se recupera.
  ivaNoRecuperable: number;
  comprasSinCredito: number;
  // Ventas sin factura ni boleta: no entran al F29.
  ventasSinDocumento: number;
};

// IVA y PPM de cada mes del año, solo con lo del negocio (lo personal no
// entra a la contabilidad). El credito que sobra pasa al mes siguiente; no
// se conoce el remanente que viene del año anterior, asi que enero parte en 0.
export async function ivaPorMes(anio: number): Promise<MesIva[]> {
  await requireRol("oficina");
  const cfg = await obtenerConfiguracion();
  const ivaPct = Number(cfg.ivaPct);
  const ppmPct = Number(cfg.ppmPct);

  const filas = await db
    .select({
      tipo: movimientos.tipo,
      documento: movimientos.tipoDocumento,
      mes: rawSql<string>`extract(month from ${movimientos.fecha})`,
      total: rawSql<string>`sum(${movimientos.valor})`,
    })
    .from(movimientos)
    .where(
      and(
        eq(movimientos.ambito, "negocio"),
        gte(movimientos.fecha, `${anio}-01-01`),
        lte(movimientos.fecha, `${anio}-12-31`),
      ),
    )
    .groupBy(movimientos.tipo, movimientos.tipoDocumento, rawSql`extract(month from ${movimientos.fecha})`);

  const meses: MesIva[] = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    ventasNetas: 0,
    debitoFiscal: 0,
    comprasNetas: 0,
    creditoFiscal: 0,
    remanenteAnterior: 0,
    ivaAPagar: 0,
    remanenteSiguiente: 0,
    ppm: 0,
    totalAPagar: 0,
    ivaNoRecuperable: 0,
    comprasSinCredito: 0,
    ventasSinDocumento: 0,
  }));

  for (const f of filas) {
    const m = meses[Number(f.mes) - 1];
    if (!m) continue;
    const d = desgloseIva(f.tipo, f.documento as TipoDocumentoMovimiento, Number(f.total), ivaPct);
    if (f.tipo === "ingreso") {
      if (d.entraAlF29) {
        m.ventasNetas += d.neto;
        m.debitoFiscal += d.iva;
      } else {
        m.ventasSinDocumento += d.neto;
      }
    } else if (d.entraAlF29) {
      m.comprasNetas += d.neto;
      m.creditoFiscal += d.iva;
    } else {
      m.comprasSinCredito += d.neto;
      m.ivaNoRecuperable += d.ivaNoRecuperable;
    }
  }

  let remanente = 0;
  for (const m of meses) {
    m.remanenteAnterior = remanente;
    const base = m.debitoFiscal - m.creditoFiscal - remanente;
    m.ivaAPagar = Math.max(0, Math.round(base));
    m.remanenteSiguiente = Math.max(0, Math.round(-base));
    remanente = m.remanenteSiguiente;
    m.ppm = Math.round(m.ventasNetas * (ppmPct / 100));
    m.totalAPagar = m.ivaAPagar + m.ppm;
  }
  return meses;
}

// Fecha en que vence el F29 de un mes: el dia configurado del mes siguiente.
// No corre el vencimiento si cae en fin de semana o feriado.
export function vencimientoF29(anio: number, mes: number, dia: number) {
  const siguiente = mes === 12 ? { a: anio + 1, m: 1 } : { a: anio, m: mes + 1 };
  const ultimo = new Date(Date.UTC(siguiente.a, siguiente.m, 0)).getUTCDate();
  const d = Math.min(dia, ultimo);
  return `${siguiente.a}-${String(siguiente.m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// El detalle del mes: cada documento que suma al F29, para cotejarlo con el SII.
export async function documentosDelMes(anio: number, mes: number) {
  await requireRol("oficina");
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);

  return db
    .select({
      id: movimientos.id,
      tipo: movimientos.tipo,
      fecha: movimientos.fecha,
      concepto: movimientos.concepto,
      clienteProveedor: movimientos.clienteProveedor,
      documento: movimientos.documento,
      tipoDocumento: movimientos.tipoDocumento,
      valor: movimientos.valor,
      categoria: categoriasMovimiento.nombre,
      numeroCotizacion: cotizaciones.numero,
      esTaller: movimientos.esTaller,
    })
    .from(movimientos)
    .leftJoin(categoriasMovimiento, eq(categoriasMovimiento.id, movimientos.categoriaMovimientoId))
    .leftJoin(cotizaciones, eq(cotizaciones.id, movimientos.cotizacionId))
    .where(
      and(eq(movimientos.ambito, "negocio"), gte(movimientos.fecha, desde), lte(movimientos.fecha, hasta)),
    )
    .orderBy(asc(movimientos.fecha), asc(movimientos.createdAt));
}

// ---- Pago del F29 -----------------------------------------------------------

export async function obtenerPagoF29(anio: number, mes: number) {
  await requireRol("oficina");
  const [fila] = await db
    .select()
    .from(f29Pagos)
    .where(and(eq(f29Pagos.anio, anio), eq(f29Pagos.mes, mes)))
    .limit(1);
  return fila ?? null;
}

export async function registrarPagoF29(
  anio: number,
  mes: number,
  input: { fechaPago: string; monto: number; nota?: string | null },
) {
  const session = await requireRol("oficina");
  if (!(input.monto >= 0)) throw new Error("El monto pagado no puede ser negativo.");
  const valores = {
    fechaPago: input.fechaPago,
    monto: String(Math.round(input.monto)),
    nota: input.nota?.trim() || null,
  };
  // Un solo pago por mes: si ya habia uno, se corrige en vez de duplicarlo.
  await db
    .insert(f29Pagos)
    .values({ anio, mes, ...valores, createdBy: session.userId })
    .onConflictDoUpdate({ target: [f29Pagos.anio, f29Pagos.mes], set: valores });
  await registrarAuditoria({
    profileId: session.userId,
    accion: "pago_f29",
    entidad: "f29_pagos",
    entidadId: `${anio}-${mes}`,
    detalle: { monto: input.monto, fechaPago: input.fechaPago },
  });
}

export async function quitarPagoF29(anio: number, mes: number) {
  const session = await requireRol("oficina");
  await db.delete(f29Pagos).where(and(eq(f29Pagos.anio, anio), eq(f29Pagos.mes, mes)));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_pago_f29",
    entidad: "f29_pagos",
    entidadId: `${anio}-${mes}`,
  });
}
