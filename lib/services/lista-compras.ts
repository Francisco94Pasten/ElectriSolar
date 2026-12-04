import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  clientes,
  cotizaciones,
  listaCompras,
  listaComprasOpciones,
  movimientos,
} from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { hoyEnChile } from "@/lib/fechas";
import { esCategoriaPersonal } from "@/lib/personal/categorias";
import { obtenerConfiguracion } from "@/lib/services/configuracion";

// Lista de compras: se anota la necesidad, despues se investiga y se suman
// opciones (proveedor y precio) de a poco. Lo del negocio lo ve la oficina;
// lo personal es solo del administrador.

export type Ambito = "negocio" | "personal";
export type EstadoItem = "necesidad" | "investigando" | "decidido" | "comprado" | "descartado";

export const ESTADOS_ITEM: { valor: EstadoItem; texto: string }[] = [
  { valor: "necesidad", texto: "Necesidad" },
  { valor: "investigando", texto: "Investigando" },
  { valor: "decidido", texto: "Decidido" },
  { valor: "comprado", texto: "Comprado" },
  { valor: "descartado", texto: "Descartado" },
];

export const CATEGORIAS_SUGERIDAS: Record<Ambito, string[]> = {
  negocio: ["Herramientas", "Máquinas", "Materiales", "Material eléctrico", "Insumos de taller", "Seguridad", "Vehículo", "Oficina", "Otros"],
  personal: ["Casa", "Hogar", "Ropa", "Tecnología", "Salud", "Auto", "Ocio", "Regalos", "Otros"],
};

// Dias de espera por defecto antes de poder comprar algo personal.
export const DIAS_ESPERA_PERSONAL = 7;

const rolDe = (a: Ambito) => (a === "personal" ? "administrador" : "oficina");

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export type ItemInput = {
  nombre: string;
  categoria: string;
  necesidad?: string | null;
  estado?: EstadoItem;
  esperaHasta?: string | null;
  notas?: string | null;
};

function limpiar(i: ItemInput) {
  const nombre = i.nombre.trim();
  if (!nombre) throw new Error("Falta el nombre de lo que necesitas.");
  return {
    nombre,
    categoria: i.categoria.trim() || "Sin categoría",
    necesidad: i.necesidad?.trim() || null,
    notas: i.notas?.trim() || null,
  };
}

async function itemOError(id: string) {
  const [it] = await db.select().from(listaCompras).where(eq(listaCompras.id, id)).limit(1);
  if (!it) throw new Error("Ese ítem ya no existe.");
  await requireRol(rolDe(it.ambito as Ambito));
  return it;
}

export async function listarItems(ambito: Ambito) {
  await requireRol(rolDe(ambito));
  const items = await db
    .select()
    .from(listaCompras)
    .where(eq(listaCompras.ambito, ambito))
    .orderBy(asc(listaCompras.categoria), desc(listaCompras.createdAt));
  const opciones = items.length
    ? await db
        .select()
        .from(listaComprasOpciones)
        .where(inArray(listaComprasOpciones.itemId, items.map((i) => i.id)))
        .orderBy(asc(listaComprasOpciones.precio))
    : [];
  return items.map((it) => {
    const ops = opciones.filter((o) => o.itemId === it.id);
    const elegida = ops.find((o) => o.id === it.opcionElegidaId);
    // Precio de referencia: la opcion elegida o, si no hay, la mas barata.
    const referencia = elegida ?? ops.find((o) => o.precio != null) ?? null;
    return { ...it, opciones: ops, referencia, elegida: elegida ?? null };
  });
}

export async function obtenerItem(id: string) {
  const it = await itemOError(id).catch(() => null);
  if (!it) return null;
  const opciones = await db
    .select()
    .from(listaComprasOpciones)
    .where(eq(listaComprasOpciones.itemId, id))
    .orderBy(asc(listaComprasOpciones.precio));
  return { ...it, opciones };
}

export async function categoriasEnUso(ambito: Ambito) {
  await requireRol(rolDe(ambito));
  const filas = await db
    .selectDistinct({ categoria: listaCompras.categoria })
    .from(listaCompras)
    .where(eq(listaCompras.ambito, ambito));
  const usadas = filas.map((f) => f.categoria);
  return [...new Set([...CATEGORIAS_SUGERIDAS[ambito], ...usadas])].sort((a, b) => a.localeCompare(b, "es"));
}

