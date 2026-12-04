import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  compraAsignaciones,
  compraLineas,
  compras,
  cotizacionExtras,
  cotizaciones,
  inventarioItems,
  movimientos,
  proveedores,
} from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { hoyEnChile } from "@/lib/fechas";
import { categoriaPorMaterial } from "@/lib/cotizaciones/egresos-compras";
import { reglasPorDefecto } from "@/lib/services/cotizaciones";

// Compra completa: se anota la factura o boleta entera (con su IVA completo,
// que es lo que cuenta para el F29 y para la plata que salió de la cuenta) y
// cada línea se reparte entre trabajos, inventario (remanente) o taller. El
// costo real de cada trabajo es solo su parte; lo que sobra queda en el
// inventario para próximos proyectos.

export type DestinoLinea = {
  tipo: "cotizacion" | "inventario" | "taller";
  cotizacionId?: string | null;
  // Cuánto de la línea va ahí. Si la línea tiene un solo destino puede omitirse.
  cantidad?: number;
};

export type LineaCompraInput = {
  descripcion: string;
  unidad?: string | null;
  cantidad: number;
  // Lo que costó la línea completa, con IVA.
  totalConIva: number;
  destinos: DestinoLinea[];
};

export type CompraInput = {
  fecha: string;
  proveedorId?: string | null;
  proveedorNombre?: string | null;
  documento: "factura" | "boleta" | "sin_documento";
  numeroDocumento?: string | null;
  tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
  cuentaPagoId?: string | null;
  nota?: string | null;
  lineas: LineaCompraInput[];
};

const redondear = (n: number) => Math.round(n);

// Reparte el costo de una línea entre sus destinos según la cantidad; el último
// se lleva el resto para que la suma sea exacta.
export function repartirLinea(linea: LineaCompraInput) {
  const destinos = linea.destinos.length ? linea.destinos : [{ tipo: "taller" as const }];
  const unico = destinos.length === 1;
  const cantidades = destinos.map((d) => (d.cantidad ?? (unico ? linea.cantidad : NaN)));
  if (cantidades.some((c) => !Number.isFinite(c) || c <= 0)) {
    throw new Error(`En «${linea.descripcion}» falta decir cuánto va a cada destino.`);
  }
  const suma = cantidades.reduce((a, c) => a + c, 0);
  if (Math.abs(suma - linea.cantidad) > 0.001) {
    throw new Error(
      `En «${linea.descripcion}» compraste ${linea.cantidad} pero repartiste ${suma}. Tiene que sumar lo mismo.`,
    );
  }
  let acumulado = 0;
  return destinos.map((d, i) => {
    const costo = i === destinos.length - 1 ? linea.totalConIva - acumulado : redondear((linea.totalConIva * cantidades[i]) / linea.cantidad);
    acumulado += costo;
    return { destino: d, cantidad: cantidades[i], costoConIva: costo };
  });
}

function validar(input: CompraInput) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fecha)) throw new Error("La fecha de la compra tiene que ser AAAA-MM-DD.");
  if (input.lineas.length === 0) throw new Error("La compra no tiene líneas.");
  for (const l of input.lineas) {
    if (!l.descripcion.trim()) throw new Error("Una línea no tiene descripción.");
    if (!(l.cantidad > 0)) throw new Error(`La cantidad de «${l.descripcion}» tiene que ser mayor que cero.`);
    if (!(l.totalConIva > 0)) throw new Error(`El total de «${l.descripcion}» tiene que ser mayor que cero.`);
    for (const d of l.destinos) {
      if (d.tipo === "cotizacion" && !d.cotizacionId) throw new Error(`En «${l.descripcion}» falta la cotización.`);
    }
  }
}

