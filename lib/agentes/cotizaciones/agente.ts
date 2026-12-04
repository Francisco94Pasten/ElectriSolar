import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, gte, sql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { agenteConversaciones, agenteUsos } from "@/lib/db/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { costoUsd, type ModeloAgente } from "../costos";
import { HERRAMIENTAS, ejecutarHerramienta } from "./herramientas";
import { PROMPT_COTIZACIONES } from "./prompt";
import { clienteSimulado } from "./simulador";

// Sonnet 5.5: el equilibrio entre calidad y costo para este trabajo (ver el
// costo estimado por cotizacion en la pantalla del asistente). Subir de modelo
// es cambiar esta linea.
const MODELO: ModeloAgente = "claude-sonnet-5-5";
const BUCKET = "agente-archivos";
const MAX_PASOS = 12;
const MAX_ARCHIVOS = 6;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_TEXTO_CHARS = 60_000;

const TIPOS_IMAGEN = ["image/png", "image/jpeg", "image/webp"];

// Un mensaje tal como se guarda: igual que los de la API, salvo que los
// archivos adjuntos van como referencia ("archivo_ref") a un bucket privado.
export type MensajeGuardado = { role: "user" | "assistant"; content: string | Record<string, unknown>[] };

export class AgenteError extends Error {}

function cliente() {
  // Solo para pruebas automaticas (scripts/smoke-*): sin clave y sin gasto.
  if (process.env.AGENTE_SIMULADO === "1") return clienteSimulado();
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new AgenteError(
      "El asistente todavía no está activado: falta la clave de la API de Claude (ANTHROPIC_API_KEY) en la configuración de Vercel.",
    );
  }
  return new Anthropic();
}

export async function gastoDelMesUsd(agente?: string) {
  const ahora = new Date();
  const inicio = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1));
  const [fila] = await db
    .select({ total: sql<string>`coalesce(sum(${agenteUsos.costoUsd}), 0)` })
    .from(agenteUsos)
    .where(agente ? and(gte(agenteUsos.createdAt, inicio), eq(agenteUsos.agente, agente)) : gte(agenteUsos.createdAt, inicio));
  return Number(fila?.total ?? 0);
}

async function registrarUso(
  conversacionId: string,
  userId: string,
  uso: Anthropic.Usage,
): Promise<number> {
  const costo = costoUsd(MODELO, uso);
  await db.insert(agenteUsos).values({
    conversacionId,
    agente: "cotizaciones",
    modelo: MODELO,
    tokensEntrada: uso.input_tokens ?? 0,
    tokensEscrituraCache: uso.cache_creation_input_tokens ?? 0,
    tokensLecturaCache: uso.cache_read_input_tokens ?? 0,
    tokensSalida: uso.output_tokens ?? 0,
    costoUsd: costo.toFixed(6),
    createdBy: userId,
  });
  return costo;
}

// Vuelve a armar los mensajes para la API: los archivos adjuntos se leen del
// bucket. Es determinista (mismos bytes cada vez), asi el cache del prefijo
// y la revision de historial de la API siguen valiendo entre turnos.
async function expandir(mensajes: MensajeGuardado[]): Promise<Anthropic.MessageParam[]> {
  const storage = createAdminClient().storage.from(BUCKET);
  const salida: Anthropic.MessageParam[] = [];
  for (const m of mensajes) {
    if (typeof m.content === "string" || m.role === "assistant") {
      salida.push(m as Anthropic.MessageParam);
      continue;
    }
    const bloques: Anthropic.ContentBlockParam[] = [];
    for (const b of m.content) {
      if (b.type !== "archivo_ref") {
        bloques.push(b as unknown as Anthropic.ContentBlockParam);
        continue;
      }
      const ruta = String(b.ruta);
      const mime = String(b.mime);
      const nombre = String(b.nombre);
      const { data, error } = await storage.download(ruta);
      if (error || !data) {
        bloques.push({ type: "text", text: `[El archivo adjunto "${nombre}" ya no está disponible.]` });
        continue;
      }
      const buffer = Buffer.from(await data.arrayBuffer());
      if (TIPOS_IMAGEN.includes(mime)) {
        bloques.push({ type: "text", text: `[Imagen adjunta: ${nombre}]` });
        bloques.push({
          type: "image",
          source: { type: "base64", media_type: mime as "image/png" | "image/jpeg" | "image/webp", data: buffer.toString("base64") },
        });
      } else if (mime === "application/pdf") {
        bloques.push({ type: "text", text: `[PDF adjunto: ${nombre}]` });
        bloques.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buffer.toString("base64") } });
      } else {
        const texto = buffer.toString("utf8");
        const cuerpo = texto.slice(0, MAX_TEXTO_CHARS) + (texto.length > MAX_TEXTO_CHARS ? "\n[...archivo cortado por largo]" : "");
        bloques.push({ type: "text", text: `[Archivo adjunto: ${nombre}]\n${cuerpo}` });
      }
    }
    salida.push({ role: "user", content: bloques });
  }
  return salida;
}

