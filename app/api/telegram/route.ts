import { MARCA } from "@/lib/marca";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { asistenteCanales } from "@/lib/db/schema";
import { ejecutarComoSesion } from "@/lib/auth/dal";
import { procesarMensaje, resolverPendiente } from "@/lib/asistente/asistente";
import type { AdjuntoEntrante } from "@/lib/asistente/adjuntos";
import { descargarArchivoTelegram, secretoParaTelegram, enviarTelegram, quitarBotones, responderCallback, sesionDelDueno, telegramConfigurado } from "@/lib/asistente/telegram";

// Mensajes que llegan del bot de Telegram. Se autentica con el secreto del
// webhook (cabecera que Telegram manda) y solo atiende al chat autorizado.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Update = {
  update_id: number;
  message?: {
    text?: string;
    caption?: string;
    chat: { id: number };
    voice?: unknown;
    photo?: { file_id: string; file_size?: number }[];
    document?: { file_id: string; file_name?: string; mime_type?: string };
  };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number } } };
};

function iguales(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(request: Request) {
  if (!process.env.TELEGRAM_WEBHOOK_SECRET || !process.env.TELEGRAM_BOT_TOKEN) {
    return NextResponse.json({ ok: false, error: "Telegram no está configurado." }, { status: 503 });
  }
  const secreto = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!iguales(secreto, secretoParaTelegram())) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const update = (await request.json().catch(() => null)) as Update | null;
  const msg = update?.message;
  const callback = update?.callback_query;
  if (!update || (!msg && !callback)) return NextResponse.json({ ok: true });
  const chatId = String((msg?.chat ?? callback!.message?.chat)?.id ?? "");

  // Un chat desconocido solo recibe su número, para poder autorizarlo en Vercel.
  if (!process.env.TELEGRAM_CHAT_ID || chatId !== process.env.TELEGRAM_CHAT_ID) {
    if (msg?.text?.startsWith("/start")) {
      await enviarTelegram(chatId, `Hola. Tu número de chat es ${chatId}. Ponlo en Vercel como TELEGRAM_CHAT_ID para que el asistente te responda.`);
    }
    return NextResponse.json({ ok: true });
  }
  if (!telegramConfigurado()) return NextResponse.json({ ok: true });

  // Telegram reenvía un mensaje si tardamos en contestar: no se atiende dos veces.
  const [estado] = await db.select().from(asistenteCanales).where(eq(asistenteCanales.canal, "telegram")).limit(1);
  if (estado && update.update_id <= estado.ultimoUpdateId) return NextResponse.json({ ok: true });
  await db
    .insert(asistenteCanales)
    .values({ canal: "telegram", ultimoUpdateId: update.update_id })
    .onConflictDoUpdate({ target: asistenteCanales.canal, set: { ultimoUpdateId: update.update_id } });

  // Botones Sí / No de una propuesta.
  if (callback) {
    const [accion, pendienteId] = (callback.data ?? "").split(":");
    await responderCallback(callback.id);
    if (callback.message) await quitarBotones(chatId, callback.message.message_id);
    const sesionCb = await sesionDelDueno();
    if (!sesionCb || !pendienteId || (accion !== "si" && accion !== "no")) return NextResponse.json({ ok: true });
    let textoCb: string;
    try {
      textoCb = (await ejecutarComoSesion(sesionCb, () => resolverPendiente("telegram", pendienteId, accion === "si"))).texto;
    } catch (e) {
      textoCb = e instanceof Error ? e.message : "Algo falló. Intenta de nuevo.";
    }
    await enviarTelegram(chatId, textoCb);
    return NextResponse.json({ ok: true });
  }
  if (!msg) return NextResponse.json({ ok: true });

  const adjuntos: AdjuntoEntrante[] = [];
  try {
    if (msg.photo?.length) {
      // Telegram manda varios tamaños: el último es el más grande.
      const mayor = msg.photo[msg.photo.length - 1];
      adjuntos.push({ nombre: `foto-${update.update_id}.jpg`, mime: "image/jpeg", bytes: await descargarArchivoTelegram(mayor.file_id) });
    }
    if (msg.document) {
      adjuntos.push({
        nombre: msg.document.file_name || `archivo-${update.update_id}`,
        mime: msg.document.mime_type || "application/octet-stream",
        bytes: await descargarArchivoTelegram(msg.document.file_id),
      });
    }
  } catch (e) {
    await enviarTelegram(chatId, e instanceof Error ? e.message : "No pude descargar el archivo.");
    return NextResponse.json({ ok: true });
  }
  const textoMensaje = (msg.text ?? msg.caption ?? "").trim();
  if (!textoMensaje && adjuntos.length === 0) {
    await enviarTelegram(chatId, "Por ahora entiendo texto, fotos y archivos (PDF, Excel, CSV). Los mensajes de voz todavía no.");
    return NextResponse.json({ ok: true });
  }
  if (msg.text?.startsWith("/start")) {
    await enviarTelegram(chatId, `¡Hola! Soy ${MARCA.asistente}, tu asistente 😊 Escríbeme lo que necesites: cotizaciones, compras, gastos, tareas o recordatorios a una hora exacta.`);
    return NextResponse.json({ ok: true });
  }

  const sesion = await sesionDelDueno();
  if (!sesion) return NextResponse.json({ ok: true });

  let respuesta: string;
  let pendienteId: string | undefined;
  try {
    const r = await ejecutarComoSesion(sesion, () => procesarMensaje("telegram", textoMensaje, adjuntos));
    respuesta = r.texto;
    pendienteId = r.pendienteId;
  } catch (e) {
    respuesta = e instanceof Error ? e.message : "Algo falló. Intenta de nuevo.";
  }
  await enviarTelegram(chatId, respuesta, pendienteId);
  return NextResponse.json({ ok: true });
}
