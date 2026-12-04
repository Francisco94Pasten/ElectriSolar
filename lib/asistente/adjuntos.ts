import "server-only";
import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { asistenteAdjuntos } from "@/lib/db/schema";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "agente-archivos";

export type AdjuntoEntrante = { nombre: string; mime: string; bytes: Buffer };

const MIME_POR_EXTENSION: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

export async function guardarAdjunto(conversacionId: string, original: AdjuntoEntrante) {
  // Telegram a veces manda los archivos como «octet-stream»: se deduce por la extensión.
  const ext = original.nombre.toLowerCase().split(".").pop() ?? "";
  const a = original.mime === "application/octet-stream" && MIME_POR_EXTENSION[ext] ? { ...original, mime: MIME_POR_EXTENSION[ext] } : original;
  const ruta = `asistente/${conversacionId}/${Date.now()}-${a.nombre.replace(/[^\w.-]+/g, "_")}`;
  const { error } = await createAdminClient().storage.from(BUCKET).upload(ruta, a.bytes, { contentType: a.mime });
  if (error) throw new Error(`No pude guardar el archivo (${error.message}). Intenta de nuevo.`);
  const [fila] = await db
    .insert(asistenteAdjuntos)
    .values({ conversacionId, nombre: a.nombre, mime: a.mime, ruta })
    .returning();
  return fila;
}

// El archivo guardado, listo para pasarlo a las funciones de la app que piden un File.
export async function adjuntoComoFile(adjuntoId: string) {
  const [a] = await db.select().from(asistenteAdjuntos).where(eq(asistenteAdjuntos.id, adjuntoId)).limit(1);
  if (!a) throw new Error("No encontré ese archivo adjunto (quizá es muy antiguo).");
  const { data, error } = await createAdminClient().storage.from(BUCKET).download(a.ruta);
  if (error || !data) throw new Error("No pude abrir el archivo adjunto.");
  return { fila: a, file: new File([await data.arrayBuffer()], a.nombre, { type: a.mime }) };
}

export async function guardarLectura(adjuntoId: string, lectura: unknown) {
  await db.update(asistenteAdjuntos).set({ lectura }).where(eq(asistenteAdjuntos.id, adjuntoId));
}

// Hojas del mesón leídas en esta conversación en las últimas horas.
export async function lecturasRecientes(conversacionId: string) {
  const desde = new Date(Date.now() - 12 * 3600_000);
  return db
    .select()
    .from(asistenteAdjuntos)
    .where(and(eq(asistenteAdjuntos.conversacionId, conversacionId), isNotNull(asistenteAdjuntos.lectura), gte(asistenteAdjuntos.createdAt, desde)))
    .orderBy(desc(asistenteAdjuntos.createdAt));
}
