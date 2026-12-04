import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ejecutarComoSesion } from "@/lib/auth/dal";
import { MARCA } from "@/lib/marca";
import { ejecutarAccion } from "@/lib/asistente/acciones";
import { ejecutarHerramienta, HERRAMIENTAS as HERRAMIENTAS_ASISTENTE } from "@/lib/asistente/herramientas";
import { sesionDelDueno } from "@/lib/asistente/telegram";
import { guardarImagenCotizacion } from "@/lib/services/cotizaciones";
import { confirmarPropuestaCowork, estadoPropuesta, proponerAccionDesdeCowork, proponerEdicionDesdeCowork } from "@/lib/asistente/propuestas-cowork";
import { agregarNotaObra, anotarRealDeItem, guardarExtra } from "@/lib/services/costo-real";

// Conector para Claude Cowork (protocolo MCP, sin estado, un POST por llamada).
// Se protege con COWORK_SECRET (cabecera «Authorization: Bearer <clave>» o «?clave=»).
// Expone todas las consultas del asistente, crear borradores, subir imágenes, anotar lo
// real de la compra/obra y PROPONER cualquier acción del asistente (proponer_accion).
// Lo propuesto no se aplica hasta que el dueño dice «sí» en el chat de Cowork y Cowork
// llama a confirmar_propuesta (o lo aprueba en la pantalla de la cotización). La ruta está en PUBLIC_PATHS de lib/supabase/proxy.ts.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VERSION_PROTOCOLO = "2025-03-26";
const LECTURA = new Set<string>([
  "buscar_cotizaciones",
  "listar_cotizaciones",
  "ver_cotizacion",
  "buscar_clientes",
  "listar_proveedores",
]);

type Herramienta = { name: string; description: string; inputSchema: Record<string, unknown> };