export async function registrarCompra(input: CompraInput) {
  const session = await requireRol("administrador");
  validar(input);
  const { ivaPct } = await reglasPorDefecto();
  const total = input.lineas.reduce((a, l) => a + l.totalConIva, 0);
  const repartos = input.lineas.map((l) => ({ linea: l, partes: repartirLinea(l) }));

  const cats = await db.select().from(categoriasMovimiento).where(eq(categoriasMovimiento.tipo, "egreso"));
  const idCategoria = (nombre: string) =>
    (cats.find((c) => c.nombre === nombre) ?? cats.find((c) => c.nombre === "Otros gastos del negocio"))?.id;

  const cotIds = [...new Set(repartos.flatMap((r) => r.partes.map((p) => p.destino.cotizacionId).filter((x): x is string => !!x)))];
  const cots = cotIds.length ? await db.select().from(cotizaciones).where(inArray(cotizaciones.id, cotIds)) : [];
  for (const id of cotIds) if (!cots.some((c) => c.id === id)) throw new Error("Una de las cotizaciones ya no existe.");

  let proveedorNombre = input.proveedorNombre?.trim() || null;
  if (input.proveedorId) {
    const [p] = await db.select().from(proveedores).where(eq(proveedores.id, input.proveedorId)).limit(1);
    if (!p) throw new Error("No encontré ese proveedor.");
    proveedorNombre = p.nombre;
  }

  const compraId = await db.transaction(async (tx) => {
    const [c] = await tx
      .insert(compras)
      .values({
        fecha: input.fecha,
        proveedorId: input.proveedorId || null,
        proveedorNombre,
        documento: input.documento,
        numeroDocumento: input.numeroDocumento?.trim() || null,
        totalConIva: String(total),
        tipoPago: input.tipoPago,
        cuentaPagoId: input.cuentaPagoId || null,
        nota: input.nota?.trim() || null,
        createdBy: session.userId,
      })
      .returning({ id: compras.id });

    // Grupos de plata: un egreso por trabajo, uno por inventario y uno por taller.
    type Grupo = { clave: string; cotizacionId: string | null; esTaller: boolean; etiqueta: string; costo: number; mayor: { costo: number; texto: string } };
    const grupos = new Map<string, Grupo>();

    let orden = 0;
    for (const { linea, partes } of repartos) {
      const [l] = await tx
        .insert(compraLineas)
        .values({
          compraId: c.id,
          orden: orden++,
          descripcion: linea.descripcion.trim(),
          unidad: linea.unidad?.trim() || null,
          cantidad: String(linea.cantidad),
          totalConIva: String(linea.totalConIva),
        })
        .returning({ id: compraLineas.id });

      for (const p of partes) {
        await tx.insert(compraAsignaciones).values({
          lineaId: l.id,
          destino: p.destino.tipo,
          cotizacionId: p.destino.tipo === "cotizacion" ? p.destino.cotizacionId! : null,
          cantidad: String(p.cantidad),
          costoConIva: String(p.costoConIva),
        });

        const cot = p.destino.tipo === "cotizacion" ? cots.find((x) => x.id === p.destino.cotizacionId)! : null;
        const clave = cot ? `cot:${cot.id}` : p.destino.tipo;
        const g =
          grupos.get(clave) ??
          ({
            clave,
            cotizacionId: cot?.id ?? null,
            esTaller: !cot,
            etiqueta: cot ? cot.numero : p.destino.tipo === "inventario" ? "inventario (remanente)" : "taller",
            costo: 0,
            mayor: { costo: -1, texto: "" },
          } satisfies Grupo);
        g.costo += p.costoConIva;
        if (p.costoConIva > g.mayor.costo) g.mayor = { costo: p.costoConIva, texto: linea.descripcion };
        grupos.set(clave, g);

        if (cot) {
          // Costo real del trabajo: solo su parte (el egreso ya lo crea la compra).
          await tx.insert(cotizacionExtras).values({
            cotizacionId: cot.id,
            descripcion: `${linea.descripcion.trim()} — ${formatoCantidad(p.cantidad, linea.unidad)}${proveedorNombre ? ` (${proveedorNombre})` : ""}`,
            proveedorCompraId: input.proveedorId || null,
            cuentaPagoId: input.cuentaPagoId || null,
            fechaCompra: input.fecha,
            tipoPago: input.tipoPago,
            precioReal: String(p.costoConIva),
            precioRealEsNeto: false,
            compraConFactura: input.documento === "factura" ? true : input.documento === "boleta" ? false : null,
            nota: linea.cantidad !== p.cantidad ? `Parte de una compra de ${formatoCantidad(linea.cantidad, linea.unidad)}.` : null,
            origen: "compra",
            origenId: c.id,
          });
        }
        if (p.destino.tipo === "inventario") {
          await tx.insert(inventarioItems).values({
            descripcion: linea.descripcion.trim(),
            unidad: linea.unidad?.trim() || null,
            cantidadInicial: String(p.cantidad),
            cantidad: String(p.cantidad),
            costoUnitarioConIva: String(p.costoConIva / p.cantidad),
            compraId: c.id,
            nota: `Sobró de la compra ${proveedorNombre ?? ""} ${input.numeroDocumento ?? ""} del ${input.fecha}`.replace(/\s{2,}/g, " ").trim(),
          });
        }
      }
    }

    for (const g of grupos.values()) {
      const valor = input.documento === "factura" ? redondear(g.costo / (1 + ivaPct / 100)) : redondear(g.costo);
      const categoriaId = idCategoria(categoriaPorMaterial(g.mayor.texto, false));
      if (!categoriaId) throw new Error("Faltan las categorías de egreso.");
      await tx.insert(movimientos).values({
        tipo: "egreso",
        ambito: "negocio",
        fecha: input.fecha,
        concepto: `Compra ${proveedorNombre ?? ""}${input.numeroDocumento ? ` ${input.numeroDocumento}` : ""} — ${g.etiqueta}`.replace(/\s{2,}/g, " "),
        clienteProveedor: proveedorNombre,
        categoriaMovimientoId: categoriaId,
        documento: input.numeroDocumento?.trim() || null,
        tipoDocumento: input.documento,
        valor: String(valor),
        tipoPago: input.tipoPago,
        origen: "compra",
        origenId: c.id,
        cotizacionId: g.cotizacionId,
        esTaller: g.esTaller,
        cuentaPersonalId: input.cuentaPagoId || null,
        createdBy: session.userId,
      });
    }

    for (const id of cotIds) await tx.update(cotizaciones).set({ updatedAt: new Date() }).where(eq(cotizaciones.id, id));
    return c.id;
  });

  await registrarAuditoria({
    profileId: session.userId,
    accion: "registrar_compra",
    entidad: "compras",
    entidadId: compraId,
    detalle: { proveedor: proveedorNombre, total, lineas: input.lineas.length },
  });
  return { id: compraId, total, proveedor: proveedorNombre };
}

