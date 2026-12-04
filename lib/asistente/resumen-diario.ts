import { MARCA } from "@/lib/marca";
import "server-only";
import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { asistenteTareas, clientes, cotizaciones } from "@/lib/db/schema";
import { hoyEnChile, hoyMasDiasEnChile } from "@/lib/fechas";
import { diasEntre } from "@/lib/cotizaciones/etapas";
import { enviarTelegram, telegramConfigurado } from "./telegram";

// Mensaje de la mañana por Telegram: lo que vence hoy o está atrasado y las
// cotizaciones enviadas que llevan días sin respuesta. Si no hay nada, no escribe.
export async function enviarResumenDiario(): Promise<string> {
  if (!telegramConfigurado()) return "Telegram no está configurado.";
  const hoy = hoyEnChile();

  const tareas = await db
    .select()
    .from(asistenteTareas)
    .where(
      and(
        inArray(asistenteTareas.estado, ["pendiente", "en_proceso"]),
        or(isNull(asistenteTareas.fechaLimite), lte(asistenteTareas.fechaLimite, hoyMasDiasEnChile(1))),
      ),
    )
    .orderBy(asc(asistenteTareas.fechaLimite));

  const hace7 = new Date(Date.now() - 7 * 86400000);
  const sinRespuesta = await db
    .select({ numero: cotizaciones.numero, titulo: cotizaciones.titulo, enviadaEn: cotizaciones.enviadaEn, cliente: clientes.nombre, ciudad: clientes.ciudad })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .where(and(eq(cotizaciones.estado, "enviada"), lte(cotizaciones.enviadaEn, hace7)))
    .orderBy(asc(cotizaciones.enviadaEn))
    .limit(6);

  const lineas: string[] = [];
  const conFecha = tareas.filter((t) => t.fechaLimite);
  if (conFecha.length) {
    lineas.push("📌 Tareas:");
    for (const t of conFecha) {
      const d = diasEntre(hoy, t.fechaLimite!);
      const cuando = d < 0 ? `atrasada ${-d} d` : d === 0 ? "hoy" : "mañana";
      lineas.push(`• ${t.texto} (${cuando}${t.estado === "en_proceso" ? ", en proceso" : ""})`);
    }
  }
  const sueltas = tareas.length - conFecha.length;
  if (sueltas > 0) lineas.push(`• ${sueltas} ${sueltas === 1 ? "tarea" : "tareas"} sin fecha`);
  if (sinRespuesta.length) {
    lineas.push("", "⏳ Cotizaciones enviadas sin respuesta (más de 7 días):");
    for (const c of sinRespuesta) {
      lineas.push(`• ${c.numero} ${c.titulo || ""} — ${c.cliente ?? "sin cliente"}${c.ciudad ? ` (${c.ciudad})` : ""}`);
    }
  }
  if (lineas.length === 0) return "Nada que avisar hoy.";

  await enviarTelegram(process.env.TELEGRAM_CHAT_ID!, [`¡Buen día! Soy ${MARCA.asistente} 👋 Esto es lo que tienes hoy:`, "", ...lineas, "", "Respóndeme si alguna ya está lista o en proceso."].join("\n"));
  return "Resumen enviado.";
}