const texto = (description: string) => ({ type: "string", description });
const HERRAMIENTAS_PROPIAS: Herramienta[] = [
  {
    name: "buscar_cotizaciones",
    description: "Busca cotizaciones por número (23 o COT-2026-023), cliente, ciudad o palabras del título/descripción. Devuelve hasta unas 10.",
    inputSchema: { type: "object", properties: { texto: texto("Lo que se busca.") }, required: ["texto"] },
  },
  {
    name: "listar_cotizaciones",
    description: "Lista las cotizaciones más recientes, con su total con IVA. Se puede filtrar por estado.",
    inputSchema: {
      type: "object",
      properties: { estado: { type: "string", enum: ["borrador", "enviada", "aceptada", "rechazada", "terminada", "entregada"] } },
    },
  },
  {
    name: "ver_cotizacion",
    description: "Detalle completo de una cotización: cliente, reglas (margen, mano de obra, anticipo, IVA), totales, materiales con precios y fechas.",
    inputSchema: { type: "object", properties: { cotizacionId: texto("Id de la cotización (el que devuelven buscar_cotizaciones o listar_cotizaciones).") }, required: ["cotizacionId"] },
  },
  {
    name: "buscar_clientes",
    description: "Busca clientes por nombre, razón social, RUT o ciudad.",
    inputSchema: { type: "object", properties: { texto: texto("Lo que se busca.") }, required: ["texto"] },
  },
  {
    name: "listar_proveedores",
    description: "Lista los proveedores registrados.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "crear_borrador_cotizacion",
    description:
      "Crea una cotización en estado borrador (sin materiales; se completan en la app). Usa las reglas por defecto de la empresa. Devuelve el número y el enlace.",
    inputSchema: {
      type: "object",
      properties: {
        titulo: texto("Título corto del trabajo, por ejemplo «Escritorio en L para oficina»."),
        descripcion: texto("Descripción del trabajo a cotizar."),
        clienteId: texto("Id del cliente (de buscar_clientes); opcional."),
      },
      required: ["titulo", "descripcion"],
    },
  },
  {
    name: "proponer_edicion_cotizacion",
    description:
      "Propone cambios a una cotización completa (datos generales, materiales y otros ítems). NO los aplica: muestra el resumen al dueño y, solo si dice que sí, llama a confirmar_propuesta (también puede aprobarlo en la pantalla de la cotización). " +
      "Devuelve el resumen que verá el dueño y un propuestaId; usa estado_propuesta para saber si fue aprobada. Incluye SOLO lo que cambia. " +
      "Antes llama a ver_cotizacion para tener los id de cada material. Si la cotización ya fue enviada, avísale a el dueño que el cliente puede tener la versión anterior.",
    inputSchema: {
      type: "object",
      properties: {
        cotizacionId: texto("Id de la cotización."),
        cabecera: {
          type: "object",
          description: "Datos generales a cambiar (solo los que cambian).",
          properties: {
            titulo: { type: "string" },
            descripcion: { type: "string", description: "Lo que ve el cliente en la cotización." },
            clienteId: { type: ["string", "null"] },
            documento: { type: "string", enum: ["factura", "boleta", "no_aplica"] },
            melamina: { type: "string" },
            espesorMelaminaMm: { type: "integer" },
            plazo: { type: "string" },
            validezDias: { type: "integer" },
            fecha: { type: "string", description: "AAAA-MM-DD" },
            margenPct: { type: "number", description: "Margen sobre materiales, en %." },
            manoDeObraPct: { type: "number", description: "Mano de obra como % del costo de materiales." },
            manoDeObraManual: { type: ["number", "null"], description: "Mano de obra en pesos; reemplaza al %. null para volver al %." },
            anticipoPct: { type: "number" },
            ivaPct: { type: "number" },
            incluyeMateriales: { type: "boolean", description: "false = no se cobra ni sale en el PDF la línea «Materiales e insumos»." },
            incluyeManoDeObra: { type: "boolean", description: "false = no se cobra ni sale en el PDF la línea «Mano de obra»." },
          },
        },
        itemsAgregar: {
          type: "array",
          description: "Materiales o ítems nuevos.",
          items: {
            type: "object",
            properties: {
              material: { type: "string", description: "Nombre del material o del ítem." },
              mueble: { type: "string" },
              detalle: { type: "string", description: "Medida o detalle." },
              proveedorId: { type: "string" },
              unidad: { type: "string" },
              cantidad: { type: "number" },
              valorUnitario: { type: "number", description: "Valor unitario en pesos. Materiales: el precio del proveedor tal como se anota en las cotizaciones de el dueño (sobre ese valor se aplica el margen). Otros ítems (esOtro): el valor NETO que se le cobra al cliente; el IVA se suma al total." },
              esFlete: { type: "boolean", description: "Flete: se cobra a costo, sin margen." },
              esOtro: { type: "boolean", description: "true = otro ítem que no es material (instalación, diseño, transporte): se cobra tal cual, sin margen; sale como línea propia en el PDF." },
            },
            required: ["material", "cantidad", "valorUnitario"],
          },
        },
        itemsModificar: {
          type: "array",
          description: "Cambios a materiales existentes (por itemId, solo los campos que cambian).",
          items: {
            type: "object",
            properties: {
              itemId: { type: "string" },
              material: { type: "string" },
              mueble: { type: "string" },
              detalle: { type: "string" },
              proveedorId: { type: ["string", "null"] },
              unidad: { type: "string" },
              cantidad: { type: "number" },
              valorUnitario: { type: "number" },
              nota: { type: "string" },
            },
            required: ["itemId"],
          },
        },
        itemsQuitar: { type: "array", items: { type: "string" }, description: "itemId de los materiales que se quitan." },
      },
      required: ["cotizacionId"],
    },
  },
  {
    name: "estado_propuesta",
    description: "Dice si una propuesta de cambios (proponer_edicion_cotizacion) ya fue aprobada, rechazada o sigue pendiente.",
    inputSchema: { type: "object", properties: { propuestaId: texto("El propuestaId que devolvió proponer_edicion_cotizacion.") }, required: ["propuestaId"] },
  },
  {
    name: "anotar_real_material",
    description:
      "Anota lo REAL de un material de una cotización (lo que se compró o usó de verdad) sin tocar lo cotizado ni lo que ve el cliente. " +
      "Sirve para cambios de material, otra cantidad y lo pagado. Si pasas `precio`, el material queda como comprado y se registra el egreso. " +
      "El itemId sale de ver_cotizacion (campo materiales[].itemId).",
    inputSchema: {
      type: "object",
      properties: {
        itemId: texto("Id del material (itemId de ver_cotizacion)."),
        materialReal: texto("Material realmente usado, si cambió respecto a lo cotizado."),
        cantidadReal: { type: "number", description: "Cantidad realmente comprada o usada." },
        notaReal: texto("Por qué cambió."),
        precio: { type: "number", description: "TOTAL pagado por ese material (no por unidad), en pesos." },
        esNeto: { type: "boolean", description: "true si `precio` es neto (sin IVA); por defecto se entiende con IVA." },
        proveedorCompraId: texto("Id del proveedor donde se compró (de listar_proveedores)."),
        documento: { type: "string", enum: ["factura", "boleta"] },
        fecha: texto("Fecha de compra AAAA-MM-DD; por defecto hoy."),
      },
      required: ["itemId"],
    },
  },
  {
    name: "agregar_gasto_extra",
    description:
      "Agrega un gasto que NO estaba cotizado (cable de más, una protección extra, flete...). Cuenta como gasto real y se anota como egreso del trabajo. No cambia el precio ni lo que ve el cliente.",
    inputSchema: {
      type: "object",
      properties: {
        cotizacionId: texto("Id de la cotización."),
        descripcion: texto("Qué fue el gasto."),
        precio: { type: "number", description: "Total pagado en pesos." },
        esNeto: { type: "boolean", description: "true si es neto (sin IVA); por defecto con IVA." },
        proveedorCompraId: texto("Id del proveedor; opcional."),
        documento: { type: "string", enum: ["factura", "boleta"] },
        fecha: texto("AAAA-MM-DD; por defecto hoy."),
        nota: texto("Nota opcional."),
      },
      required: ["cotizacionId", "descripcion", "precio"],
    },
  },
  {
    name: "anotar_cambio_construccion",
    description:
      "Agrega una línea fechada a las notas de construcción de la cotización: cambios en cómo se fabrica que, para el cliente, siguen siendo el mismo producto. Es interno.",
    inputSchema: {
      type: "object",
      properties: { cotizacionId: texto("Id de la cotización."), nota: texto("Qué cambió y por qué.") },
      required: ["cotizacionId", "nota"],
    },
  },
  {
    name: "subir_imagen_diseno",
    description:
      "Sube una imagen (JPG o PNG, máximo unos 3 MB) a una cotización, como vista con medidas o como ambientación, con un pie de foto.",
    inputSchema: {
      type: "object",
      properties: {
        cotizacionId: texto("Id de la cotización."),
        tipo: { type: "string", enum: ["vista", "ambientacion"], description: "«vista» = vista con medidas; «ambientacion» = imagen representativa del mueble en su espacio." },
        imagenBase64: texto("Contenido de la imagen en base64, sin el prefijo data:."),
        mime: { type: "string", enum: ["image/jpeg", "image/png"] },
        pie: texto("Pie de foto; puede ir vacío."),
      },
      required: ["cotizacionId", "tipo", "imagenBase64", "mime"],
    },
  },
];

