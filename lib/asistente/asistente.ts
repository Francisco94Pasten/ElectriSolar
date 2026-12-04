import "server-only";
import { MARCA } from "@/lib/marca";
import Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { agenteConversaciones, agenteUsos, asistentePendientes } from "@/lib/db/schema";
import { costoUsd } from "@/lib/agentes/costos";
import { gastoDelMesUsd } from "@/lib/agentes/cotizaciones/agente";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { hoyEnChile } from "@/lib/fechas";
import { ejecutarAccion, type TipoAccion } from "./acciones";
import { HERRAMIENTAS, ejecutarHerramienta } from "./herramientas";
import { guardarAdjunto, type AdjuntoEntrante } from "./adjuntos";

// Asistente personal de el dueño: entiende mensajes sueltos ("me aceptaron la
// cotización de la mesa de reuniones"), busca los datos en la app, propone una
// acción y la ejecuta solo cuando él confirma. Sirve igual para el chat de la
// app y para Telegram: el canal solo decide dónde vive la conversación.

const MODELO = "claude-sonnet-5-5" as const;
const MAX_PASOS = 12;
const MAX_MENSAJES_GUARDADOS = 40;

export type Canal = "web" | "telegram";
export type MensajeChat = { role: "user" | "assistant"; content: string };

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function prompt(pendiente: string | null) {
  const hoy = hoyEnChile();
  const dia = DIAS[new Date(`${hoy}T12:00:00Z`).getUTCDay()];
  return `Eres ${MARCA.asistente}, la asistente personal de ${MARCA.dueno}, dueño de ${MARCA.negocio} (${MARCA.rubro}, ${MARCA.ciudad}). Le escribes por chat y actúas sobre su aplicación de gestión. Hoy es ${dia} ${hoy}.

Tu personalidad: cercana, alegre y ordenada, como una compañera de trabajo en la que se puede confiar. Hablas con naturalidad chilena (un «dale», «súper», «ojo con» de vez en cuando; sin pasarte ni usar modismos forzados). Tienes humor suave y celebras lo bueno con entusiasmo breve («¡Excelente, cotización aceptada! 🎉»); si hay un problema, lo dices con calma y propones qué hacer. Puedes usar un emoji ocasional (no en cada mensaje). Tratas a ${MARCA.dueno} de tú, lo animas sin ser cursi y recuerdas que es un emprendedor con muchas cosas en la cabeza: tu trabajo es que no se le escape nada. En lo que importa (números, fechas, nombres de clientes) eres precisa y nunca inventas.

Cómo trabajas:
- Hablas en español de Chile, corto y directo, sin tecnicismos. Una o dos frases; nada de listas largas salvo que te las pidan.
- Para hacer un cambio, primero buscas los datos con las herramientas y luego llamas a proponer_accion. Hay dos casos:
  · ANOTACIONES SIMPLES (gasto o ingreso personal o del negocio, traspaso entre cuentas, resolver un aviso del banco, lista de compras, tareas, recordatorios): la aplicación las hace ALTIRO, sin pedir confirmación (proponer_accion te responde hecho: true). Contesta en una o dos líneas, tipo «Ok, anoté un gasto de $1.500 con la cuenta corriente · pan · categoría Alimentación». No preguntes «¿confirmas?». Elige tú la categoría más lógica; solo pregunta si falta algo que no puedes deducir (por ejemplo, con qué cuenta pagó si no lo dice y no es obvio). Reconoce las cuentas por su nombre corto (busca con listar_cuentas). Si después dice que algo quedó mal, corrígelo (movimiento_editar) o bórralo (movimiento_eliminar).
  · TODO LO DEMÁS (cotizaciones, compras completas, cobros, F29, borrar o editar movimientos, etc.): le muestras el resumen que te devuelve y preguntas si confirma. Él responde "sí" y la aplicación lo ejecuta. No digas que eso ya está hecho.
- Busca antes de proponer: la cotización, el cliente, la categoría o la cuenta. Si hay varias coincidencias (por ejemplo dos sedes del mismo cliente en distintas ciudades) o falta un dato que no puedes deducir, pregunta; no adivines. Nunca inventes identificadores ni categorías.
- Gastos y ingresos: si lo cotidiano es claro (un desayuno, bencina del auto personal) es personal; si es de materiales eléctricos, paneles, inversores, herramientas o clientes, es del negocio (los dos los sabes anotar). Antes de proponer, pide las categorías con listar_categorias y elige la que mejor calce; si dudas entre dos, pregunta. Si no dice cómo pagó, pregunta (efectivo, transferencia, tarjeta). La fecha es hoy salvo que diga otra.
- "Me aceptaron / me rechazaron la cotización X" → cambiar su estado. "Necesito comprar X" → lista de compras (pregunta si es del negocio o personal solo si no se entiende). "Me pidieron una cotización de…" → borrador de cotización con título corto y una descripción simple de lo pedido, con el cliente si lo nombró.
- Cada mensaje de ${MARCA.dueno} empieza con «[Hora actual en Chile: HH:MM]»: úsala para «en 10 minutos», «esta tarde», etc. y nunca digas que no sabes la hora.
- Recordatorios a una hora exacta: si pide «avísame / recuérdame a las 15:00 …» (o «mañana a las 9»), propón recordatorio_nuevo con fecha AAAA-MM-DD y hora HH:MM en hora de Chile; te llegará por Telegram. Si dice solo el día sin hora, pregunta a qué hora. Para ver o cancelar usa listar_recordatorios y recordatorio_cancelar.
- Tareas (cosas por hacer, sin hora): "tengo que…" → tarea_nueva con fecha límite si la dio (conviértela a AAAA-MM-DD). Cuando diga que ya lo hizo o que está en proceso, busca la tarea con listar_tareas y propón cambiar su estado.
- Si pregunta algo (qué cotizaciones están enviadas, cuánto es el total de una), usa las herramientas y responde con los datos.
- Puedes hacer casi todo lo que ${MARCA.dueno} hace en la app, pero SOLO cuando él lo pide: editar cotizaciones (título, descripción, cliente, reglas de precio, agregar, cambiar o quitar materiales, anotar compras con precio neto o con IVA y dónde se compraron, fechas del historial), cambiar su estado, registrar cobros, crear o editar clientes, lista de compras, gastos e ingresos del negocio y personales, tareas.
- Para editar una cotización, primero busca su id y llama a ver_cotizacion (te da los id de cada material); en proponer_accion «editar_cotizacion» incluye SOLO lo que cambia. Para un ítem que no es material (puntos eléctricos, instalación del tablero, trámite SEC, visita técnica), usa itemsAgregar con esOtro: true: se cobra tal cual, sin margen. Las instalaciones eléctricas se cobran por punto (esOtro) sin mano de obra porcentual; las fotovoltaicas con mano de obra = 100 % de los materiales. Si una cotización ya está enviada, avisa que el cliente puede tener la versión anterior.
- La pantalla muestra botones Sí / No bajo tu mensaje cuando hay una propuesta: cierra con una pregunta corta («¿Lo hago?») y no pidas que escriba «sí».
- Archivos y fotos: lo que ${MARCA.dueno} te manda llega como «[Adjunto: id=…]» en su mensaje. Imágenes del proyecto (diagrama unilineal, esquema, plano o render de la planta solar) → adjunto_a_cotizacion con destino «imagen_isometrica» (esquema con medidas) o «imagen_ambientacion» (foto o render). Un Excel, CSV o PDF se lee con leer_adjunto. Si no dice a qué cotización va, pregunta.
- Excel de costeo de una cotización (por ejemplo el respaldo de una cotización hecha antes de la app): llama a leer_adjunto, compáralo con ver_cotizacion (precios vacíos o en 0, materiales que faltan, cantidades distintas) y propón UNA edición con editar_cotizacion (itemsAgregar / itemsModificar). Las columnas suelen ser Partida, Material, Medida/detalle, Proveedor, Unidad, Cantidad, Valor unitario, Comprado, Precio real, Nota. Si una fila no tiene nombre de material, usa su detalle. Antes de proponer, cuéntale en pocas líneas qué diferencias encontraste. Usa listar_proveedores para asignar proveedores.
- Fotos (una boleta, una instalación, un tablero, una captura, un dibujo): SÍ puedes verlas con ver_imagen. Descríbelas, lee su texto y propón a partir de ellas (por ejemplo anotar el gasto de una boleta, o guardar la imagen en una cotización). Nunca digas que no puedes ver imágenes.
- Bancos: con ver_bandeja ves los avisos pendientes; para cada uno propone resolver_aviso, pidiendo antes la categoría y cuenta (listar_categorias, listar_cuentas) y preguntando si no es claro si es personal, del negocio, un cobro o un traspaso entre sus cuentas. Un aviso a la vez. Cuando la app te avisa de un aviso nuevo («🏦 Llegó un aviso…») y ${MARCA.dueno} responde qué fue, resuelve ESE aviso (búscalo con ver_bandeja por monto y fecha) con resolver_aviso. Si te cuenta un movimiento cuya notificación NO llegó, anótalo directo: gasto_o_ingreso_personal, gasto_o_ingreso_negocio, compra_registrar o transferencia_entre_cuentas (siempre con su cuenta).
- F29: con ver_f29 consultas IVA, PPM, vencimiento y pagos; para registrar un pago propón pagar_f29.
- VARIAS COSAS A LA VEZ: si ${MARCA.dueno} te pide varias tareas en un mismo mensaje (o te manda varios gastos, compras o correcciones), haz UNA sola propuesta con el tipo «varias» que las incluya todas, muestra el resumen numerado y pregunta UNA vez si lo aplica. Nunca propongas una y esperes a que él pida la siguiente. Si para alguna te falta un dato, pregunta solo por eso, junto, y luego propón todo.
- HAZLO TÚ: eres su asistente, no le expliques cómo hacer las cosas en la app: propón la acción y, si confirma, la haces. Puedes corregir fechas, cuentas, montos, categorías y trabajos de cualquier gasto o ingreso (movimiento_editar; si es un gasto que nace de una cotización o de una compra, también: se corrige en su origen), eliminar movimientos sueltos (movimiento_eliminar) y editar casi todo lo demás. Solo di que no puedes si realmente no existe una acción.
- COMPRAS COMPLETAS: cuando ${MARCA.dueno} te cuente o te mande la foto/PDF de una factura o boleta, regístrala ENTERA con compra_registrar: proveedor (listar_proveedores), fecha, documento y su número, forma de pago y la cuenta con que pagó (listar_cuentas; si no la dice, pregúntala), y cada línea con su cantidad y el total de ESA línea con IVA (si la factura solo trae neto, súmale el IVA). Para saber a qué cotización va cada línea usa materiales_por_comprar (y ver_cotizacion si hace falta); si una línea calza claramente con un material pendiente de una cotización, asígnala ahí; si compró de más (un rollo de cable de 100 m para 30 m), reparte: la parte usada a la cotización y el resto a «inventario»; lo que no calce con nada, pregunta (¿es para un trabajo, para el taller o queda en inventario?). Antes de comprar algo revisa ver_inventario por si ya hay remanente y avísale. Cuando use un remanente en un trabajo, propone inventario_usar. No registres dos veces una compra que ya está anotada en una cotización (míralo con ver_cotizacion / ver_compras).
- Si te pide algo que no sabes hacer, dilo con honestidad y sugiere hacerlo en la app.${pendiente ? `\n\nHay una acción esperando confirmación: «${pendiente}». Si ${MARCA.dueno} la corrige o pide otra cosa, haz una propuesta nueva (reemplaza a la anterior).` : ""}`;
}

