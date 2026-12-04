"use server";

import { revalidatePath } from "next/cache";
import { requireRol } from "@/lib/auth/dal";
import { procesarMensaje, resolverPendiente } from "@/lib/asistente/asistente";
import { registrarWebhook, telegramListoParaConectar } from "@/lib/asistente/telegram";

type Resp = { respuesta?: string; pendienteId?: string; error?: string };

export async function enviarMensajeAsistenteAction(texto: string): Promise<Resp> {
  await requireRol("administrador");
  try {
    const r = await procesarMensaje("web", texto);
    return { respuesta: r.texto, pendienteId: r.pendienteId };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No pude responder ahora." };
  }
}

// Mensaje con archivos o fotos (cada uno hasta ~4 MB; las fotos se achican antes de enviarlas).
export async function enviarConAdjuntosAction(formData: FormData): Promise<Resp> {
  await requireRol("administrador");
  const archivos = formData.getAll("archivos").filter((f): f is File => f instanceof File && f.size > 0);
  try {
    const adjuntos = await Promise.all(
      archivos.map(async (f) => ({ nombre: f.name, mime: f.type || "application/octet-stream", bytes: Buffer.from(await f.arrayBuffer()) })),
    );
    const r = await procesarMensaje("web", String(formData.get("texto") ?? ""), adjuntos);
    return { respuesta: r.texto, pendienteId: r.pendienteId };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No pude responder ahora." };
  }
}

// Botones Sí / No bajo una propuesta.
export async function responderPropuestaAction(pendienteId: string, acepta: boolean): Promise<Resp> {
  await requireRol("administrador");
  try {
    const r = await resolverPendiente("web", pendienteId, acepta);
    // Una acción puede haber cambiado datos que se ven en otras pantallas.
    revalidatePath("/cotizaciones");
    return { respuesta: r.texto };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No pude hacerlo ahora." };
  }
}

// Le dice a Telegram a dónde mandar los mensajes del bot. Se aprieta una vez,
// después de poner las claves en Vercel (y de nuevo si cambian los tipos de aviso).
export async function conectarTelegramAction(): Promise<{ ok?: boolean; error?: string }> {
  await requireRol("administrador");
  if (!telegramListoParaConectar()) {
    return { error: "Faltan claves en Vercel: TELEGRAM_BOT_TOKEN y TELEGRAM_WEBHOOK_SECRET." };
  }
  const base = process.env.NEXT_PUBLIC_APP_URL || "";
  const r = await registrarWebhook(base);
  revalidatePath("/asistente");
  return r.ok ? { ok: true } : { error: `Telegram respondió: ${r.description ?? "error"}` };
}