// Consultas del asistente de la app (cuentas, categorías, movimientos, compras, F29...).
// Se dejan fuera las que leen adjuntos del chat de la app y la propuesta del asistente
// (Cowork usa su propia proponer_accion, con confirmación).
const FUERA = new Set(["leer_adjunto", "ver_imagen", "proponer_accion"]);
const PROPONER = HERRAMIENTAS_ASISTENTE.find((h) => h.name === "proponer_accion");
for (const h of HERRAMIENTAS_ASISTENTE) {
  if (!FUERA.has(h.name)) LECTURA.add(h.name);
}
const HERRAMIENTAS: Herramienta[] = [
  ...HERRAMIENTAS_PROPIAS,
  ...HERRAMIENTAS_ASISTENTE.filter((h) => !FUERA.has(h.name) && !HERRAMIENTAS_PROPIAS.some((p) => p.name === h.name)).map((h) => ({
    name: h.name,
    description: h.description ?? "",
    inputSchema: h.input_schema as Record<string, unknown>,
  })),
  {
    name: "proponer_accion",
    description:
      "Propone CUALQUIER acción en la app: anotar un gasto o ingreso (negocio o personal), registrar un cobro, cambiar el estado o las fechas de una cotización, guardar un cliente, registrar una compra, mover plata entre cuentas, recordatorios, tareas, lista de compras, pagar el F29, etc. NO la aplica: devuelve un resumen y un propuestaId. " +
      "Muestra el resumen al dueño tal cual y pregúntale si confirma. Solo si responde que sí, llama a confirmar_propuesta. Si pide varias cosas a la vez, usa el tipo «varias» (una sola confirmación). Para cambiar ítems de una cotización usa editar_cotizacion.",
    inputSchema: (PROPONER?.input_schema ?? { type: "object", properties: {} }) as Record<string, unknown>,
  },
  {
    name: "confirmar_propuesta",
    description:
      "Aplica (acepta: true) o descarta (acepta: false) una propuesta hecha con proponer_accion o proponer_edicion_cotizacion. " +
      "LLÁMALA SOLO después de que el dueño haya respondido explícitamente «sí» (o «no») en este chat al resumen de ESA propuesta. Nunca la llames por tu cuenta ni la des por aprobada.",
    inputSchema: {
      type: "object",
      properties: { propuestaId: texto("El propuestaId que devolvió la propuesta."), acepta: { type: "boolean", description: "true si el dueño dijo que sí; false si dijo que no." } },
      required: ["propuestaId", "acepta"],
    },
  },
];

