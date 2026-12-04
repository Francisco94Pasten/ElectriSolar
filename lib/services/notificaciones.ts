import "server-only";
import { and, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { verifySession, type Rol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  gastosFijos,
  movimientoCheques,
  movimientos,
  notificaciones,
  profiles,
  proveedores,
} from "@/lib/db/schema";

export type TipoNotificacion =
  | "pago"
  | "f29"
  | "cotizacion_por_vencer"
  | "compra_pendiente";

// Quien recibe cada aviso. Hoy el unico usuario es el administrador;
// la tabla queda igual por si mas adelante entra alguien a ayudar con la
// oficina. Quien dispara la accion nunca recibe su propio aviso (se
// filtra por emitidaPor mas abajo).
const DESTINATARIOS: Record<TipoNotificacion, Rol[]> = {
  pago: ["administrador", "oficina"],
  f29: ["administrador"],
  cotizacion_por_vencer: ["administrador", "oficina"],
  compra_pendiente: ["administrador", "oficina"],
};

export type EmitirNotificacionInput = {
  tipo: TipoNotificacion;
  titulo: string;
  detalle?: string | null;
  url?: string | null;
  emitidaPor?: string | null;
  // Queda pendiente hasta que alguien la marque, en vez de darse por
  // leida al abrir la campanita (avisos de pago).
  requiereConfirmacion?: boolean;
  // Evita repetir el mismo aviso cada vez que corre el cron.
  clave?: string | null;
};

// Punto unico de escritura de notificaciones — mismo criterio que
// registrarAuditoria para audit_log. Nunca lanza: un aviso que falla no
// debe voltear la operacion real (aprobar una OT, guardar un
// diagnostico); se registra en consola del servidor y se sigue.
export async function emitirNotificacion(input: EmitirNotificacionInput) {
  try {
    const roles = DESTINATARIOS[input.tipo];
    const destinatarios = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(inArray(profiles.rol, roles), eq(profiles.activo, true)));

    const filas = destinatarios
      .filter((d) => d.id !== input.emitidaPor)
      .map((d) => ({
        profileId: d.id,
        tipo: input.tipo,
        titulo: input.titulo,
        detalle: input.detalle ?? null,
        url: input.url ?? null,
        emitidaPor: input.emitidaPor ?? null,
        requiereConfirmacion: input.requiereConfirmacion ?? false,
        clave: input.clave ?? null,
      }));

    // Con clave: si ese aviso ya existe para alguien, no se repite (el
    // cron corre todos los dias sobre los mismos cheques y cuentas).
    if (input.clave) {
      const yaTienen = await db
        .select({ profileId: notificaciones.profileId })
        .from(notificaciones)
        .where(eq(notificaciones.clave, input.clave));
      const conAviso = new Set(yaTienen.map((y) => y.profileId));
      const pendientes = filas.filter((f) => !conAviso.has(f.profileId));
      if (pendientes.length) await db.insert(notificaciones).values(pendientes);
      return pendientes.length;
    }

    if (filas.length) await db.insert(notificaciones).values(filas);
    return filas.length;
  } catch (err) {
    console.error("No se pudo emitir la notificacion:", err);
    return 0;
  }
}

export async function listarMisNotificaciones(limite = 15) {
  const session = await verifySession();
  const filas = await db
    .select({
      id: notificaciones.id,
      tipo: notificaciones.tipo,
      requiereConfirmacion: notificaciones.requiereConfirmacion,
      titulo: notificaciones.titulo,
      detalle: notificaciones.detalle,
      url: notificaciones.url,
      leidaEn: notificaciones.leidaEn,
      createdAt: notificaciones.createdAt,
    })
    .from(notificaciones)
    .where(eq(notificaciones.profileId, session.userId))
    .orderBy(desc(notificaciones.createdAt))
    .limit(limite);

  const [conteo] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notificaciones)
    .where(and(eq(notificaciones.profileId, session.userId), isNull(notificaciones.leidaEn)));

  return { notificaciones: filas, noLeidas: conteo?.n ?? 0 };
}

