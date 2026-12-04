// Cada material marcado como comprado en una cotizacion se anota solo como
// egreso del negocio, asociado a ese trabajo (origen "compra_trabajo").
//
// Sin "server-only" a proposito: tambien lo usa el script que importa las
// cotizaciones desde los Excel. Recibe la conexion (o transaccion) de quien
// lo llama.
import { and, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  categoriasMovimiento,
  cotizacionExtras,
  cotizacionItems,
  cotizaciones,
  movimientos,
  proveedores,
} from "../db/schema";
import { hoyEnChile } from "../fechas";

// Cualquier conexion de Drizzle: la normal o la de una transaccion.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ejecutor = PgDatabase<PgQueryResultHKT, any>;

// Categoria de egreso segun lo que se compro (nombres de las categorias
// sembradas). Lo que no calza va a "Otros gastos del negocio".
export function categoriaPorMaterial(material: string, esFlete: boolean): string {
  if (esFlete) return "Fletes y despachos";
  const m = material.toLowerCase();
  if (/panel|m[oó]dulo fotovoltaico|inversor|microinversor|bater[ií]a|regulador|controlador de carga|mc4|string/.test(m)) {
    return "Equipos fotovoltaicos";
  }
  if (/perfil|acero|tubo|angulo|ángulo|fierro|soldadura|electrodo/.test(m)) {
    return "Acero y perfiles";
  }
  if (/cable|conductor|enchufe|interruptor|canaleta|tuber[ií]a|conduit|automatico|automático|diferencial|ampolleta|led|tablero|térmico|termico|caja|barra|tierra|protecci[oó]n/.test(m)) {
    return "Material electrico";
  }
  if (/tornillo|perno|tarugo|abrazadera|soporte|riel|fijaci[oó]n|anclaje|grampa|clamp/.test(m)) {
    return "Fijaciones y estructura";
  }
  return "Otros gastos del negocio";
}

