import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, max, or, sql as rawSql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  categoriasTransferencia,
  cuentasPersonales,
  cuotasTarjeta,
  movimientos,
  presupuestoPersonal,
  transferenciasPersonales,
} from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { esCategoriaPersonal } from "@/lib/personal/categorias";
import { fechasPagoCuotas, montosCuotas } from "@/lib/personal/tarjetas";
import { hoyEnChile } from "@/lib/fechas";
import { cobradoConIva } from "@/lib/contabilidad/iva";

// Las finanzas personales son solo del administrador: no las ve la oficina,
// y nunca se mezclan con la contabilidad del negocio (ambito = "personal").

function rangoDelMes(anio: number, mes: number) {
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  return { desde, hasta };
}

export async function listarCategoriasPersonales() {
  await requireRol("administrador");
  const filas = await db
    .select()
    .from(categoriasMovimiento)
    .where(eq(categoriasMovimiento.activo, true))
    .orderBy(asc(categoriasMovimiento.orden));
  return filas.filter((c) => esCategoriaPersonal(c.nombre));
}

export type FilaPresupuesto = {
  categoriaId: string;
  nombre: string;
  presupuesto: number;
  gastado: number;
};

export async function resumenPersonal(anio: number, mes: number) {
  await requireRol("administrador");
  const { desde, hasta } = rangoDelMes(anio, mes);

  const categorias = await listarCategoriasPersonales();
  const egresoIds = categorias.filter((c) => c.tipo === "egreso").map((c) => c.id);

  // Presupuesto vigente en el mes: por categoria, la fila mas nueva cuyo
  // "desde" no pase del mes consultado.
  const presupuestos = egresoIds.length
    ? await db
        .select()
        .from(presupuestoPersonal)
        .where(and(inArray(presupuestoPersonal.categoriaMovimientoId, egresoIds), lte(presupuestoPersonal.desde, desde)))
        .orderBy(desc(presupuestoPersonal.desde))
    : [];
  const vigente = new Map<string, number>();
  for (const p of presupuestos) {
    if (!vigente.has(p.categoriaMovimientoId)) vigente.set(p.categoriaMovimientoId, Number(p.monto));
  }

  const movs = await db
    .select({
      id: movimientos.id,
      tipo: movimientos.tipo,
      fecha: movimientos.fecha,
      concepto: movimientos.concepto,
      tipoPago: movimientos.tipoPago,
      valor: movimientos.valor,
      categoriaId: movimientos.categoriaMovimientoId,
      categoria: categoriasMovimiento.nombre,
      cuentaId: movimientos.cuentaPersonalId,
    })
    .from(movimientos)
    .leftJoin(categoriasMovimiento, eq(categoriasMovimiento.id, movimientos.categoriaMovimientoId))
    .where(and(eq(movimientos.ambito, "personal"), gte(movimientos.fecha, desde), lte(movimientos.fecha, hasta)))
    .orderBy(desc(movimientos.fecha), desc(movimientos.createdAt));

  const idsMovs = movs.map((m) => m.id);
  const cuotasDeMovs = idsMovs.length
    ? await db
        .select({ movimientoId: cuotasTarjeta.movimientoId, total: cuotasTarjeta.totalCuotas, monto: cuotasTarjeta.monto })
        .from(cuotasTarjeta)
        .where(and(inArray(cuotasTarjeta.movimientoId, idsMovs), eq(cuotasTarjeta.numero, 1)))
    : [];
  const cuotasPorMovimiento: Record<string, { total: number; monto: number }> = {};
  for (const c of cuotasDeMovs) cuotasPorMovimiento[c.movimientoId] = { total: c.total, monto: Number(c.monto) };

  const gastadoPorCategoria = new Map<string, number>();
  let ingresos = 0;
  for (const m of movs) {
    if (m.tipo === "ingreso") ingresos += Number(m.valor);
    else gastadoPorCategoria.set(m.categoriaId, (gastadoPorCategoria.get(m.categoriaId) ?? 0) + Number(m.valor));
  }

  const filas: FilaPresupuesto[] = categorias
    .filter((c) => c.tipo === "egreso")
    .map((c) => ({
      categoriaId: c.id,
      nombre: c.nombre.replace(/^personal:\s*/i, ""),
      presupuesto: vigente.get(c.id) ?? 0,
      gastado: gastadoPorCategoria.get(c.id) ?? 0,
    }));

  const totalPresupuesto = filas.reduce((a, f) => a + f.presupuesto, 0);
  const totalGastado = filas.reduce((a, f) => a + f.gastado, 0);
  const [transferencias, cuentas, categoriasTransf, saldos] = await Promise.all([
    listarTransferenciasDelMes(desde, hasta),
    listarCuentasPersonales(),
    listarCategoriasTransferencia(),
    saldosCuentas(),
  ]);
  return {
    filas,
    movimientos: movs,
    cuotasPorMovimiento,
    ingresos,
    totalPresupuesto,
    totalGastado,
    categorias,
    transferencias,
    cuentas,
    categoriasTransferencia: categoriasTransf,
    saldos,
  };
}