async function subirArchivos(conversacionId: string, archivos: File[]) {
  if (archivos.length > MAX_ARCHIVOS) throw new AgenteError(`Puedes adjuntar hasta ${MAX_ARCHIVOS} archivos por mensaje.`);
  const storage = createAdminClient().storage.from(BUCKET);
  const refs: Record<string, unknown>[] = [];
  for (const [i, a] of archivos.entries()) {
    const mime = a.type || (a.name.toLowerCase().endsWith(".xml") ? "text/xml" : "text/plain");
    const permitido = TIPOS_IMAGEN.includes(mime) || mime === "application/pdf" || mime.startsWith("text/") || mime === "application/xml";
    if (!permitido) throw new AgenteError(`"${a.name}": solo se aceptan imágenes (JPG, PNG, WebP), PDF, XML y texto.`);
    if (a.size > MAX_BYTES) throw new AgenteError(`"${a.name}" pesa más de 8 MB.`);
    const ruta = `${conversacionId}/${Date.now()}-${i}-${a.name.replace(/[^\w.-]+/g, "_")}`;
    const { error } = await storage.upload(ruta, Buffer.from(await a.arrayBuffer()), { contentType: mime });
    if (error) throw new AgenteError("No se pudo guardar un archivo adjunto. Intenta de nuevo.");
    refs.push({ type: "archivo_ref", ruta, mime, nombre: a.name });
  }
  return refs;
}

export async function obtenerOCrearConversacion(id: string | null, userId: string, primerTexto: string) {
  if (id) {
    const [c] = await db.select().from(agenteConversaciones).where(eq(agenteConversaciones.id, id)).limit(1);
    if (!c) throw new AgenteError("La conversación ya no existe.");
    return c;
  }
  const [c] = await db
    .insert(agenteConversaciones)
    .values({ agente: "cotizaciones", titulo: primerTexto.trim().slice(0, 70) || "Conversación nueva", createdBy: userId })
    .returning();
  return c;
}

