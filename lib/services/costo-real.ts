import "server-only";
import { eq } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { cotizacionExtras, cotizacionItems, cotizaciones } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { hoyEnChile } from "@/lib/fechas";
import { sincronizarEgresosCompras } from "@/lib/cotizaciones/egresos-compras";

// Lo que pasa de verdad en la compra y la obra, aparte de lo cotizado: gastos
// extra, notas de construcción y lo real de cada material. Nada de esto cambia
// lo que ve el cliente ni el precio.

type TipoPago = "efectivo" | "transferencia" | "tarjeta" | "cheque";

export type ExtraInput = {
  descripcion: string;
  // Lo que se pagó; con IVA salvo que esNeto.
  precio: number;
  esNeto: boolean;
  proveedorCompraId?: string | null;
  cuentaPagoId?: string | null;
  fechaCompra?: string | null;
  tipoPago?: TipoPago | null;
  compraConFactura?: boolean | null;
  nota?: string | null;
};

async function ivaDe(cotizacionId: string) {
  const [c] = await db.select({ iva: cotizaciones.ivaPct }).from(cotizaciones).where(eq(cotizaciones.id, cotizacionId)).limit(1);
  if (!c) throw new Error("La cotización ya no existe.");
  return Number(c.iva);
}

// El dinero se guarda siempre CON IVA, como en los materiales.
const conIva = (precio: number, esNeto: boolean, ivaPct: number) => (esNeto ? Math.round(precio * (1 + ivaPct / 100)) : precio);

function valoresExtra(i: ExtraInput, ivaPct: number) {
  const descripcion = i.descripcion.trim();
  if (!descripcion) throw new Error("Falta decir qué fue el gasto.");
  if (!Number.isFinite(i.precio) || i.precio <= 0) throw new Error("El monto tiene que ser mayor que cero.");
  return {
    descripcion,
    proveedorCompraId: i.proveedorCompraId || null,
    cuentaPagoId: i.cuentaPagoId || null,
    fechaCompra: i.fechaCompra || hoyEnChile(),
    tipoPago: i.tipoPago || null,
    precioReal: String(conIva(i.precio, i.esNeto, ivaPct)),
    precioRealEsNeto: i.esNeto,
    compraConFactura: i.compraConFactura ?? null,
    nota: i.nota?.trim() || null,
  };
}

export async function guardarExtra(cotizacionId: string, input: ExtraInput, extraId?: string) {
  const session = await requireRol("oficina");
  const iva = await ivaDe(cotizacionId);
  const valores = valoresExtra(input, iva);
  const id = await db.transaction(async (tx) => {
    let id = extraId;
    if (id) {
      const [f] = await tx.update(cotizacionExtras).set(valores).where(eq(cotizacionExtras.id, id)).returning({ id: cotizacionExtras.id });
      if (!f) throw new Error("Ese gasto ya no existe.");
    } else {
      [{ id }] = await tx.insert(cotizacionExtras).values({ cotizacionId, ...valores }).returning({ id: cotizacionExtras.id });
    }
    await sincronizarEgresosCompras(tx, cotizacionId, session.userId);
    return id;
  });
  await registrarAuditoria({
    profileId: session.userId,
    accion: extraId ? "editar_extra_cotizacion" : "crear_extra_cotizacion",
    entidad: "cotizaciones",
    entidadId: cotizacionId,
    detalle: { descripcion: valores.descripcion },
  });
  return id;
}

export async function quitarExtra(extraId: string) {
  const session = await requireRol("oficina");
  const [e] = await db.select().from(cotizacionExtras).where(eq(cotizacionExtras.id, extraId)).limit(1);
  if (!e) return;
  await db.transaction(async (tx) => {
    await tx.delete(cotizacionExtras).where(eq(cotizacionExtras.id, extraId));
    await sincronizarEgresosCompras(tx, e.cotizacionId, session.userId);
  });
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_extra_cotizacion",
    entidad: "cotizaciones",
    entidadId: e.cotizacionId,
    detalle: { descripcion: e.descripcion },
  });
}