export async function listarCuentasPersonales() {
  await requireRol("administrador");
  return db
    .select()
    .from(cuentasPersonales)
    .where(eq(cuentasPersonales.activo, true))
    .orderBy(asc(cuentasPersonales.orden), asc(cuentasPersonales.nombre));
}

export async function listarCategoriasTransferencia() {
  await requireRol("administrador");
  return db
    .select()
    .from(categoriasTransferencia)
    .where(eq(categoriasTransferencia.activo, true))
    .orderBy(asc(categoriasTransferencia.orden), asc(categoriasTransferencia.nombre));
}

async function listarTransferenciasDelMes(desde: string, hasta: string) {
  const origen = alias(cuentasPersonales, "origen");
  const destino = alias(cuentasPersonales, "destino");
  return db
    .select({
      id: transferenciasPersonales.id,
      fecha: transferenciasPersonales.fecha,
      concepto: transferenciasPersonales.concepto,
      monto: transferenciasPersonales.monto,
      origen: origen.nombre,
      destino: destino.nombre,
      categoria: categoriasTransferencia.nombre,
    })
    .from(transferenciasPersonales)
    .innerJoin(origen, eq(origen.id, transferenciasPersonales.cuentaOrigenId))
    .innerJoin(destino, eq(destino.id, transferenciasPersonales.cuentaDestinoId))
    .leftJoin(categoriasTransferencia, eq(categoriasTransferencia.id, transferenciasPersonales.categoriaId))
    .where(and(gte(transferenciasPersonales.fecha, desde), lte(transferenciasPersonales.fecha, hasta)))
    .orderBy(desc(transferenciasPersonales.fecha), desc(transferenciasPersonales.createdAt));
}

// Guarda el presupuesto desde el mes indicado en adelante. Solo escribe las
// categorias cuyo monto cambio respecto del vigente, para no llenar la
// tabla de filas iguales.
export async function guardarPresupuesto(
  anio: number,
  mes: number,
  montos: { categoriaId: string; monto: number }[],
) {
  const session = await requireRol("administrador");
  const { desde } = rangoDelMes(anio, mes);
  const validas = await listarCategoriasPersonales();
  const permitidas = new Set(validas.filter((c) => c.tipo === "egreso").map((c) => c.id));

  const actual = new Map((await resumenPersonal(anio, mes)).filas.map((f) => [f.categoriaId, f.presupuesto]));
  let cambios = 0;
  for (const { categoriaId, monto } of montos) {
    if (!permitidas.has(categoriaId)) continue;
    if (!(monto >= 0)) throw new Error("Un presupuesto es negativo.");
    if ((actual.get(categoriaId) ?? 0) === monto) continue;
    await db
      .insert(presupuestoPersonal)
      .values({ categoriaMovimientoId: categoriaId, desde, monto: String(Math.round(monto)), createdBy: session.userId })
      .onConflictDoUpdate({
        target: [presupuestoPersonal.categoriaMovimientoId, presupuestoPersonal.desde],
        set: { monto: String(Math.round(monto)) },
      });
    cambios++;
  }
  await registrarAuditoria({
    profileId: session.userId,
    accion: "presupuesto_personal",
    entidad: "presupuesto_personal",
    detalle: { desde, cambios },
  });
  return cambios;
}