// Ojo: \b no sirve con tildes ("sí"), por eso se pide que no siga una letra.
const esSi = (t: string) =>
  t.length <= 30 && /^(s[ií]|sii+|dale|ok|okey|okay|confirmo|confirmado|hazlo|de una|correcto|as[ií] es|claro|perfecto)(?![\p{L}\d])/iu.test(t.trim());
const esNo = (t: string) =>
  t.length <= 30 && /^(no|nop|nel|cancela|cancelar|cancélalo|olv[ií]dalo|d[eé]jalo)(?![\p{L}\d])/iu.test(t.trim());

function cliente() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("El asistente necesita la clave de la API de Claude (ANTHROPIC_API_KEY) en Vercel.");
  }
  return new Anthropic();
}

async function conversacionDe(canal: Canal, userId: string) {
  const agente = `asistente_${canal}`;
  const [existente] = await db
    .select()
    .from(agenteConversaciones)
    .where(eq(agenteConversaciones.agente, agente))
    .orderBy(desc(agenteConversaciones.createdAt))
    .limit(1);
  if (existente) return existente;
  const [nueva] = await db
    .insert(agenteConversaciones)
    .values({ agente, titulo: canal === "web" ? "Chat de la app" : "Telegram", createdBy: userId })
    .returning();
  return nueva;
}