export function formatoCantidad(cantidad: number, unidad?: string | null) {
  const n = Number.isInteger(cantidad) ? String(cantidad) : cantidad.toLocaleString("es-CL", { maximumFractionDigits: 3 });
  return `${n}${unidad ? ` ${unidad}` : ""}`;
}

export async function listarCompras() {
  await requireRol("administrador");
  return db.select().from(compras).orderBy(desc(compras.fecha), desc(compras.createdAt)).limit(200);
}

export async function obtenerCompra(id: string) {
  await requireRol("administrador");
  const [c] = await db.select().from(compras).where(eq(compras.id, id)).limit(1);
  if (!c) return null;
  const lineas = await db.select().from(compraLineas).where(eq(compraLineas.compraId, id)).orderBy(asc(compraLineas.orden));
  const asig = lineas.length
    ? await db
        .select({ a: compraAsignaciones, numero: cotizaciones.numero })
        .from(compraAsignaciones)
        .leftJoin(cotizaciones, eq(cotizaciones.id, compraAsignaciones.cotizacionId))
        .where(inArray(compraAsignaciones.lineaId, lineas.map((l) => l.id)))
    : [];
  return {
    compra: c,
    lineas: lineas.map((l) => ({
      ...l,
      asignaciones: asig.filter((x) => x.a.lineaId === l.id).map((x) => ({ ...x.a, numero: x.numero })),
    })),
  };
}

// Deshace una compra: su egreso, su costo en los trabajos y lo que dejó en el
// inventario (si ya se usó algo de ese inventario, hay que corregirlo antes).
export async function anularCompra(id: string) {
  const session = await requireRol("administrador");
  const inv = await db.select().from(inventarioItems).where(eq(inventarioItems.compraId, id));
  if (inv.some((i) => Number(i.cantidad) < Number(i.cantidadInicial) - 0.0005)) {
    throw new Error("Ya se usó parte del remanente de esta compra en un trabajo: devuélvelo al inventario antes de anularla.");
  }
  const afectadas = await db
    .select({ id: cotizacionExtras.cotizacionId })
    .from(cotizacionExtras)
    .where(and(eq(cotizacionExtras.origen, "compra"), eq(cotizacionExtras.origenId, id)));
  await db.transaction(async (tx) => {
    await tx.delete(movimientos).where(and(eq(movimientos.origen, "compra"), eq(movimientos.origenId, id)));
    await tx.delete(cotizacionExtras).where(and(eq(cotizacionExtras.origen, "compra"), eq(cotizacionExtras.origenId, id)));
    await tx.delete(inventarioItems).where(eq(inventarioItems.compraId, id));
    await tx.delete(compras).where(eq(compras.id, id));
    for (const a of new Set(afectadas.map((x) => x.id))) {
      await tx.update(cotizaciones).set({ updatedAt: new Date() }).where(eq(cotizaciones.id, a));
    }
  });
  await registrarAuditoria({ profileId: session.userId, accion: "anular_compra", entidad: "compras", entidadId: id, detalle: {} });
}