export async function guardarNotasObra(cotizacionId: string, texto: string) {
  const session = await requireRol("oficina");
  await db.update(cotizaciones).set({ notasObra: texto.trim() || null }).where(eq(cotizaciones.id, cotizacionId));
  await registrarAuditoria({ profileId: session.userId, accion: "notas_obra_cotizacion", entidad: "cotizaciones", entidadId: cotizacionId });
}

// Agrega una línea fechada a las notas de construcción (la usa Cowork).
export async function agregarNotaObra(cotizacionId: string, linea: string) {
  const session = await requireRol("oficina");
  const nota = linea.trim();
  if (!nota) throw new Error("La nota está vacía.");
  const [c] = await db.select({ notas: cotizaciones.notasObra }).from(cotizaciones).where(eq(cotizaciones.id, cotizacionId)).limit(1);
  if (!c) throw new Error("La cotización ya no existe.");
  const nueva = [c.notas?.trim(), `${hoyEnChile()}: ${nota}`].filter(Boolean).join("\n");
  // updated_at cambia para que una pantalla abierta no pise la nota al guardar.
  await db.update(cotizaciones).set({ notasObra: nueva, updatedAt: new Date() }).where(eq(cotizaciones.id, cotizacionId));
  await registrarAuditoria({ profileId: session.userId, accion: "notas_obra_cotizacion", entidad: "cotizaciones", entidadId: cotizacionId });
}

export type CompraItemInput = {
  materialReal?: string | null;
  cantidadReal?: number | null;
  notaReal?: string | null;
  // Si viene precio, el material queda como comprado.
  precio?: number | null;
  esNeto?: boolean;
  proveedorCompraId?: string | null;
  cuentaPagoId?: string | null;
  compraConFactura?: boolean | null;
  fechaCompra?: string | null;
  tipoPago?: TipoPago | null;
};

// Anota lo real de un material (qué se usó, cuánto, qué se pagó) sin tocar lo cotizado.
export async function anotarRealDeItem(itemId: string, input: CompraItemInput) {
  const session = await requireRol("oficina");
  const [item] = await db.select().from(cotizacionItems).where(eq(cotizacionItems.id, itemId)).limit(1);
  if (!item) throw new Error("No encontré ese material.");
  const iva = await ivaDe(item.cotizacionId);

  const cambios: Partial<typeof cotizacionItems.$inferInsert> = {};
  if (input.materialReal !== undefined) cambios.materialReal = input.materialReal?.trim() || null;
  if (input.cantidadReal !== undefined) cambios.cantidadReal = input.cantidadReal == null ? null : String(input.cantidadReal);
  if (input.notaReal !== undefined) cambios.notaReal = input.notaReal?.trim() || null;
  if (input.precio != null) {
    if (!Number.isFinite(input.precio) || input.precio <= 0) throw new Error("El precio tiene que ser mayor que cero.");
    const esNeto = !!input.esNeto;
    cambios.comprado = true;
    cambios.precioReal = String(conIva(input.precio, esNeto, iva));
    cambios.precioRealEsNeto = esNeto;
    cambios.fechaCompra = input.fechaCompra || item.fechaCompra || hoyEnChile();
    if (input.proveedorCompraId !== undefined) cambios.proveedorCompraId = input.proveedorCompraId || null;
    if (input.cuentaPagoId !== undefined) cambios.cuentaPagoId = input.cuentaPagoId || null;
    if (input.compraConFactura !== undefined) cambios.compraConFactura = input.compraConFactura;
    if (input.tipoPago !== undefined) cambios.tipoPago = input.tipoPago;
  }
  if (Object.keys(cambios).length === 0) throw new Error("No hay nada que anotar.");

  await db.transaction(async (tx) => {
    await tx.update(cotizacionItems).set(cambios).where(eq(cotizacionItems.id, itemId));
    await tx.update(cotizaciones).set({ updatedAt: new Date() }).where(eq(cotizaciones.id, item.cotizacionId));
    await sincronizarEgresosCompras(tx, item.cotizacionId, session.userId);
  });
  await registrarAuditoria({
    profileId: session.userId,
    accion: "anotar_real_material",
    entidad: "cotizaciones",
    entidadId: item.cotizacionId,
    detalle: { material: item.material },
  });
  return item.material;
}
