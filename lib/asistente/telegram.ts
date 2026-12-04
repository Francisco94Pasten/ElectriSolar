import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";
import type { Session } from "@/lib/auth/dal";

// Telegram: el bot le escribe a un solo chat (TELEGRAM_CHAT_ID). Las claves se
// ponen en Vercel (TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_CHAT_ID).

// Para conectar el bot basta el token y el secreto; el chat autorizado se agrega después.
export const telegramListoParaConectar = () => !!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_WEBHOOK_SECRET;
export const telegramConfigurado = () => telegramListoParaConectar() && !!process.env.TELEGRAM_CHAT_ID;

async function api(metodo: string, cuerpo: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string };
}

// Telegram acepta hasta 4096 letras por mensaje. Con `pendienteId` el último
// trozo lleva los botones Sí / No (como los bots de los bancos).
export async function enviarTelegram(chatId: string | number, texto: string, pendienteId?: string) {
  const trozos: string[] = [];
  for (let i = 0; i < texto.length; i += 4000) trozos.push(texto.slice(i, i + 4000));
  if (trozos.length === 0) trozos.push("…");
  for (const [i, t] of trozos.entries()) {
    const ultimo = i === trozos.length - 1;
    await api("sendMessage", {
      chat_id: chatId,
      text: t,
      ...(ultimo && pendienteId
        ? { reply_markup: { inline_keyboard: [[{ text: "✅ Sí", callback_data: `si:${pendienteId}` }, { text: "❌ No", callback_data: `no:${pendienteId}` }]] } }
        : {}),
    });
  }
}

// Baja un archivo o foto que mandó el dueño (Telegram permite hasta 20 MB).
export async function descargarArchivoTelegram(fileId: string): Promise<Buffer> {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getFile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId }),
  });
  const info = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: { file_path?: string; file_size?: number } };
  if (!info.ok || !info.result?.file_path) throw new Error("Telegram no me dejó bajar ese archivo (pesa más de 20 MB o venció).");
  const archivo = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${info.result.file_path}`);
  if (!archivo.ok) throw new Error("No pude bajar el archivo de Telegram.");
  return Buffer.from(await archivo.arrayBuffer());
}

export async function responderCallback(callbackId: string) {
  await api("answerCallbackQuery", { callback_query_id: callbackId });
}

// Saca los botones de un mensaje ya respondido.
export async function quitarBotones(chatId: string | number, messageId: number) {
  await api("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
}

// Telegram solo acepta letras, números, _ y - en el secreto. Para no depender de
// cómo se escribió el de Vercel, a Telegram se le manda su huella (hash), que
// siempre es válida, y el webhook compara contra esa misma huella.
export const secretoParaTelegram = () =>
  createHash("sha256").update(process.env.TELEGRAM_WEBHOOK_SECRET ?? "").digest("hex");

export async function registrarWebhook(urlBase: string) {
  return api("setWebhook", {
    url: `${urlBase}/api/telegram`,
    secret_token: secretoParaTelegram(),
    allowed_updates: ["message", "callback_query"],
  });
}

// El dueño: el primer administrador activo. Las acciones del asistente por
// Telegram se ejecutan como él.
export async function sesionDelDueno(): Promise<Session | null> {
  const [p] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.rol, "administrador"), eq(profiles.activo, true)))
    .orderBy(asc(profiles.createdAt))
    .limit(1);
  return p ? { userId: p.id, email: p.email, nombre: p.nombre, rol: p.rol } : null;
}