export async function crearMovimientoPersonal(input: {
  tipo: "ingreso" | "egreso";
  fecha: string;
  concepto: string;
  categoriaMovimientoId: string;
  valor: number;
  tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
  cuentaPersonalId?: string;
  cuotas?: number;
  valorCuota?: number;
}) {
  const session = await requireRol("administrador");
  if (!(input.valor > 0)) throw new Error("El valor debe ser mayor que cero.");
  const cuenta = input.cuentaPersonalId ? await exigirCuentaActiva(input.cuentaPersonalId) : undefined;
  const cuotasN = Math.round(input.cuotas ?? 1);
  if (!(cuotasN >= 1 && cuotasN <= 60)) throw new Error("Las cuotas deben ser entre 1 y 60.");
  const esCompraConTarjeta = input.tipo === "egreso" && cuenta?.tipo === "tarjeta";
  if (esCompraConTarjeta && (!cuenta.diaCorte || !cuenta.diaPago)) {
    throw new Error(`Define el día de corte y el de pago de ${cuenta.nombre} antes de anotar compras con ella.`);
  }
  if (!esCompraConTarjeta && cuotasN > 1) throw new Error("Las cuotas solo aplican a compras con tarjeta de crédito.");

  const [cat] = await db
    .select()
    .from(categoriasMovimiento)
    .where(eq(categoriasMovimiento.id, input.categoriaMovimientoId))
    .limit(1);
  if (!cat || !esCategoriaPersonal(cat.nombre) || cat.tipo !== input.tipo) {
    throw new Error("Esa categoría no corresponde a un gasto o ingreso personal.");
  }

  const fila = await db.transaction(async (tx) => {
    const [mov] = await tx
      .insert(movimientos)
      .values({
        tipo: input.tipo,
        ambito: "personal",
        fecha: input.fecha,
        concepto: input.concepto.trim(),
        categoriaMovimientoId: input.categoriaMovimientoId,
        tipoDocumento: "sin_documento",
        valor: String(Math.round(input.valor)),
        tipoPago: input.tipoPago,
        cuentaPersonalId: input.cuentaPersonalId || null,
        origen: "manual",
        createdBy: session.userId,
      })
      .returning();
    if (esCompraConTarjeta) {
      await tx.insert(cuotasTarjeta).values(armarCuotas(mov.id, cuenta, input.fecha, input.valor, cuotasN, input.valorCuota));
    }
    return mov;
  });

  await registrarAuditoria({
    profileId: session.userId,
    accion: input.tipo === "ingreso" ? "crear_ingreso_personal" : "crear_gasto_personal",
    entidad: "movimientos",
    entidadId: fila.id,
    detalle: { valor: input.valor },
  });
}

export async function eliminarMovimientoPersonal(id: string) {
  const session = await requireRol("administrador");
  // Solo borra lo personal: esta pantalla no puede tocar la contabilidad del negocio.
  await db.delete(movimientos).where(and(eq(movimientos.id, id), eq(movimientos.ambito, "personal")));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_movimiento_personal",
    entidad: "movimientos",
    entidadId: id,
  });
}

// Totales de varios meses para ver la tendencia del año.
export async function gastoPersonalPorMes(anio: number) {
  await requireRol("administrador");
  const filas = await db
    .select({
      tipo: movimientos.tipo,
      mes: rawSql<string>`extract(month from ${movimientos.fecha})`,
      total: rawSql<string>`sum(${movimientos.valor})`,
    })
    .from(movimientos)
    .where(
      and(
        eq(movimientos.ambito, "personal"),
        gte(movimientos.fecha, `${anio}-01-01`),
        lte(movimientos.fecha, `${anio}-12-31`),
      ),
    )
    .groupBy(movimientos.tipo, rawSql`extract(month from ${movimientos.fecha})`);
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, ingresos: 0, gastos: 0 }));
  for (const f of filas) {
    const m = meses[Number(f.mes) - 1];
    if (!m) continue;
    if (f.tipo === "ingreso") m.ingresos = Number(f.total);
    else m.gastos = Number(f.total);
  }
  return meses;
}