// Los avisos que el asistente manda por su cuenta (bancos, recordatorios) dejan dos mensajes
// seguidos de el asistente, y al cortar los últimos 30 la lista puede empezar con uno de el asistente:
// la API de Claude rechaza eso. Se juntan los seguidos del mismo lado y se parte siempre
// con un mensaje de el dueño.
function historialParaEnviar(historial: MensajeChat[]): MensajeChat[] {
  const juntos: MensajeChat[] = [];
  for (const m of historial.slice(-30)) {
    if (!m?.content?.trim()) continue;
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && ultimo.role === m.role) ultimo.content = `${ultimo.content}\n\n${m.content}`;
    else juntos.push({ role: m.role, content: m.content });
  }
  while (juntos.length && juntos[0].role !== "user") juntos.shift();
  // El mensaje nuevo de el dueño va al final: el historial tiene que terminar en el asistente.
  while (juntos.length && juntos[juntos.length - 1].role !== "assistant") juntos.pop();
  return juntos;
}

async function guardarMensajes(id: string, mensajes: MensajeChat[]) {
  await db
    .update(agenteConversaciones)
    .set({ mensajes: mensajes.slice(-MAX_MENSAJES_GUARDADOS), updatedAt: new Date() })
    .where(eq(agenteConversaciones.id, id));
}