// Deja los egresos de una cotizacion iguales a lo que dice su costeo:
//  - comprado con precio real  -> existe el egreso (se crea o se actualiza)
//  - no comprado / sin precio  -> no existe (se borra si estaba)
// El egreso no se edita a mano (ver egresos/[id]): fecha, forma de pago, monto
// y documento salen de la fila del costeo. Solo la categoria se fija al crearlo.
export async function sincronizarEgresosCompras(
  tx: Ejecutor,
  cotizacionId: string,
  userId: string | null,
) {
  const [cot] = await tx.select().from(cotizaciones).where(eq(cotizaciones.id, cotizacionId)).limit(1);
  if (!cot) return;

  const items = await tx
    .select({ item: cotizacionItems, proveedorNombre: proveedores.nombre })
    .from(cotizacionItems)
    // El egreso va a nombre de donde se compro de verdad (si se anoto), si no del proveedor cotizado.
    .leftJoin(
      proveedores,
      eq(proveedores.id, sql`coalesce(${cotizacionItems.proveedorCompraId}, ${cotizacionItems.proveedorId})`),
    )
    .where(eq(cotizacionItems.cotizacionId, cotizacionId));

  const categorias = await tx
    .select()
    .from(categoriasMovimiento)
    .where(eq(categoriasMovimiento.tipo, "egreso"));
  const idCategoria = (nombre: string) =>
    (categorias.find((c) => c.nombre === nombre) ?? categorias.find((c) => c.nombre === "Otros gastos del negocio"))?.id;

  const existentes = await tx
    .select()
    .from(movimientos)
    .where(and(eq(movimientos.cotizacionId, cotizacionId), eq(movimientos.origen, "compra_trabajo")));

  const vigentes = new Set<string>();
  for (const { item, proveedorNombre } of items) {
    const precio = item.precioReal === null ? 0 : Number(item.precioReal);
    if (!item.comprado || precio <= 0) continue;
    vigentes.add(item.id);

    // Con factura se anota el neto (el IVA se recupera); con boleta o sin
    // documento, lo que se pago.
    const tipoDocumento =
      item.compraConFactura === true ? "factura" : item.compraConFactura === false ? "boleta" : "sin_documento";
    const valor =
      tipoDocumento === "factura" ? Math.round(precio / (1 + Number(cot.ivaPct) / 100)) : Math.round(precio);
    const concepto = `${item.material} — ${cot.numero}`;

    const existente = existentes.find((e) => e.origenId === item.id);
    if (existente) {
      await tx
        .update(movimientos)
        .set({
          concepto,
          clienteProveedor: proveedorNombre ?? null,
          tipoDocumento,
          valor: String(valor),
          fecha: item.fechaCompra ?? existente.fecha,
          tipoPago: item.tipoPago ?? existente.tipoPago,
          // Solo se pisa si se eligió una cuenta: lo asignado a mano se respeta.
          ...(item.cuentaPagoId ? { cuentaPersonalId: item.cuentaPagoId } : {}),
        })
        .where(eq(movimientos.id, existente.id));
      continue;
    }

    const fecha = item.fechaCompra ?? hoyEnChile();
    const categoriaId = idCategoria(categoriaPorMaterial(item.material, item.esFlete));
    if (!categoriaId) throw new Error("Faltan las categorias de egreso: no se pudo anotar la compra.");
    await tx.insert(movimientos).values({
      tipo: "egreso",
      ambito: "negocio",
      fecha,
      concepto,
      clienteProveedor: proveedorNombre ?? null,
      categoriaMovimientoId: categoriaId,
      tipoDocumento,
      valor: String(valor),
      tipoPago: item.tipoPago ?? "transferencia",
      origen: "compra_trabajo",
      origenId: item.id,
      cuentaPersonalId: item.cuentaPagoId ?? null,
      cotizacionId,
      createdBy: userId,
    });
    if (!item.fechaCompra) {
      await tx.update(cotizacionItems).set({ fechaCompra: fecha }).where(eq(cotizacionItems.id, item.id));
    }
  }

  // Los gastos extra (fuera de lo cotizado) también son un egreso del trabajo.
  const extras = await tx
    .select({ extra: cotizacionExtras, proveedorNombre: proveedores.nombre })
    .from(cotizacionExtras)
    .leftJoin(proveedores, eq(proveedores.id, cotizacionExtras.proveedorCompraId))
    .where(eq(cotizacionExtras.cotizacionId, cotizacionId));
  for (const { extra, proveedorNombre } of extras) {
    const precio = Number(extra.precioReal);
    if (precio <= 0) continue;
    // Los que vienen de una compra completa o del inventario no generan egreso aquí.
    if (extra.origen) continue;
    vigentes.add(extra.id);
    const tipoDocumento =
      extra.compraConFactura === true ? "factura" : extra.compraConFactura === false ? "boleta" : "sin_documento";
    const valor =
      tipoDocumento === "factura" ? Math.round(precio / (1 + Number(cot.ivaPct) / 100)) : Math.round(precio);
    const concepto = `${extra.descripcion} (extra) — ${cot.numero}`;

    const existente = existentes.find((e) => e.origenId === extra.id);
    if (existente) {
      await tx
        .update(movimientos)
        .set({
          concepto,
          clienteProveedor: proveedorNombre ?? null,
          tipoDocumento,
          valor: String(valor),
          fecha: extra.fechaCompra ?? existente.fecha,
          tipoPago: extra.tipoPago ?? existente.tipoPago,
          ...(extra.cuentaPagoId ? { cuentaPersonalId: extra.cuentaPagoId } : {}),
        })
        .where(eq(movimientos.id, existente.id));
      continue;
    }
    const categoriaId = idCategoria(categoriaPorMaterial(extra.descripcion, false));
    if (!categoriaId) throw new Error("Faltan las categorias de egreso: no se pudo anotar la compra.");
    const fecha = extra.fechaCompra ?? hoyEnChile();
    await tx.insert(movimientos).values({
      tipo: "egreso",
      ambito: "negocio",
      fecha,
      concepto,
      clienteProveedor: proveedorNombre ?? null,
      categoriaMovimientoId: categoriaId,
      tipoDocumento,
      valor: String(valor),
      tipoPago: extra.tipoPago ?? "transferencia",
      origen: "compra_trabajo",
      origenId: extra.id,
      cuentaPersonalId: extra.cuentaPagoId ?? null,
      cotizacionId,
      createdBy: userId,
    });
  }

  for (const e of existentes) {
    if (!e.origenId || !vigentes.has(e.origenId)) {
      await tx.delete(movimientos).where(eq(movimientos.id, e.id));
    }
  }
}

// Al borrar una cotizacion, sus egresos de compras se van con ella.
export async function borrarEgresosDeCotizacion(tx: Ejecutor, cotizacionId: string) {
  await tx
    .delete(movimientos)
    .where(and(eq(movimientos.cotizacionId, cotizacionId), eq(movimientos.origen, "compra_trabajo")));
}