// --- Categorias y cuentas propias ---------------------------------------

export type TipoCategoriaNueva = "egreso" | "ingreso" | "transferencia";

export async function crearCategoriaPersonal(tipo: TipoCategoriaNueva, nombreCrudo: string) {
  const session = await requireRol("administrador");
  const nombre = nombreCrudo.trim().replace(/^personal:\s*/i, "");
  if (nombre.length < 2) throw new Error("Escribe el nombre de la categoría.");

  if (tipo === "transferencia") {
    const existentes = await listarCategoriasTransferencia();
    if (existentes.some((c) => c.nombre.toLowerCase() === nombre.toLowerCase())) {
      throw new Error("Ya existe una categoría de transferencia con ese nombre.");
    }
    const [{ orden }] = await db.select({ orden: max(categoriasTransferencia.orden) }).from(categoriasTransferencia);
    const [fila] = await db
      .insert(categoriasTransferencia)
      .values({ nombre, orden: (orden ?? 0) + 10 })
      .returning();
    await registrarAuditoria({
      profileId: session.userId,
      accion: "crear_categoria_personal",
      entidad: "categorias_transferencia",
      entidadId: fila.id,
      detalle: { nombre },
    });
    return;
  }

  const existentes = await listarCategoriasPersonales();
  const guardado = `Personal: ${nombre}`;
  if (existentes.some((c) => c.tipo === tipo && c.nombre.toLowerCase() === guardado.toLowerCase())) {
    throw new Error("Ya existe una categoría con ese nombre.");
  }
  const [{ orden }] = await db.select({ orden: max(categoriasMovimiento.orden) }).from(categoriasMovimiento);
  const [fila] = await db
    .insert(categoriasMovimiento)
    .values({ tipo, nombre: guardado, orden: (orden ?? 0) + 10 })
    .returning();
  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_categoria_personal",
    entidad: "categorias_movimiento",
    entidadId: fila.id,
    detalle: { nombre: guardado, tipo },
  });
}

// "Quitar" solo oculta: los movimientos viejos conservan su categoria.
export async function quitarCategoriaPersonal(tipo: TipoCategoriaNueva, id: string) {
  const session = await requireRol("administrador");
  if (tipo === "transferencia") {
    await db.update(categoriasTransferencia).set({ activo: false }).where(eq(categoriasTransferencia.id, id));
  } else {
    const personales = await listarCategoriasPersonales();
    if (!personales.some((c) => c.id === id)) throw new Error("Esa categoría no es personal.");
    await db.update(categoriasMovimiento).set({ activo: false }).where(eq(categoriasMovimiento.id, id));
  }
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_categoria_personal",
    entidad: tipo === "transferencia" ? "categorias_transferencia" : "categorias_movimiento",
    entidadId: id,
  });
}

export async function crearCuentaPersonal(nombreCrudo: string, tipo: TipoCuenta = "cuenta") {
  const session = await requireRol("administrador");
  const nombre = nombreCrudo.trim();
  if (nombre.length < 2) throw new Error("Escribe el nombre de la cuenta.");
  const existentes = await listarCuentasPersonales();
  if (existentes.some((c) => c.nombre.toLowerCase() === nombre.toLowerCase())) {
    throw new Error("Ya existe una cuenta con ese nombre.");
  }
  const [{ orden }] = await db.select({ orden: max(cuentasPersonales.orden) }).from(cuentasPersonales);
  const [fila] = await db
    .insert(cuentasPersonales)
    .values({ nombre, tipo, orden: (orden ?? 0) + 10 })
    .returning();
  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_cuenta_personal",
    entidad: "cuentas_personales",
    entidadId: fila.id,
    detalle: { nombre },
  });
}

export async function quitarCuentaPersonal(id: string) {
  const session = await requireRol("administrador");
  await db.update(cuentasPersonales).set({ activo: false }).where(eq(cuentasPersonales.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_cuenta_personal",
    entidad: "cuentas_personales",
    entidadId: id,
  });
}