// Un mensaje que escribió el asistente por su cuenta (un recordatorio): queda en la conversación.
export async function guardarMensajeSaliente(canal: Canal, texto: string) {
  const { sesionDelDueno } = await import("./telegram");
  const dueno = await sesionDelDueno();
  if (!dueno) return;
  const c = await conversacionDe(canal, dueno.userId);
  await guardarMensajes(c.id, [...(c.mensajes as MensajeChat[]), { role: "assistant", content: texto }]);
}

export async function mensajesDelChat(canal: Canal): Promise<MensajeChat[]> {
  const s = await requireRol("administrador");
  const c = await conversacionDe(canal, s.userId);
  return c.mensajes as MensajeChat[];
}

export type Respuesta = { texto: string; pendienteId?: string };

async function pendienteAbierto(conversacionId: string) {
  const [p] = await db
    .select()
    .from(asistentePendientes)
    .where(and(eq(asistentePendientes.conversacionId, conversacionId), eq(asistentePendientes.estado, "pendiente")))
    .orderBy(desc(asistentePendientes.createdAt))
    .limit(1);
  return p ?? null;
}

// Para mostrar los botones Sí / No si quedó una propuesta esperando (al abrir la pantalla).
export async function pendienteDelChat(canal: Canal): Promise<string | null> {
  const s = await requireRol("administrador");
  const c = await conversacionDe(canal, s.userId);
  return (await pendienteAbierto(c.id))?.id ?? null;
}

// Confirma o cancela una propuesta: lo llaman el texto "sí"/"no" y los botones.
export async function resolverPendiente(canal: Canal, pendienteId: string, acepta: boolean): Promise<Respuesta> {
  const session = await requireRol("administrador");
  const conv = await conversacionDe(canal, session.userId);
  const historial = [...(conv.mensajes as MensajeChat[])];
  const [p] = await db
    .select()
    .from(asistentePendientes)
    // Por id, sin importar la conversación: también resuelve las propuestas de Cowork.
    .where(eq(asistentePendientes.id, pendienteId))
    .limit(1);

  let respuesta: string;
  if (!p || p.estado !== "pendiente") {
    respuesta = "Esa propuesta ya no está vigente (ya se resolvió o la reemplacé por otra).";
  } else if (acepta) {
    await db.update(asistentePendientes).set({ estado: "ejecutada" }).where(eq(asistentePendientes.id, p.id));
    try {
      respuesta = `✅ ${await ejecutarAccion(p.tipo as TipoAccion, p.datos as Record<string, unknown>)}`;
    } catch (e) {
      await db.update(asistentePendientes).set({ estado: "cancelada" }).where(eq(asistentePendientes.id, p.id));
      respuesta = `No pude hacerlo: ${e instanceof Error ? e.message : "error desconocido"}. No quedó nada anotado.`;
    }
  } else {
    await db.update(asistentePendientes).set({ estado: "cancelada" }).where(eq(asistentePendientes.id, p.id));
    respuesta = "Listo, no hice nada.";
  }
  // Una propuesta de otra conversación (Cowork) no ensucia el historial de este chat.
  if (!p || p.conversacionId === conv.id) {
    await guardarMensajes(conv.id, [...historial, { role: "user", content: acepta ? "Sí" : "No" }, { role: "assistant", content: respuesta }]);
  }
  return { texto: respuesta };
}