export async function crearItem(ambito: Ambito, input: ItemInput) {
  const session = await requireRol(rolDe(ambito));
  const esperaHasta =
    input.esperaHasta !== undefined
      ? input.esperaHasta || null
      : ambito === "personal"
        ? sumarDias(hoyEnChile(), DIAS_ESPERA_PERSONAL)
        : null;
  const [fila] = await db
    .insert(listaCompras)
    .values({ ...limpiar(input), ambito, esperaHasta, createdBy: session.userId })
    .returning();
  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_item_lista_compras",
    entidad: "lista_compras",
    entidadId: fila.id,
    detalle: { nombre: fila.nombre, ambito },
  });
  return fila;
}

export async function actualizarItem(id: string, input: ItemInput) {
  const session = await requireRol("oficina");
  const it = await itemOError(id);
  await db
    .update(listaCompras)
    .set({
      ...limpiar(input),
      estado: input.estado ?? it.estado,
      esperaHasta: input.esperaHasta || null,
      updatedAt: new Date(),
    })
    .where(eq(listaCompras.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_item_lista_compras",
    entidad: "lista_compras",
    entidadId: id,
  });
}

export async function agregarOpcion(
  itemId: string,
  input: { proveedor: string; precio?: number | null; enlace?: string | null; nota?: string | null },
) {
  const session = await requireRol("oficina");
  const it = await itemOError(itemId);
  const proveedor = input.proveedor.trim();
  if (!proveedor) throw new Error("Falta dónde se compra (proveedor o tienda).");
  if (input.precio != null && input.precio < 0) throw new Error("El precio no puede ser negativo.");
  await db.insert(listaComprasOpciones).values({
    itemId,
    proveedor,
    precio: input.precio ?? null,
    enlace: input.enlace?.trim() || null,
    nota: input.nota?.trim() || null,
  });
  // Al sumar la primera opcion, la necesidad pasa a "investigando".
  if (it.estado === "necesidad") {
    await db.update(listaCompras).set({ estado: "investigando", updatedAt: new Date() }).where(eq(listaCompras.id, itemId));
  }
  await registrarAuditoria({
    profileId: session.userId,
    accion: "agregar_opcion_lista_compras",
    entidad: "lista_compras",
    entidadId: itemId,
    detalle: { proveedor },
  });
}

export async function quitarOpcion(itemId: string, opcionId: string) {
  await itemOError(itemId);
  await db.delete(listaComprasOpciones).where(eq(listaComprasOpciones.id, opcionId));
  const [it] = await db.select().from(listaCompras).where(eq(listaCompras.id, itemId)).limit(1);
  if (it?.opcionElegidaId === opcionId) {
    await db
      .update(listaCompras)
      .set({ opcionElegidaId: null, estado: it.estado === "decidido" ? "investigando" : it.estado, updatedAt: new Date() })
      .where(eq(listaCompras.id, itemId));
  }
}

export async function elegirOpcion(itemId: string, opcionId: string) {
  const session = await requireRol("oficina");
  await itemOError(itemId);
  const [op] = await db.select().from(listaComprasOpciones).where(eq(listaComprasOpciones.id, opcionId)).limit(1);
  if (!op || op.itemId !== itemId) throw new Error("Esa opción ya no existe.");
  await db
    .update(listaCompras)
    .set({ opcionElegidaId: opcionId, estado: "decidido", updatedAt: new Date() })
    .where(eq(listaCompras.id, itemId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "elegir_opcion_lista_compras",
    entidad: "lista_compras",
    entidadId: itemId,
    detalle: { proveedor: op.proveedor },
  });
}

export type GastoInput = {
  categoriaMovimientoId: string;
  tipoDocumento: "factura" | "boleta" | "sin_documento";
  tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
  // Solo negocio: el trabajo al que va, o null si es gasto del taller.
  cotizacionId: string | null;
};

// Categorias de egreso y trabajos entre los que se puede repartir el gasto.
export async function opcionesDeGasto(ambito: Ambito) {
  await requireRol(rolDe(ambito));
  const cats = await db
    .select()
    .from(categoriasMovimiento)
    .where(and(eq(categoriasMovimiento.tipo, "egreso"), eq(categoriasMovimiento.activo, true)))
    .orderBy(asc(categoriasMovimiento.orden));
  const categorias = cats
    .filter((c) => esCategoriaPersonal(c.nombre) === (ambito === "personal"))
    .map((c) => ({ id: c.id, nombre: c.nombre.replace(/^personal:\s*/i, "") }));
  const trabajos =
    ambito === "negocio"
      ? await db
          .select({ id: cotizaciones.id, numero: cotizaciones.numero, cliente: clientes.nombre })
          .from(cotizaciones)
          .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
          .orderBy(desc(cotizaciones.anio), desc(cotizaciones.correlativo))
      : [];
  return { categorias, trabajos };
}

