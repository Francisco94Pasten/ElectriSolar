// El borrador de cotizacion que entrega el asistente. Es solo una propuesta:
// no es una cotizacion hasta que alguien aprieta "Crear cotización".
import { z } from "zod";

const numeroNoNegativo = z.number().finite().min(0);

export const ItemBorradorSchema = z
  .object({
    mueble: z.string().trim().nullish(),
    material: z.string().trim().min(1),
    detalle: z.string().trim().nullish(),
    proveedor: z.string().trim().nullish(),
    unidad: z.string().trim().min(1),
    cantidad: numeroNoNegativo,
    valorUnitario: numeroNoNegativo,
    esFlete: z.boolean(),
    // De donde sale el precio: de una compra o cotizacion anterior, o falta.
    // Nunca se inventa un precio.
    fuentePrecio: z.enum(["historial", "sin_precio"]),
    // "COT-2026-026 (Proveedor, 2026-10-08)" cuando el precio viene del historial.
    referencia: z.string().trim().nullish(),
  })
  .refine((i) => i.fuentePrecio !== "sin_precio" || i.valorUnitario === 0, {
    message: "Un material sin precio de referencia debe llevar valor unitario 0: no se inventan precios.",
  })
  .refine((i) => i.fuentePrecio !== "historial" || !!i.referencia, {
    message: "Un precio del historial debe indicar de qué cotización o compra sale (campo referencia).",
  });

export const BorradorSchema = z.object({
  titulo: z.string().trim().min(2),
  clienteSugerido: z.string().trim().nullish(),
  // Lo que ve el cliente en la cotizacion.
  descripcion: z.string().trim().min(10),
  documento: z.enum(["factura", "boleta", "no_aplica"]),
  melamina: z.string().trim().nullish(),
  espesorMelaminaMm: z.number().int().min(1).max(60),
  // Obligatorio: el dueño siempre responde el plazo, el asistente no lo inventa.
  plazo: z.string().trim().min(2),
  // Solo si el usuario pidio cambiarlos; si no, rigen las reglas del negocio.
  margenPct: numeroNoNegativo.nullish(),
  manoDeObraPct: numeroNoNegativo.nullish(),
  manoDeObraManual: numeroNoNegativo.nullish(),
  items: z.array(ItemBorradorSchema).min(1).max(80),
  // Lo que el asistente supuso y el dueño debe confirmar.
  supuestos: z.array(z.string().trim().min(1)).max(20),
});

export type Borrador = z.infer<typeof BorradorSchema>;
export type ItemBorrador = z.infer<typeof ItemBorradorSchema>;

// La misma forma como JSON Schema, para decirle a Claude que enviar.
export const BORRADOR_JSON_SCHEMA = {
  type: "object",
  properties: {
    titulo: { type: "string", description: "Nombre corto del trabajo, ej. 'Sistema solar 5 kWp casa Pérez'." },
    clienteSugerido: { type: ["string", "null"], description: "Cliente tal como lo nombró el usuario, o null." },
    descripcion: {
      type: "string",
      description:
        "Descripción del trabajo que verá el cliente: qué se fabrica y se instala, medidas (ancho x alto x fondo), terminación en melamina (color y espesor), tapacanto, herrajes. En español de Chile, sin precios.",
    },
    documento: { type: "string", enum: ["factura", "boleta", "no_aplica"], description: "no_aplica = el cliente no pide factura ni boleta." },
    melamina: { type: ["string", "null"], description: "No se usa en este rubro: déjalo en null." },
    espesorMelaminaMm: { type: "integer", description: "No se usa en este rubro: pon 15." },
    plazo: { type: "string", description: "Plazo de trabajo, EXACTAMENTE como lo dijo el usuario (ej. '4 semanas')." },
    margenPct: { type: ["number", "null"], description: "Solo si el usuario pidió otro margen sobre materiales; si no, null." },
    manoDeObraPct: { type: ["number", "null"], description: "Solo si el usuario pidió otro % de mano de obra; si no, null." },
    manoDeObraManual: { type: ["number", "null"], description: "Solo si el usuario dio un monto fijo de mano de obra; si no, null." },
    items: {
      type: "array",
      description: "Costeo de materiales e insumos (lo interno, el cliente no lo ve). El flete es un ítem aparte con esFlete=true.",
      items: {
        type: "object",
        properties: {
          mueble: { type: ["string", "null"], description: "A qué partida pertenece, ej. 'Tablero', 'Fotovoltaico', 'Canalización'." },
          material: { type: "string" },
          detalle: { type: ["string", "null"], description: "Medida o explicación del cálculo de la cantidad." },
          proveedor: { type: ["string", "null"], description: "Nombre de un proveedor existente (usa listar_proveedores)." },
          unidad: { type: "string", description: "metro, unidad, rollo, caja, global, ..." },
          cantidad: { type: "number" },
          valorUnitario: { type: "number", description: "Pesos chilenos con IVA, tal como aparece en el historial. 0 si no hay referencia." },
          esFlete: { type: "boolean" },
          fuentePrecio: { type: "string", enum: ["historial", "sin_precio"] },
          referencia: { type: ["string", "null"], description: "Obligatorio si fuentePrecio=historial: cotización/compra de donde sale el precio." },
        },
        required: ["material", "unidad", "cantidad", "valorUnitario", "esFlete", "fuentePrecio"],
      },
    },
    supuestos: {
      type: "array",
      items: { type: "string" },
      description: "Todo lo que supusiste y el dueño debe confirmar (cantidades, distancias, si el techo alcanza, precios que faltan, etc.).",
    },
  },
  required: ["titulo", "descripcion", "documento", "espesorMelaminaMm", "plazo", "items", "supuestos"],
} as const;