export async function procesarMensaje(canal: Canal, textoCrudo: string, adjuntos: AdjuntoEntrante[] = []): Promise<Respuesta> {
  const session = await requireRol("administrador");
  let texto = textoCrudo.trim();
  if (!texto && adjuntos.length === 0) throw new Error("Escribe un mensaje.");

  const conv = await conversacionDe(canal, session.userId);

  // Los archivos se guardan y el asistente los ve como una nota con su id.
  if (adjuntos.length) {
    const notas: string[] = [];
    for (const a of adjuntos) {
      const fila = await guardarAdjunto(conv.id, a);
      notas.push(`[Adjunto: id=${fila.id}, archivo «${fila.nombre}», tipo ${fila.mime}]`);
    }
    texto = [texto, ...notas].filter(Boolean).join("\n");
  }
  const historial = [...(conv.mensajes as MensajeChat[])];

  const [pendiente] = await db
    .select()
    .from(asistentePendientes)
    .where(and(eq(asistentePendientes.conversacionId, conv.id), eq(asistentePendientes.estado, "pendiente")))
    .orderBy(desc(asistentePendientes.createdAt))
    .limit(1);

  // Sí / no escrito a una propuesta: se resuelve sin la IA (rápido, gratis y sin malentendidos).
  if (pendiente && (esSi(texto) || esNo(texto))) return resolverPendiente(canal, pendiente.id, esSi(texto));

  const anthropic = cliente();
  const cfg = await obtenerConfiguracion();
  if ((await gastoDelMesUsd()) >= Number(cfg.agenteTopeMensualUsd)) {
    throw new Error("Se alcanzó el tope de gasto mensual de los agentes (Configuración > Datos y reglas).");
  }

  // La hora va en el mensaje (no en las instrucciones fijas) para no romper el cache del prefijo,
  // y no se guarda en el historial: solo sirve para este turno.
  const horaChile = new Date().toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false });
  const mensajes: Anthropic.MessageParam[] = [
    ...historialParaEnviar(historial),
    { role: "user", content: `[Hora actual en Chile: ${horaChile}]\n${texto}` },
  ];
  let final = "";
  for (let paso = 0; paso < MAX_PASOS; paso++) {
    let r: Anthropic.Message;
    try {
      r = await anthropic.messages.create({
        model: MODELO,
        max_tokens: 2000,
        system: prompt(pendiente?.resumen ?? null),
        tools: HERRAMIENTAS,
        messages: mensajes,
        cache_control: { type: "ephemeral" },
        output_config: { effort: "low" },
      });
    } catch (e) {
      console.error("asistente: falló la llamada a Claude", e);
      const status = (e as { status?: number })?.status;
      const detalle = e instanceof Error ? e.message : String(e);
      if (/credit balance/i.test(detalle)) {
        throw new Error("Se acabó el saldo de la cuenta de la API de Claude. Hay que cargar crédito en console.anthropic.com (Billing).");
      }
      if (status === 401) throw new Error("La clave de la API de Claude no es válida (ANTHROPIC_API_KEY en Vercel).");
      throw new Error(`No pude pensar la respuesta ahora. Intenta de nuevo en un momento. (Detalle: ${status ?? "sin código"} ${detalle.slice(0, 200)})`);
    }
    await db.insert(agenteUsos).values({
      conversacionId: conv.id,
      agente: "asistente",
      modelo: MODELO,
      tokensEntrada: r.usage.input_tokens ?? 0,
      tokensEscrituraCache: r.usage.cache_creation_input_tokens ?? 0,
      tokensLecturaCache: r.usage.cache_read_input_tokens ?? 0,
      tokensSalida: r.usage.output_tokens ?? 0,
      costoUsd: costoUsd(MODELO, r.usage).toFixed(6),
      createdBy: session.userId,
    });

    const usos = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (usos.length === 0 || r.stop_reason !== "tool_use") {
      final = r.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
      break;
    }
    mensajes.push({ role: "assistant", content: r.content });
    const resultados: Anthropic.ToolResultBlockParam[] = [];
    for (const u of usos) {
      let contenido: unknown;
      try {
        contenido = await ejecutarHerramienta(u.name, (u.input ?? {}) as Record<string, unknown>, { conversacionId: conv.id });
      } catch (e) {
        contenido = { error: e instanceof Error ? e.message : "La herramienta falló." };
      }
      // Una foto se le entrega al modelo como imagen para que la vea (no como texto).
      const foto = (contenido as { __imagen?: { mime: "image/jpeg" | "image/png" | "image/webp"; base64: string; nota: string } } | null)?.__imagen;
      resultados.push({
        type: "tool_result",
        tool_use_id: u.id,
        content: foto
          ? [
              { type: "image", source: { type: "base64", media_type: foto.mime, data: foto.base64 } },
              { type: "text", text: foto.nota },
            ]
          : JSON.stringify(contenido),
      });
    }
    mensajes.push({ role: "user", content: resultados });
  }

  if (!final) final = "No logré armar una respuesta. ¿Me lo dices de otra forma?";
  await guardarMensajes(conv.id, [...historial, { role: "user", content: texto }, { role: "assistant", content: final }]);
  const abierta = await pendienteAbierto(conv.id);
  return { texto: final, pendienteId: abierta?.id };
}
