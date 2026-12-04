import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { agenteConversaciones, agenteUsos, proveedores } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { hoyEnChile } from "@/lib/fechas";
import { crearCotizacion, reglasPorDefecto, type CotizacionInput } from "@/lib/services/cotizaciones";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { BorradorSchema, type Borrador } from "./borrador";
import { gastoDelMesUsd, type MensajeGuardado } from "./agente";

export async function listarConversaciones() {
  await requireRol("oficina");
  return db
    .select({
      id: agenteConversaciones.id,
      titulo: agenteConversaciones.titulo,
      updatedAt: agenteConversaciones.updatedAt,
      tieneBorrador: sql<boolean>`${agenteConversaciones.borrador} is not null`,
      cotizacionId: agenteConversaciones.cotizacionId,
    })
    .from(agenteConversaciones)
    .where(eq(agenteConversaciones.agente, "cotizaciones"))
    .orderBy(desc(agenteConversaciones.updatedAt))
    .limit(30);
}

export async function obtenerConversacion(id: string) {
  await requireRol("oficina");
  const [c] = await db.select().from(agenteConversaciones).where(eq(agenteConversaciones.id, id)).limit(1);
  if (!c) return null;
  const [uso] = await db
    .select({ total: sql<string>`coalesce(sum(${agenteUsos.costoUsd}), 0)` })
    .from(agenteUsos)
    .where(eq(agenteUsos.conversacionId, id));
  const parsed = c.borrador ? BorradorSchema.safeParse(c.borrador) : null;
  return {
    id: c.id,
    titulo: c.titulo,
    mensajes: c.mensajes as MensajeGuardado[],
    borrador: parsed?.success ? parsed.data : null,
    cotizacionId: c.cotizacionId,
    costoUsd: Number(uso?.total ?? 0),
  };
}

export async function resumenDeGasto() {
  await requireRol("oficina");
  const cfg = await obtenerConfiguracion();
  return {
    gastoMesUsd: await gastoDelMesUsd(),
    topeUsd: Number(cfg.agenteTopeMensualUsd),
    usdClp: cfg.usdClp,
    activo: process.env.AGENTE_SIMULADO === "1" || !!process.env.ANTHROPIC_API_KEY,
  };
}

// Convierte el borrador en una cotizacion REAL (estado borrador). Es la unica
// forma en que el asistente termina creando algo, y lo hace una persona con un
// boton: las reglas de precio las pone la app, no el asistente.
export async function crearCotizacionDesdeBorrador(conversacionId: string, clienteId: string | null) {
  const session = await requireRol("oficina");
  const conv = await obtenerConversacion(conversacionId);
  if (!conv?.borrador) throw new Error("Esta conversación todavía no tiene un borrador.");
  if (conv.cotizacionId) throw new Error("Con este borrador ya se creó una cotización.");
  const b: Borrador = conv.borrador;

  const reglas = await reglasPorDefecto();
  const provs = await db.select().from(proveedores);
  const idProveedor = (nombre?: string | null) =>
    nombre ? (provs.find((p) => p.nombre.toLowerCase() === nombre.toLowerCase())?.id ?? null) : null;

  const input: CotizacionInput = {
    fecha: hoyEnChile(),
    validezDias: reglas.validezDias,
    clienteId,
    // Se puede corregir después en la cotización.
    titulo: b.descripcion.trim().split("\n")[0].slice(0, 60) || "Cotización del asistente",
    descripcion: b.descripcion,
    documento: b.documento,
    margenPct: b.margenPct ?? reglas.margenPct,
    manoDeObraPct: b.manoDeObraPct ?? reglas.manoDeObraPct,
    manoDeObraManual: b.manoDeObraManual ?? null,
    anticipoPct: reglas.anticipoPct,
    ivaPct: reglas.ivaPct,
    melamina: b.melamina ?? null,
    espesorMelaminaMm: b.espesorMelaminaMm,
    plazo: b.plazo,
    items: b.items.map((i) => ({
      mueble: i.mueble ?? null,
      material: i.material,
      detalle: i.detalle ?? null,
      // Un proveedor que el asistente escribio distinto al registrado queda
      // sin asignar en vez de crear uno nuevo.
      proveedorId: idProveedor(i.proveedor),
      unidad: i.unidad,
      cantidad: i.cantidad,
      valorUnitario: i.valorUnitario,
      esFlete: i.esFlete,
      comprado: false,
      nota: i.fuentePrecio === "historial" ? `Precio de ${i.referencia}` : "FALTA PRECIO: complétalo antes de enviar",
    })),
  };

  const cot = await crearCotizacion(input);
  await db
    .update(agenteConversaciones)
    .set({ cotizacionId: cot.id, updatedAt: new Date() })
    .where(eq(agenteConversaciones.id, conversacionId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "cotizacion_desde_asistente",
    entidad: "cotizaciones",
    entidadId: cot.id,
    detalle: { conversacionId, numero: cot.numero },
  });
  return cot;
}


// Gasto de los agentes mes a mes (los ultimos 4 meses), para Datos y reglas.
export async function gastoPorMes() {
  await requireRol("oficina");
  const filas = await db
    .select({
      mes: sql<string>`to_char(${agenteUsos.createdAt} at time zone 'America/Santiago', 'YYYY-MM')`,
      agente: agenteUsos.agente,
      llamadas: sql<number>`count(*)::int`,
      costo: sql<string>`sum(${agenteUsos.costoUsd})`,
    })
    .from(agenteUsos)
    .groupBy(sql`1`, agenteUsos.agente)
    .orderBy(desc(sql`1`))
    .limit(12);
  return filas.map((f) => ({ mes: f.mes, agente: f.agente, llamadas: f.llamadas, costoUsd: Number(f.costo) }));
}