// Cambia la fecha o la cuenta de pago de una compra (y de su egreso).
export async function editarCompra(id: string, cambios: { fecha?: string; cuentaPagoId?: string | null }) {
  const session = await requireRol("administrador");
  const [c] = await db.select().from(compras).where(eq(compras.id, id)).limit(1);
  if (!c) throw new Error("No encontré esa compra.");
  if (cambios.fecha !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(cambios.fecha)) throw new Error("La fecha tiene que ser AAAA-MM-DD.");
  await db.transaction(async (tx) => {
    await tx
      .update(compras)
      .set({
        ...(cambios.fecha ? { fecha: cambios.fecha } : {}),
        ...(cambios.cuentaPagoId !== undefined ? { cuentaPagoId: cambios.cuentaPagoId } : {}),
      })
      .where(eq(compras.id, id));
    await tx
      .update(movimientos)
      .set({
        ...(cambios.fecha ? { fecha: cambios.fecha } : {}),
        ...(cambios.cuentaPagoId !== undefined ? { cuentaPersonalId: cambios.cuentaPagoId } : {}),
      })
      .where(and(eq(movimientos.origen, "compra"), eq(movimientos.origenId, id)));
    await tx
      .update(cotizacionExtras)
      .set({
        ...(cambios.fecha ? { fechaCompra: cambios.fecha } : {}),
        ...(cambios.cuentaPagoId !== undefined ? { cuentaPagoId: cambios.cuentaPagoId } : {}),
      })
      .where(and(eq(cotizacionExtras.origen, "compra"), eq(cotizacionExtras.origenId, id)));
  });
  await registrarAuditoria({ profileId: session.userId, accion: "editar_compra", entidad: "compras", entidadId: id, detalle: cambios });
}

// ---- Inventario ----------------------------------------------------------

export async function listarInventario() {
  await requireRol("administrador");
  return db.select().from(inventarioItems).orderBy(asc(inventarioItems.descripcion));
}

// Pasa una parte del remanente a un trabajo: baja el inventario y suma su costo
// (lo que costó cuando se compró) al gasto real del trabajo. No crea un egreso
// nuevo: la plata ya salió cuando se hizo la compra.
export async function usarInventario(itemId: string, cotizacionId: string, cantidad: number) {
  const session = await requireRol("administrador");
  if (!(cantidad > 0)) throw new Error("La cantidad tiene que ser mayor que cero.");
  const [it] = await db.select().from(inventarioItems).where(eq(inventarioItems.id, itemId)).limit(1);
  if (!it) throw new Error("No encontré ese material en el inventario.");
  if (cantidad > Number(it.cantidad) + 0.0005) {
    throw new Error(`Solo quedan ${formatoCantidad(Number(it.cantidad), it.unidad)} de «${it.descripcion}».`);
  }
  const [cot] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, cotizacionId)).limit(1);
  if (!cot) throw new Error("No encontré esa cotización.");
  const costo = redondear(cantidad * Number(it.costoUnitarioConIva));
  await db.transaction(async (tx) => {
    await tx
      .update(inventarioItems)
      .set({ cantidad: String(Math.max(0, Number(it.cantidad) - cantidad)), updatedAt: new Date() })
      .where(eq(inventarioItems.id, itemId));
    await tx.insert(cotizacionExtras).values({
      cotizacionId,
      descripcion: `${it.descripcion} — ${formatoCantidad(cantidad, it.unidad)} (del inventario)`,
      fechaCompra: hoyEnChile(),
      precioReal: String(costo),
      precioRealEsNeto: false,
      compraConFactura: null,
      nota: "Sacado del inventario: ya estaba pagado.",
      origen: "inventario",
      origenId: itemId,
    });
    await tx.update(cotizaciones).set({ updatedAt: new Date() }).where(eq(cotizaciones.id, cotizacionId));
  });
  await registrarAuditoria({
    profileId: session.userId,
    accion: "usar_inventario",
    entidad: "inventario_items",
    entidadId: itemId,
    detalle: { cotizacion: cot.numero, cantidad },
  });
  return { descripcion: it.descripcion, unidad: it.unidad, numero: cot.numero, costo };
}

export async function descartarInventario(itemId: string) {
  const session = await requireRol("administrador");
  const [it] = await db.delete(inventarioItems).where(eq(inventarioItems.id, itemId)).returning();
  if (!it) throw new Error("Ese material ya no está en el inventario.");
  await registrarAuditoria({ profileId: session.userId, accion: "descartar_inventario", entidad: "inventario_items", entidadId: itemId, detalle: { descripcion: it.descripcion } });
  return it;
}