// Marca como comprado. Con "gasto", ademas lo anota como egreso en la
// contabilidad (del negocio o personal, segun el ambito del item).
export async function marcarComprado(itemId: string, precioPagado: number | null, gasto?: GastoInput | null) {
  const session = await requireRol("oficina");
  const it = await itemOError(itemId);
  if (precioPagado != null && precioPagado < 0) throw new Error("El precio no puede ser negativo.");
  if (it.movimientoId) throw new Error("Esto ya está anotado como gasto.");

  let movimientoId: string | null = null;
  const fecha = hoyEnChile();

  if (gasto) {
    if (!precioPagado || precioPagado <= 0) throw new Error("Para anotarlo como gasto, escribe cuánto pagaste.");
    const ambito = it.ambito as Ambito;
    const [cat] = await db
      .select()
      .from(categoriasMovimiento)
      .where(eq(categoriasMovimiento.id, gasto.categoriaMovimientoId))
      .limit(1);
    if (!cat || cat.tipo !== "egreso" || esCategoriaPersonal(cat.nombre) !== (ambito === "personal")) {
      throw new Error("Esa categoría no corresponde a este tipo de gasto.");
    }
    if (ambito === "negocio" && gasto.cotizacionId) {
      const [c] = await db.select({ id: cotizaciones.id }).from(cotizaciones).where(eq(cotizaciones.id, gasto.cotizacionId)).limit(1);
      if (!c) throw new Error("Ese trabajo ya no existe.");
    }
    // Con factura se anota el neto; con boleta o sin documento, lo pagado.
    // Lo personal nunca lleva documento (no entra al F29).
    const tipoDocumento = ambito === "personal" ? "sin_documento" : gasto.tipoDocumento;
    const ivaPct = Number((await obtenerConfiguracion()).ivaPct);
    const valor = tipoDocumento === "factura" ? Math.round(precioPagado / (1 + ivaPct / 100)) : Math.round(precioPagado);
    const [elegida] = it.opcionElegidaId
      ? await db.select().from(listaComprasOpciones).where(eq(listaComprasOpciones.id, it.opcionElegidaId)).limit(1)
      : [];
    const [mov] = await db
      .insert(movimientos)
      .values({
        tipo: "egreso",
        ambito,
        fecha,
        concepto: it.nombre,
        clienteProveedor: elegida?.proveedor ?? null,
        categoriaMovimientoId: gasto.categoriaMovimientoId,
        tipoDocumento,
        valor: String(valor),
        tipoPago: gasto.tipoPago,
        origen: "manual",
        cotizacionId: ambito === "negocio" ? gasto.cotizacionId : null,
        esTaller: ambito === "negocio" && !gasto.cotizacionId,
        createdBy: session.userId,
      })
      .returning();
    movimientoId = mov.id;
  }

  await db
    .update(listaCompras)
    .set({ estado: "comprado", precioPagado, fechaCompra: fecha, movimientoId, updatedAt: new Date() })
    .where(eq(listaCompras.id, itemId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "comprar_item_lista_compras",
    entidad: "lista_compras",
    entidadId: itemId,
    detalle: { nombre: it.nombre, precioPagado, anotadoComoGasto: !!movimientoId },
  });
}

export async function cambiarEstadoItem(itemId: string, estado: EstadoItem) {
  const session = await requireRol("oficina");
  const it = await itemOError(itemId);
  // Si estaba comprado y se anoto como gasto, al devolverlo a la lista ese
  // gasto se borra: ya no es una compra hecha.
  const reabre = it.estado === "comprado" && estado !== "comprado";
  if (reabre && it.movimientoId) await db.delete(movimientos).where(eq(movimientos.id, it.movimientoId));
  await db
    .update(listaCompras)
    .set({ estado, updatedAt: new Date(), ...(reabre ? { movimientoId: null, precioPagado: null, fechaCompra: null } : {}) })
    .where(eq(listaCompras.id, itemId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "estado_item_lista_compras",
    entidad: "lista_compras",
    entidadId: itemId,
    detalle: { estado },
  });
}

export async function eliminarItem(itemId: string) {
  const session = await requireRol("oficina");
  const it = await itemOError(itemId);
  await db.delete(listaCompras).where(eq(listaCompras.id, itemId));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_item_lista_compras",
    entidad: "lista_compras",
    entidadId: itemId,
    detalle: { nombre: it.nombre },
  });
}