// Un turno completo: el usuario escribe, el asistente piensa, busca precios y
// responde (puede pedir varias herramientas seguidas). Guarda el avance en la
// base despues de cada paso para no perder lo hecho si algo se corta.
export async function ejecutarTurno(input: { conversacionId: string | null; texto: string; archivos: File[] }) {
  const session = await requireRol("oficina");
  const texto = input.texto.trim();
  if (!texto && input.archivos.length === 0) throw new AgenteError("Escribe un mensaje o adjunta un archivo.");

  const anthropic = cliente();

  const cfg = await obtenerConfiguracion();
  const gastado = await gastoDelMesUsd();
  if (gastado >= Number(cfg.agenteTopeMensualUsd)) {
    throw new AgenteError(
      `Se alcanzó el tope de gasto mensual de los agentes (US$${Number(cfg.agenteTopeMensualUsd).toFixed(2)}). Súbelo en Configuración > Datos y reglas si quieres seguir.`,
    );
  }

  const conv = await obtenerOCrearConversacion(input.conversacionId, session.userId, texto);
  const mensajes = [...(conv.mensajes as MensajeGuardado[])];

  const refs = await subirArchivos(conv.id, input.archivos);
  mensajes.push({
    role: "user",
    content: refs.length ? [...(texto ? [{ type: "text", text: texto }] : []), ...refs] : texto,
  });
  await guardar(conv.id, mensajes);

  let costoTurno = 0;
  for (let paso = 0; paso < MAX_PASOS; paso++) {
    let respuesta: Anthropic.Message;
    try {
      respuesta = await anthropic.messages.create({
        model: MODELO,
        max_tokens: 16000,
        system: PROMPT_COTIZACIONES,
        tools: HERRAMIENTAS,
        messages: await expandir(mensajes),
        // Cachea todo lo anterior: en cada paso solo se paga completo lo nuevo.
        cache_control: { type: "ephemeral" },
        // "medium" alcanza para armar un costeo; subirlo cuesta mas y demora mas.
        output_config: { effort: "medium" },
      });
    } catch (e) {
      throw traducirError(e);
    }
    costoTurno += await registrarUso(conv.id, session.userId, respuesta.usage);

    // El contenido se guarda tal cual (incluye los bloques de razonamiento,
    // que la API exige devolver sin cambios en el turno siguiente).
    mensajes.push({ role: "assistant", content: respuesta.content as unknown as Record<string, unknown>[] });

    if (respuesta.stop_reason === "refusal") {
      await guardar(conv.id, mensajes);
      throw new AgenteError("El asistente no pudo responder esa solicitud. Prueba contándole el trabajo con otras palabras.");
    }
    if (respuesta.stop_reason === "max_tokens") {
      await guardar(conv.id, mensajes);
      throw new AgenteError("La respuesta del asistente quedó cortada por largo. Pídele que continúe o divide el trabajo en partes.");
    }
    if (respuesta.stop_reason !== "tool_use") {
      await guardar(conv.id, mensajes);
      return { conversacionId: conv.id, costoTurnoUsd: costoTurno };
    }

    const usos = respuesta.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const resultados: Anthropic.ToolResultBlockParam[] = [];
    for (const uso of usos) {
      const r = await ejecutarHerramienta(uso.name, uso.input, { conversacionId: conv.id });
      resultados.push({ type: "tool_result", tool_use_id: uso.id, content: r.texto, ...(r.error ? { is_error: true } : {}) });
    }
    // Todos los resultados juntos en un solo mensaje.
    mensajes.push({ role: "user", content: resultados as unknown as Record<string, unknown>[] });
    await guardar(conv.id, mensajes);
  }

  throw new AgenteError("El asistente dio demasiadas vueltas sin terminar. Intenta de nuevo con una descripción más concreta.");
}

async function guardar(id: string, mensajes: MensajeGuardado[]) {
  await db
    .update(agenteConversaciones)
    .set({ mensajes, updatedAt: new Date() })
    .where(eq(agenteConversaciones.id, id));
}

function traducirError(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError) {
    return new AgenteError("La clave de la API de Claude no es válida. Revísala en la configuración de Vercel.");
  }
  if (e instanceof Anthropic.PermissionDeniedError) {
    return new AgenteError("La cuenta de la API no tiene permiso para usar este modelo.");
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new AgenteError("La API de Claude está pidiendo esperar un momento (límite de uso). Intenta de nuevo en un minuto.");
  }
  if (e instanceof Anthropic.BadRequestError) {
    if (/credit balance|billing/i.test(e.message)) {
      return new AgenteError("La cuenta de la API no tiene saldo. Carga saldo en la consola de Anthropic para seguir usando el asistente.");
    }
    return new AgenteError(`La API rechazó la solicitud: ${e.message}`);
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return new AgenteError("No se pudo conectar con la API de Claude. Intenta de nuevo.");
  }
  if (e instanceof Anthropic.APIError) {
    return new AgenteError(`La API de Claude falló (${e.status ?? "sin código"}). Intenta de nuevo en un momento.`);
  }
  return e instanceof Error ? e : new Error("Error desconocido del asistente.");
}