export async function marcarNotificacionesLeidas(ids?: string[]) {
  const session = await verifySession();
  await db
    .update(notificaciones)
    .set({ leidaEn: new Date() })
    .where(
      and(
        eq(notificaciones.profileId, session.userId),
        isNull(notificaciones.leidaEn),
        // Sin ids = "ya las vi todas" al abrir la campanita, que no
        // alcanza para los avisos de pago: esos se marcan uno por uno.
        ids && ids.length
          ? inArray(notificaciones.id, ids)
          : eq(notificaciones.requiereConfirmacion, false),
      ),
    );
}

// Avisos de pago (2026-10-05). Los arma un cron diario a partir de lo que
// el sistema ya sabe:
//   - cheques girados que se cobran hoy o en los proximos dias (los de
//     facturas de compra y los de un egreso manual),
//   - gastos fijos del mes (arriendo, internet, telefono, dividendo...)
//     que todavia no tienen su egreso generado.
// Cada aviso queda pendiente hasta que alguien lo marca: no se borra solo
// al abrir la campanita, que es justo lo que se pidio.
const DIAS_DE_AVISO = 3;

export async function generarAvisosDePago(hoy: string) {
  const hasta = new Date(`${hoy}T00:00:00`);
  hasta.setDate(hasta.getDate() + DIAS_DE_AVISO);
  const limite = hasta.toISOString().slice(0, 10);
  let creados = 0;

  // 2) Cheques de egresos manuales.
  const chequesMovimiento = await db
    .select({
      id: movimientoCheques.id,
      fecha: movimientoCheques.fecha,
      monto: movimientoCheques.monto,
      numeroCheque: movimientoCheques.numeroCheque,
      movimientoId: movimientos.id,
      concepto: movimientos.concepto,
      tipo: movimientos.tipo,
    })
    .from(movimientoCheques)
    .innerJoin(movimientos, eq(movimientoCheques.movimientoId, movimientos.id))
    .where(and(lte(movimientoCheques.fecha, limite), eq(movimientos.tipo, "egreso")));

  for (const c of chequesMovimiento) {
    creados += await emitirNotificacion({
      tipo: "pago",
      titulo: `Cheque ${c.fecha <= hoy ? "para hoy" : `para el ${c.fecha}`}: $${Math.round(Number(c.monto)).toLocaleString("es-CL")}`,
      detalle: [c.concepto, c.numeroCheque ? `cheque N° ${c.numeroCheque}` : null].filter(Boolean).join(" · "),
      url: `/flujos/egresos/${c.movimientoId}`,
      requiereConfirmacion: true,
      clave: `cheque-egreso:${c.id}`,
    });
  }

  // 3) Gastos fijos del mes que todavia no se pagaron (no tienen su
  //    egreso generado). Se avisa una vez por gasto y por mes.
  const mes = hoy.slice(0, 7);
  const fijos = await db
    .select({
      id: gastosFijos.id,
      nombre: gastosFijos.nombre,
      monto: gastosFijos.montoMensual,
      fechaInicio: gastosFijos.fechaInicio,
    })
    .from(gastosFijos)
    .where(and(eq(gastosFijos.estado, "activo"), lte(gastosFijos.fechaInicio, hoy)));

  for (const g of fijos) {
    const [generado] = await db
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(
        and(
          eq(movimientos.origen, "gasto_fijo"),
          eq(movimientos.origenId, g.id),
          gte(movimientos.fecha, `${mes}-01`),
        ),
      )
      .limit(1);
    if (generado) continue;

    creados += await emitirNotificacion({
      tipo: "pago",
      titulo: `Pago del mes pendiente: ${g.nombre}`,
      detalle: `$${Math.round(Number(g.monto)).toLocaleString("es-CL")} · todavia no se registra el egreso de ${mes}`,
      url: "/flujos/gastos-fijos",
      requiereConfirmacion: true,
      clave: `gasto-fijo:${g.id}:${mes}`,
    });
  }

  return { revisados: chequesMovimiento.length + fijos.length, creados };
}