// --- Transferencias entre mis cuentas -----------------------------------
// No son ingreso ni gasto: no suman en ningun total ni presupuesto.

export async function crearTransferenciaPersonal(input: {
  fecha: string;
  concepto?: string;
  cuentaOrigenId: string;
  cuentaDestinoId: string;
  categoriaId?: string;
  monto: number;
}) {
  const session = await requireRol("administrador");
  if (!(input.monto > 0)) throw new Error("El monto debe ser mayor que cero.");
  if (input.cuentaOrigenId === input.cuentaDestinoId) {
    throw new Error("La cuenta de origen y la de destino deben ser distintas.");
  }
  const cuentas = await listarCuentasPersonales();
  const validas = new Set(cuentas.map((c) => c.id));
  if (!validas.has(input.cuentaOrigenId) || !validas.has(input.cuentaDestinoId)) {
    throw new Error("Elige dos cuentas válidas.");
  }
  if (input.categoriaId) {
    const categorias = await listarCategoriasTransferencia();
    if (!categorias.some((c) => c.id === input.categoriaId)) {
      throw new Error("Esa categoría de transferencia no existe.");
    }
  }

  const [fila] = await db
    .insert(transferenciasPersonales)
    .values({
      fecha: input.fecha,
      concepto: input.concepto?.trim() || null,
      cuentaOrigenId: input.cuentaOrigenId,
      cuentaDestinoId: input.cuentaDestinoId,
      categoriaId: input.categoriaId || null,
      monto: String(Math.round(input.monto)),
      createdBy: session.userId,
    })
    .returning();

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_transferencia_personal",
    entidad: "transferencias_personales",
    entidadId: fila.id,
    detalle: { monto: input.monto },
  });
}

export async function eliminarTransferenciaPersonal(id: string) {
  const session = await requireRol("administrador");
  await db.delete(transferenciasPersonales).where(eq(transferenciasPersonales.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_transferencia_personal",
    entidad: "transferencias_personales",
    entidadId: id,
  });
}

// --- Saldos --------------------------------------------------------------

export type TipoCuenta = "cuenta" | "tarjeta" | "linea";

async function exigirCuentaActiva(id: string) {
  const cuentas = await listarCuentasPersonales();
  const cuenta = cuentas.find((c) => c.id === id);
  if (!cuenta) throw new Error("Esa cuenta no existe.");
  return cuenta;
}

export type CuentaTarjeta = { id: string; diaCorte: number | null; diaPago: number | null };

export function armarCuotas(
  movimientoId: string,
  cuenta: CuentaTarjeta,
  fecha: string,
  valor: number,
  cuotas: number,
  valorCuota?: number,
) {
  const montos = montosCuotas(valor, cuotas, valorCuota);
  const fechas = fechasPagoCuotas(fecha, cuenta.diaCorte!, cuenta.diaPago!, cuotas);
  return montos.map((monto, i) => ({
    movimientoId,
    cuentaId: cuenta.id,
    numero: i + 1,
    totalCuotas: cuotas,
    monto: String(monto),
    fechaPago: fechas[i],
  }));
}

export type PagoProximo = { fecha: string; monto: number };

export type SaldoCuenta = {
  cuentaId: string;
  nombre: string;
  tipo: TipoCuenta;
  diaCorte: number | null;
  diaPago: number | null;
  cupo: number | null;
  saldoInicial: number;
  saldoInicialFecha: string | null;
  ingresos: number;
  egresos: number;
  transferenciasEntrada: number;
  transferenciasSalida: number;
  saldo: number;
  // Solo tarjeta y linea: lo que se debe y lo que queda del cupo.
  deuda: number;
  disponible: number | null;
  proximosPagos: PagoProximo[];
};

