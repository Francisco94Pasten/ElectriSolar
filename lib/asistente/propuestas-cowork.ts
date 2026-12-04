import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { verifySession } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { agenteConversaciones, asistentePendientes } from "@/lib/db/schema";
import { describirAccion, validarAccion } from "./acciones";
import { enviarTelegram, telegramConfigurado } from "./telegram";

// Cambios que Claude Cowork propone a una cotización. Cowork NUNCA los aplica: quedan
// como propuesta pendiente (la misma tabla que usa el asistente) y solo se ejecutan cuando
// el dueño aprueba, en Telegram (botones Sí / No) o en la pantalla de la cotización.
// El resumen que se le muestra sale de la base de datos, no de lo que diga Cowork.

const AGENTE = "cowork";

async function conversacionCowork() {
  const [existente] = await db
    .select()
    .from(agenteConversaciones)
    .where(eq(agenteConversaciones.agente, AGENTE))
    .orderBy(desc(agenteConversaciones.createdAt))
    .limit(1);
  if (existente) return existente;
  const [nueva] = await db.insert(agenteConversaciones).values({ agente: AGENTE, titulo: "Claude Cowork" }).returning();
  return nueva;
}

export async function proponerEdicionDesdeCowork(datos: unknown): Promise<{ propuestaId: string; resumen: string }> {
  const v = validarAccion("editar_cotizacion", datos);
  if ("error" in v) throw new Error(v.error);
  const resumen = await describirAccion(v.tipo, v.datos);
  const conv = await conversacionCowork();
  const [fila] = await db
    .insert(asistentePendientes)
    .values({ conversacionId: conv.id, tipo: v.tipo, datos: v.datos, resumen })
    .returning({ id: asistentePendientes.id });

  // Aviso al celular con los botones; si Telegram no está listo, queda en la pantalla de la cotización.
  if (telegramConfigurado()) {
    try {
      await enviarTelegram(process.env.TELEGRAM_CHAT_ID as string, `🛠️ Cowork propone este cambio:\n\n${resumen}\n\n¿Lo aplico?`, fila.id);
    } catch {
      // No impide la propuesta: sigue visible en la cotización.
    }
  }
  return { propuestaId: fila.id, resumen };
}

export async function estadoPropuesta(propuestaId: string): Promise<string> {
  const [p] = await db.select().from(asistentePendientes).where(eq(asistentePendientes.id, propuestaId)).limit(1);
  if (!p) return "No encontré esa propuesta.";
  if (p.estado === "pendiente") return "Pendiente: todavía no hay respuesta.";
  if (p.estado === "ejecutada") return "Aprobada y aplicada.";
  return "Rechazada o cancelada: no se aplicó nada.";
}

// Propuestas de Cowork esperando respuesta para una cotización (las ve solo el administrador).
export async function propuestasPendientesDe(cotizacionId: string) {
  const sesion = await verifySession();
  if (sesion.rol !== "administrador") return [];
  const filas = await db
    .select({ id: asistentePendientes.id, resumen: asistentePendientes.resumen, createdAt: asistentePendientes.createdAt })
    .from(asistentePendientes)
    .innerJoin(agenteConversaciones, eq(agenteConversaciones.id, asistentePendientes.conversacionId))
    .where(
      and(
        eq(agenteConversaciones.agente, AGENTE),
        eq(asistentePendientes.estado, "pendiente"),
        eq(asistentePendientes.tipo, "editar_cotizacion"),
        sql`${asistentePendientes.datos}->>'cotizacionId' = ${cotizacionId}`,
      ),
    )
    .orderBy(desc(asistentePendientes.createdAt));
  return filas;
}