function iguales(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function autorizado(request: Request) {
  const clave = process.env.COWORK_SECRET?.trim();
  if (!clave) return false;
  const cabecera = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const enUrl = (new URL(request.url).searchParams.get("clave") ?? "").trim();
  return (cabecera !== "" && iguales(cabecera, clave)) || (enUrl !== "" && iguales(enUrl, clave));
}

async function llamar(nombre: string, args: Record<string, unknown>): Promise<string> {
  if (LECTURA.has(nombre)) {
    return JSON.stringify(await ejecutarHerramienta(nombre, args, { conversacionId: "cowork" }), null, 1);
  }
  if (nombre === "crear_borrador_cotizacion") {
    const titulo = String(args.titulo ?? "").trim();
    const descripcion = String(args.descripcion ?? "").trim();
    if (!titulo || !descripcion) throw new Error("Faltan el título o la descripción.");
    const clienteId = typeof args.clienteId === "string" && args.clienteId ? args.clienteId : undefined;
    return ejecutarAccion("borrador_cotizacion", { titulo, descripcion, ...(clienteId ? { clienteId } : {}) });
  }
  if (nombre === "proponer_edicion_cotizacion") {
    const { propuestaId, resumen } = await proponerEdicionDesdeCowork(args);
    return `Propuesta registrada (propuestaId: ${propuestaId}). NO está aplicada. Muéstrale este resumen al dueño y pregúntale si confirma; solo si dice que sí, llama a confirmar_propuesta:

${resumen}`;
  }
  if (nombre === "proponer_accion") {
    const { propuestaId, resumen } = await proponerAccionDesdeCowork(String(args.tipo ?? ""), args.datos ?? {});
    return `Propuesta registrada (propuestaId: ${propuestaId}). NO está aplicada. Muéstrale este resumen al dueño y pregúntale si confirma; solo si dice que sí, llama a confirmar_propuesta:

${resumen}`;
  }
  if (nombre === "confirmar_propuesta") {
    if (typeof args.acepta !== "boolean") throw new Error("Falta decir si el dueño aceptó (acepta: true o false).");
    return confirmarPropuestaCowork(String(args.propuestaId ?? ""), args.acepta);
  }
  if (nombre === "estado_propuesta") return estadoPropuesta(String(args.propuestaId ?? ""));
  if (nombre === "anotar_real_material") {
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
    const txt = (v: unknown) => (typeof v === "string" ? v : undefined);
    const documento = args.documento === "factura" ? true : args.documento === "boleta" ? false : undefined;
    const material = await anotarRealDeItem(String(args.itemId), {
      materialReal: txt(args.materialReal),
      cantidadReal: num(args.cantidadReal),
      notaReal: txt(args.notaReal),
      precio: num(args.precio),
      esNeto: args.esNeto === true,
      proveedorCompraId: txt(args.proveedorCompraId),
      compraConFactura: documento,
      fechaCompra: txt(args.fecha),
    });
    return `Anotado en «${material}». Lo cotizado no cambió.`;
  }
  if (nombre === "agregar_gasto_extra") {
    await guardarExtra(String(args.cotizacionId), {
      descripcion: String(args.descripcion ?? ""),
      precio: Number(args.precio),
      esNeto: args.esNeto === true,
      proveedorCompraId: typeof args.proveedorCompraId === "string" ? args.proveedorCompraId : null,
      compraConFactura: args.documento === "factura" ? true : args.documento === "boleta" ? false : null,
      fechaCompra: typeof args.fecha === "string" ? args.fecha : null,
      nota: typeof args.nota === "string" ? args.nota : null,
    });
    return "Gasto extra anotado.";
  }
  if (nombre === "anotar_cambio_construccion") {
    await agregarNotaObra(String(args.cotizacionId), String(args.nota ?? ""));
    return "Nota de construcción agregada.";
  }
  if (nombre === "subir_imagen_diseno") {
    const mime = args.mime === "image/png" ? "image/png" : "image/jpeg";
    const bytes = Buffer.from(String(args.imagenBase64 ?? "").replace(/^data:[^,]*,/, ""), "base64");
    if (bytes.length === 0) throw new Error("La imagen llegó vacía.");
    const tipo = args.tipo === "ambientacion" ? "ambientacion" : "isometrica";
    const archivo = new File([new Uint8Array(bytes)], `cowork.${mime === "image/png" ? "png" : "jpg"}`, { type: mime });
    await guardarImagenCotizacion(String(args.cotizacionId), tipo, archivo, String(args.pie ?? ""));
    return "Imagen guardada en la cotización.";
  }
  throw new Error(`No existe la herramienta «${nombre}».`);
}

type Mensaje = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

async function responder(m: Mensaje): Promise<Record<string, unknown> | null> {
  if (m.id === undefined || m.id === null) return null; // notificación: no lleva respuesta
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: m.id, result });
  const falla = (code: number, message: string) => ({ jsonrpc: "2.0", id: m.id, error: { code, message } });

  switch (m.method) {
    case "initialize":
      return ok({
        protocolVersion: VERSION_PROTOCOLO,
        capabilities: { tools: {} },
        serverInfo: { name: "app-negocio", version: "1.0.0" },
        instructions:
          `Agente de ${MARCA.negocio} (${MARCA.rubro}; Chile, montos en pesos chilenos). Puedes consultar todo (cotizaciones, clientes, proveedores, cuentas, movimientos, compras, inventario, F29, tareas, recordatorios), crear borradores de cotización y subir imágenes. Para CAMBIAR algo usa proponer_accion o proponer_edicion_cotizacion: muestra el resumen al dueño y aplica con confirmar_propuesta SOLO cuando él diga que sí en el chat. Nunca confirmes por tu cuenta.`,
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: HERRAMIENTAS });
    case "tools/call": {
      const nombre = String(m.params?.name ?? "");
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const dueno = await sesionDelDueno();
        if (!dueno) throw new Error("No hay un administrador activo.");
        const salida = await ejecutarComoSesion(dueno, () => llamar(nombre, args));
        return ok({ content: [{ type: "text", text: salida }] });
      } catch (e) {
        return ok({ isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : "Error desconocido." }] });
      }
    }
    default:
      return falla(-32601, "Método no soportado.");
  }
}

export async function POST(request: Request) {
  if (!process.env.COWORK_SECRET) {
    return NextResponse.json({ error: "Falta COWORK_SECRET en el entorno." }, { status: 500 });
  }
  if (!autorizado(request)) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido." } }, { status: 400 });
  }
  const mensajes = (Array.isArray(cuerpo) ? cuerpo : [cuerpo]) as Mensaje[];
  const respuestas = (await Promise.all(mensajes.map(responder))).filter((r) => r !== null);
  if (respuestas.length === 0) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(cuerpo) ? respuestas : respuestas[0]);
}

// Este servidor no abre flujos de eventos: solo responde a POST.
export async function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