// Saldo de cada cuenta = saldo inicial + ingresos - egresos + transferencias
// recibidas - transferencias enviadas, contando solo desde la fecha del saldo
// inicial. Los movimientos sin cuenta asignada no entran a ningun saldo.
// En una tarjeta, un egreso pesa lo que suman sus cuotas (con interes), no el
// precio de la compra; el saldo es negativo = deuda.
export async function saldosCuentas() {
  await requireRol("administrador");
  const cuentas = await listarCuentasPersonales();
  const hoy = hoyEnChile();

  const movs = await db
    .select({
      id: movimientos.id,
      cuentaId: movimientos.cuentaPersonalId,
      tipo: movimientos.tipo,
      fecha: movimientos.fecha,
      valor: movimientos.valor,
      documento: movimientos.tipoDocumento,
    })
    .from(movimientos)
    // Lo personal y lo del negocio que pasó por una de mis cuentas (ej. MercadoPago).
    .where(or(eq(movimientos.ambito, "personal"), isNotNull(movimientos.cuentaPersonalId)));
  const transf = await db
    .select({
      origen: transferenciasPersonales.cuentaOrigenId,
      destino: transferenciasPersonales.cuentaDestinoId,
      fecha: transferenciasPersonales.fecha,
      monto: transferenciasPersonales.monto,
    })
    .from(transferenciasPersonales);
  const cuotas = await db
    .select({
      movimientoId: cuotasTarjeta.movimientoId,
      cuentaId: cuotasTarjeta.cuentaId,
      monto: cuotasTarjeta.monto,
      fechaPago: cuotasTarjeta.fechaPago,
    })
    .from(cuotasTarjeta);

  const fechaDeMov = new Map(movs.map((m) => [m.id, m.fecha]));
  const sumaCuotasDeMov = new Map<string, number>();
  for (const q of cuotas) sumaCuotasDeMov.set(q.movimientoId, (sumaCuotasDeMov.get(q.movimientoId) ?? 0) + Number(q.monto));

  const filas: SaldoCuenta[] = cuentas.map((c) => {
    const tipo = c.tipo as TipoCuenta;
    const desde = c.saldoInicialFecha;
    const cuenta = (fecha: string) => !desde || fecha >= desde;
    let ingresos = 0;
    let egresos = 0;
    let entrada = 0;
    let salida = 0;
    for (const m of movs) {
      if (m.cuentaId !== c.id || !cuenta(m.fecha)) continue;
      // Una factura se anota por su neto, pero la plata que se movió en la cuenta es el total con IVA.
      const enCuenta = cobradoConIva(m.documento, Number(m.valor), 19);
      if (m.tipo === "ingreso") ingresos += enCuenta;
      else egresos += tipo === "tarjeta" ? (sumaCuotasDeMov.get(m.id) ?? enCuenta) : enCuenta;
    }
    for (const t of transf) {
      if (!cuenta(t.fecha)) continue;
      if (t.destino === c.id) entrada += Number(t.monto);
      if (t.origen === c.id) salida += Number(t.monto);
    }
    const saldoInicial = Number(c.saldoInicial);
    const saldo = saldoInicial + ingresos - egresos + entrada - salida;

    const porFecha = new Map<string, number>();
    if (tipo === "tarjeta") {
      for (const q of cuotas) {
        if (q.cuentaId !== c.id || q.fechaPago < hoy) continue;
        const fm = fechaDeMov.get(q.movimientoId);
        if (fm && !cuenta(fm)) continue;
        porFecha.set(q.fechaPago, (porFecha.get(q.fechaPago) ?? 0) + Number(q.monto));
      }
    }
    const proximosPagos = [...porFecha.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 3)
      .map(([fecha, monto]) => ({ fecha, monto }));

    const cupo = c.cupo === null ? null : Number(c.cupo);
    const deuda = tipo === "cuenta" ? 0 : Math.max(0, -saldo);
    return {
      cuentaId: c.id,
      nombre: c.nombre,
      tipo,
      diaCorte: c.diaCorte,
      diaPago: c.diaPago,
      cupo,
      saldoInicial,
      saldoInicialFecha: desde,
      ingresos,
      egresos,
      transferenciasEntrada: entrada,
      transferenciasSalida: salida,
      saldo,
      deuda,
      disponible: tipo !== "cuenta" && cupo !== null ? cupo - deuda : null,
      proximosPagos,
    };
  });

  const sinCuenta = movs.filter((m) => !m.cuentaId).length;
  return { filas, total: filas.reduce((a, f) => a + f.saldo, 0), sinCuenta };
}

