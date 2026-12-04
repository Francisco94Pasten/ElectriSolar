import "server-only";
import { desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import {
  agenteConversaciones,
  clientes,
  cotizacionItems,
  cotizaciones,
  proveedores,
} from "@/lib/db/schema";
import { calcularCotizacion } from "@/lib/cotizaciones/calculo";
import { itemsParaCalculo, reglasDe } from "@/lib/services/cotizaciones";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { BORRADOR_JSON_SCHEMA, BorradorSchema } from "./borrador";

// Herramientas que el asistente puede usar. Todas LEEN (salvo entregar_borrador,
// que solo guarda la propuesta en la conversacion): ninguna crea ni cambia
// cotizaciones, compras ni movimientos de plata.
export const HERRAMIENTAS: Anthropic.Tool[] = [
  {
    name: "buscar_precios",
    description:
      "Busca en el historial (cotizaciones y compras anteriores) precios de un material o insumo. Devuelve proveedor, unidad, valor unitario con IVA (presupuestado y, si ya se compró, el precio real unitario), de qué cotización sale y su fecha. Úsala para CADA material antes de ponerle precio. Prueba con palabras sueltas ('melamina', 'bisagra', 'tapacanto').",
    input_schema: {
      type: "object",
      properties: { consulta: { type: "string", description: "Palabras del material, ej. 'cable 2,5 mm' o 'bisagras cierre suave'." } },
      required: ["consulta"],
    },
  },
  {
    name: "buscar_cotizaciones_parecidas",
    description:
      "Busca cotizaciones anteriores cuyo trabajo se parezca (por descripción o materiales). Devuelve número, fecha, estado, descripción, total, documento, plazo y cantidad de ítems. Sirve para calibrar cantidades y precios.",
    input_schema: {
      type: "object",
      properties: { consulta: { type: "string", description: "Palabras del trabajo, ej. 'fotovoltaico' o 'escritorio cajonera'." } },
      required: ["consulta"],
    },
  },
  {
    name: "ver_cotizacion",
    description: "Devuelve el costeo completo (todos los materiales con cantidades y valores) de una cotización anterior, por su número (ej. 'AK-2026-026').",
    input_schema: {
      type: "object",
      properties: { numero: { type: "string" } },
      required: ["numero"],
    },
  },
  {
    name: "listar_proveedores",
    description: "Lista los proveedores activos. Úsala para escribir el nombre del proveedor tal como está registrado.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "reglas_del_negocio",
    description:
      "Devuelve las reglas con que se calcula el precio (margen sobre materiales, mano de obra, anticipo, validez, IVA). No las calcules tú: solo consúltalas para explicar.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "entregar_borrador",
    description:
      "Entrega el borrador de la cotización cuando ya tienes todo (incluido el plazo que dijo el usuario). Devuelve los montos calculados con las reglas del negocio. Puedes llamarla de nuevo para entregar una versión corregida.",
    input_schema: BORRADOR_JSON_SCHEMA as unknown as Anthropic.Tool["input_schema"],
  },
];

function palabras(consulta: string) {
  return [...new Set(consulta.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter((p) => p.length >= 3))].slice(0, 6);
}

type Contexto = { conversacionId: string };

export type ResultadoHerramienta = { texto: string; error?: boolean };

export async function ejecutarHerramienta(
  nombre: string,
  entrada: unknown,
  ctx: Contexto,
): Promise<ResultadoHerramienta> {
  try {
    switch (nombre) {
      case "buscar_precios":
        return { texto: await buscarPrecios(String((entrada as { consulta?: string }).consulta ?? "")) };
      case "buscar_cotizaciones_parecidas":
        return { texto: await buscarCotizacionesParecidas(String((entrada as { consulta?: string }).consulta ?? "")) };
      case "ver_cotizacion":
        return { texto: await verCotizacion(String((entrada as { numero?: string }).numero ?? "")) };
      case "listar_proveedores":
        return { texto: await listarProveedoresActivos() };
      case "reglas_del_negocio":
        return { texto: await reglas() };
      case "entregar_borrador":
        return await entregarBorrador(entrada, ctx);
      default:
        return { texto: `La herramienta "${nombre}" no existe.`, error: true };
    }
  } catch (e) {
    return { texto: `Error al usar la herramienta: ${e instanceof Error ? e.message : "desconocido"}`, error: true };
  }
}

async function buscarPrecios(consulta: string) {
  const ps = palabras(consulta);
  if (!ps.length) return "Escribe al menos una palabra de 3 letras o más.";

  const filas = await db
    .select({ item: cotizacionItems, numero: cotizaciones.numero, fecha: cotizaciones.fecha, proveedor: proveedores.nombre })
    .from(cotizacionItems)
    .innerJoin(cotizaciones, eq(cotizaciones.id, cotizacionItems.cotizacionId))
    .leftJoin(proveedores, eq(proveedores.id, cotizacionItems.proveedorId))
    .where(or(...ps.flatMap((p): SQL[] => [ilike(cotizacionItems.material, `%${p}%`), ilike(cotizacionItems.detalle, `%${p}%`)])))
    .orderBy(desc(cotizaciones.fecha))
    .limit(300);

  const puntuadas = filas
    .map((f) => {
      const texto = `${f.item.material} ${f.item.detalle ?? ""}`.toLowerCase();
      return { f, puntos: ps.filter((p) => texto.includes(p)).length };
    })
    .filter((x) => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos || b.f.fecha.localeCompare(a.f.fecha))
    .slice(0, 12);

  if (!puntuadas.length) return `No hay precios en el historial para "${consulta}". Si no encuentras referencia, deja el material sin precio.`;

  return JSON.stringify(
    puntuadas.map(({ f }) => {
      const cantidad = Number(f.item.cantidad);
      const real = f.item.comprado && f.item.precioReal && cantidad > 0 ? Math.round(Number(f.item.precioReal) / cantidad) : null;
      return {
        material: f.item.material,
        detalle: f.item.detalle,
        proveedor: f.proveedor,
        unidad: f.item.unidad,
        valorUnitarioPresupuestado: Math.round(Number(f.item.valorUnitario)),
        precioRealUnitario: real,
        cotizacion: f.numero,
        fecha: f.fecha,
      };
    }),
  );
}

async function resumenesDeCotizaciones(ids?: string[]) {
  const cots = await db
    .select({ c: cotizaciones, cliente: clientes.nombre })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .where(ids ? inArray(cotizaciones.id, ids) : undefined)
    .orderBy(desc(cotizaciones.anio), desc(cotizaciones.correlativo));
  if (!cots.length) return [];
  const items = await db.select().from(cotizacionItems).where(inArray(cotizacionItems.cotizacionId, cots.map((c) => c.c.id)));
  return cots.map(({ c, cliente }) => {
    const propios = items.filter((i) => i.cotizacionId === c.id);
    const r = calcularCotizacion(itemsParaCalculo(propios), reglasDe(c));
    return { c, cliente, propios, r };
  });
}

async function buscarCotizacionesParecidas(consulta: string) {
  const ps = palabras(consulta);
  if (!ps.length) return "Escribe al menos una palabra de 3 letras o más.";
  const todas = await resumenesDeCotizaciones();
  const puntuadas = todas
    .map((t) => {
      const texto = `${t.c.descripcion} ${t.propios.map((i) => `${i.mueble ?? ""} ${i.material}`).join(" ")}`.toLowerCase();
      return { t, puntos: ps.filter((p) => texto.includes(p)).length };
    })
    .filter((x) => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 6);
  if (!puntuadas.length) return `No hay cotizaciones anteriores parecidas a "${consulta}".`;
  return JSON.stringify(
    puntuadas.map(({ t }) => ({
      numero: t.c.numero,
      fecha: t.c.fecha,
      estado: t.c.estado,
      cliente: t.cliente,
      descripcion: t.c.descripcion.slice(0, 300),
      totalConIva: t.r.total,
      documento: t.c.documento,
      margenPct: Number(t.c.margenPct),
      plazo: t.c.plazo,
      cantidadDeItems: t.propios.length,
    })),
  );
}

async function verCotizacion(numero: string) {
  const [c] = await db.select().from(cotizaciones).where(eq(cotizaciones.numero, numero.trim().toUpperCase())).limit(1);
  if (!c) return `No existe la cotización ${numero}.`;
  const [t] = await resumenesDeCotizaciones([c.id]);
  const provs = await db.select().from(proveedores);
  const nombreProv = new Map(provs.map((p) => [p.id, p.nombre]));
  return JSON.stringify({
    numero: c.numero,
    fecha: c.fecha,
    estado: c.estado,
    descripcion: c.descripcion,
    melamina: c.melamina,
    espesorMelaminaMm: c.espesorMelaminaMm,
    plazo: c.plazo,
    documento: c.documento,
    totalConIva: t.r.total,
    items: t.propios.map((i) => ({
      mueble: i.mueble,
      material: i.material,
      detalle: i.detalle,
      proveedor: i.proveedorId ? nombreProv.get(i.proveedorId) : null,
      unidad: i.unidad,
      cantidad: Number(i.cantidad),
      valorUnitario: Number(i.valorUnitario),
      esFlete: i.esFlete,
      comprado: i.comprado,
      precioReal: i.precioReal === null ? null : Number(i.precioReal),
    })),
  });
}

async function listarProveedoresActivos() {
  const filas = await db.select().from(proveedores).where(eq(proveedores.activo, true));
  return JSON.stringify(filas.map((p) => p.nombre).sort());
}

async function reglas() {
  const c = await obtenerConfiguracion();
  return JSON.stringify({
    margenSobreMaterialesPct: Number(c.margenMaterialesPct),
    manoDeObraPctDelCostoDeMateriales: Number(c.manoDeObraPct),
    anticipoPct: Number(c.anticipoPct),
    validezDias: c.validezDias,
    ivaPct: Number(c.ivaPct),
    notas: [
      "El flete va a costo, sin margen y fuera de la base de la mano de obra.",
      "Con documento 'no_aplica' no se suma IVA.",
    ],
  });
}

async function entregarBorrador(entrada: unknown, ctx: Contexto): Promise<ResultadoHerramienta> {
  const parsed = BorradorSchema.safeParse(entrada);
  if (!parsed.success) {
    return {
      error: true,
      texto: `El borrador no es válido, corrígelo y vuelve a llamar la herramienta: ${parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join(".") || "borrador"}: ${i.message}`)
        .join(" | ")}`,
    };
  }
  const b = parsed.data;
  await db
    .update(agenteConversaciones)
    .set({ borrador: b, updatedAt: new Date() })
    .where(eq(agenteConversaciones.id, ctx.conversacionId));

  const cfg = await obtenerConfiguracion();
  const r = calcularCotizacion(
    b.items.map((i) => ({ cantidad: i.cantidad, valorUnitario: i.valorUnitario, esFlete: i.esFlete })),
    {
      documento: b.documento,
      margenPct: b.margenPct ?? Number(cfg.margenMaterialesPct),
      manoDeObraPct: b.manoDeObraPct ?? Number(cfg.manoDeObraPct),
      manoDeObraManual: b.manoDeObraManual ?? null,
      anticipoPct: Number(cfg.anticipoPct),
      ivaPct: Number(cfg.ivaPct),
    },
  );
  const sinPrecio = b.items.filter((i) => i.fuentePrecio === "sin_precio").map((i) => i.material);
  return {
    texto: JSON.stringify({
      guardado: true,
      montos: {
        costoMaterialesYFlete: Math.round(r.costoMateriales + r.costoFlete),
        materialesCobrados: r.materiales,
        manoDeObra: r.manoDeObra,
        flete: r.flete,
        neto: r.neto,
        iva: r.iva,
        total: r.total,
        anticipo: r.anticipo,
      },
      materialesSinPrecio: sinPrecio,
      instruccion:
        "Resume al usuario lo que incluye el borrador, el total, los materiales sin precio y los supuestos que debe confirmar. El usuario verá el borrador en el panel de la derecha y podrá crear la cotización con un botón.",
    }),
  };
}
