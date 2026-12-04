// Cliente falso de la API para PROBAR el asistente sin clave y sin gastar.
// Solo se usa cuando la variable AGENTE_SIMULADO=1 (nunca se define en
// produccion). Imita una conversacion tipica: primero pregunta el plazo, luego
// busca precios, entrega un borrador y lo resume. No juzga nada: sirve para
// probar el resto (herramientas, base de datos, pantalla, costos).
import type Anthropic from "@anthropic-ai/sdk";

type Msg = { role: string; content: unknown };

function textoDelUsuario(mensajes: Msg[]) {
  return mensajes
    .filter((m) => m.role === "user")
    .flatMap((m) => (typeof m.content === "string" ? [m.content] : Array.isArray(m.content) ? m.content : []))
    .map((b) => (typeof b === "string" ? b : (b as { type?: string; text?: string }).type === "text" ? (b as { text: string }).text : ""))
    .join(" ")
    .toLowerCase();
}

function llamadasPrevias(mensajes: Msg[], herramienta: string) {
  return mensajes.some(
    (m) =>
      m.role === "assistant" &&
      Array.isArray(m.content) &&
      (m.content as { type?: string; name?: string }[]).some((b) => b.type === "tool_use" && b.name === herramienta),
  );
}

function respuesta(content: unknown[], stop: "end_turn" | "tool_use"): Anthropic.Message {
  return {
    id: "msg_simulado",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5-5",
    content,
    stop_reason: stop,
    stop_sequence: null,
    stop_details: null,
    usage: { input_tokens: 5000, output_tokens: 800, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}

export function clienteSimulado() {
  return {
    messages: {
      create: async (params: { messages: Msg[] }): Promise<Anthropic.Message> => {
        const ms = params.messages;
        const texto = textoDelUsuario(ms);

        if (!/plazo|semana|d[ií]as|mes(es)?\b/.test(texto)) {
          return respuesta(
            [{ type: "text", text: "Antes de armar el borrador: ¿qué plazo de trabajo le damos al cliente? (por ejemplo, 4 semanas)" }],
            "end_turn",
          );
        }
        if (!llamadasPrevias(ms, "buscar_precios")) {
          return respuesta(
            [
              { type: "text", text: "Voy a revisar precios del historial." },
              { type: "tool_use", id: "toolu_sim_1", name: "buscar_precios", input: { consulta: "melamina" } },
              { type: "tool_use", id: "toolu_sim_2", name: "buscar_cotizaciones_parecidas", input: { consulta: "carpeteros" } },
            ],
            "tool_use",
          );
        }
        if (!llamadasPrevias(ms, "entregar_borrador")) {
          return respuesta(
            [
              {
                type: "tool_use",
                id: "toolu_sim_3",
                name: "entregar_borrador",
                input: {
                  titulo: "Prueba simulada",
                  clienteSugerido: null,
                  descripcion: "Fabricación e instalación de 2 muebles carpeteros de 60 x 180 x 30 cm con 3 repisas y 2 puertas.",
                  documento: "factura",
                  melamina: "Carvalo",
                  espesorMelaminaMm: 15,
                  plazo: "4 semanas",
                  items: [
                    {
                      mueble: "Carpeteros",
                      material: "Melamina 15 mm Carvalo Soft",
                      detalle: "plancha 183x250 · 2 planchas según despiece",
                      proveedor: "Dabed",
                      unidad: "plancha",
                      cantidad: 2,
                      valorUnitario: 66190,
                      esFlete: false,
                      fuentePrecio: "historial",
                      referencia: "AK-2026-026 (Dabed)",
                    },
                    {
                      mueble: "Puertas",
                      material: "Seguros / cerraduras de puerta",
                      detalle: "1 por carpetero",
                      proveedor: "Mercado Libre",
                      unidad: "unidad",
                      cantidad: 2,
                      valorUnitario: 0,
                      esFlete: false,
                      fuentePrecio: "sin_precio",
                      referencia: null,
                    },
                    {
                      mueble: "General",
                      material: "Flete / combustible",
                      unidad: "global",
                      cantidad: 1,
                      valorUnitario: 0,
                      esFlete: true,
                      fuentePrecio: "sin_precio",
                      referencia: null,
                    },
                  ],
                  supuestos: ["Se supuso 1 seguro por carpetero.", "Falta el precio del flete: depende de la distancia."],
                },
              },
            ],
            "tool_use",
          );
        }
        return respuesta(
          [{ type: "text", text: "Listo: dejé el borrador a la derecha. Falta el precio de los seguros y del flete; revisa los supuestos." }],
          "end_turn",
        );
      },
    },
  } as unknown as Anthropic;
}