// En tarjeta y linea el monto que se escribe es la deuda (positiva) y se
// guarda como saldo negativo.
export async function guardarSaldoInicial(cuentaId: string, monto: number, fecha: string) {
  const session = await requireRol("administrador");
  if (!Number.isFinite(monto)) throw new Error("El saldo no es un monto válido.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error("Falta la fecha del saldo inicial.");
  const cuenta = await exigirCuentaActiva(cuentaId);
  const guardado = cuenta.tipo === "cuenta" ? monto : -Math.abs(monto);
  await db
    .update(cuentasPersonales)
    .set({ saldoInicial: String(Math.round(guardado)), saldoInicialFecha: fecha })
    .where(eq(cuentasPersonales.id, cuentaId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "saldo_inicial_personal",
    entidad: "cuentas_personales",
    entidadId: cuentaId,
    detalle: { monto, fecha },
  });
}

export async function actualizarCuentaPersonal(
  cuentaId: string,
  datos: { tipo: TipoCuenta; diaCorte: number | null; diaPago: number | null; cupo: number | null },
) {
  const session = await requireRol("administrador");
  await exigirCuentaActiva(cuentaId);
  if (!["cuenta", "tarjeta", "linea"].includes(datos.tipo)) throw new Error("Tipo de cuenta inválido.");
  for (const dia of [datos.diaCorte, datos.diaPago]) {
    if (dia !== null && !(Number.isInteger(dia) && dia >= 1 && dia <= 31)) throw new Error("Los días deben ir entre 1 y 31.");
  }
  if (datos.cupo !== null && !(datos.cupo >= 0)) throw new Error("El cupo no puede ser negativo.");
  await db
    .update(cuentasPersonales)
    .set({
      tipo: datos.tipo,
      diaCorte: datos.tipo === "tarjeta" ? datos.diaCorte : null,
      diaPago: datos.tipo === "tarjeta" ? datos.diaPago : null,
      cupo: datos.tipo === "cuenta" || datos.cupo === null ? null : String(Math.round(datos.cupo)),
    })
    .where(eq(cuentasPersonales.id, cuentaId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_cuenta_personal",
    entidad: "cuentas_personales",
    entidadId: cuentaId,
    detalle: datos,
  });
}

// Para los movimientos que nacieron sin cuenta (anotados antes, o generados
// por gastos fijos y lista de compras). Un egreso asignado a una tarjeta
// queda en una sola cuota.
export async function asignarCuentaMovimiento(movimientoId: string, cuentaId: string) {
  const session = await requireRol("administrador");
  const cuenta = await exigirCuentaActiva(cuentaId);
  const [mov] = await db
    .select()
    .from(movimientos)
    .where(and(eq(movimientos.id, movimientoId), eq(movimientos.ambito, "personal")))
    .limit(1);
  if (!mov) throw new Error("No se encontró el movimiento.");
  if (mov.tipo === "egreso" && cuenta.tipo === "tarjeta" && (!cuenta.diaCorte || !cuenta.diaPago)) {
    throw new Error(`Define el día de corte y el de pago de ${cuenta.nombre} primero.`);
  }
  await db.transaction(async (tx) => {
    await tx.update(movimientos).set({ cuentaPersonalId: cuentaId }).where(eq(movimientos.id, movimientoId));
    await tx.delete(cuotasTarjeta).where(eq(cuotasTarjeta.movimientoId, movimientoId));
    if (mov.tipo === "egreso" && cuenta.tipo === "tarjeta") {
      await tx.insert(cuotasTarjeta).values(armarCuotas(movimientoId, cuenta, mov.fecha, Number(mov.valor), 1));
    }
  });
  await registrarAuditoria({
    profileId: session.userId,
    accion: "asignar_cuenta_movimiento_personal",
    entidad: "movimientos",
    entidadId: movimientoId,
    detalle: { cuentaId },
  });
}
