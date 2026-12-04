import "server-only";
import { and, eq, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { asistenteRecordatorios } from "@/lib/db/schema";
import { guardarMensajeSaliente } from "./asistente";
import { enviarTelegram, telegramConfigurado } from "./telegram";

// Manda por Telegram los recordatorios cuya hora ya llegó. Cada uno se "reclama"
// antes de enviarlo (pendiente → enviado en una sola instrucción), así que si el
// programador lo llama dos veces a la vez no se manda doble.
export async function enviarRecordatoriosVencidos(): Promise<{ enviados: number }> {
  if (!telegramConfigurado()) return { enviados: 0 };
  const vencidos = await db
    .update(asistenteRecordatorios)
    .set({ estado: "enviado", enviadoEn: new Date() })
    .where(and(eq(asistenteRecordatorios.estado, "pendiente"), lte(asistenteRecordatorios.cuando, new Date())))
    .returning();
  for (const r of vencidos) {
    const texto = `⏰ Oye, te recuerdo: ${r.texto}\n\nCuando lo tengas, avísame si está listo o en proceso.`;
    await enviarTelegram(process.env.TELEGRAM_CHAT_ID!, texto);
    // Queda en la conversación para que el asistente sepa a qué te refieres si respondes «listo».
    await guardarMensajeSaliente("telegram", texto).catch(() => {});
  }
  return { enviados: vencidos.length };
}
