import "server-only";
import { and, asc, eq, ilike, inArray, ne, or, type SQL } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { cotizacionItems, cotizaciones, proveedores } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";

// Taller no debe ver proveedores en absoluto — administrador/oficina
// pueden leer y escribir por igual (Oficina tiene CRUD completo aca).
export async function listarProveedores() {
  await requireRol("oficina");
  return db
    .select()
    .from(proveedores)
    .where(eq(proveedores.activo, true))
    .orderBy(asc(proveedores.nombre));
}

// Para la pantalla de administracion: incluye inactivos tambien.
export async function listarProveedoresAdmin(filtros?: { texto?: string }) {
  await requireRol("oficina");

  const condiciones: SQL[] = [];
  if (filtros?.texto) {
    const like = `%${filtros.texto}%`;
    const cond = or(ilike(proveedores.nombre, like), ilike(proveedores.contacto, like));
    if (cond) condiciones.push(cond);
  }

  return db
    .select()
    .from(proveedores)
    .where(condiciones.length ? and(...condiciones) : undefined)
    .orderBy(asc(proveedores.nombre));
}

export async function obtenerProveedor(id: string) {
  await requireRol("oficina");
  const [row] = await db
    .select()
    .from(proveedores)
    .where(eq(proveedores.id, id))
    .limit(1);
  return row ?? null;
}

// Usado desde el formulario de producto (Fase 1): si el proveedor ya
// existe (por nombre, sin distinguir mayusculas) lo reutiliza; si no, lo
// crea con los datos minimos (a diferencia de Entradas, donde se elige
// de una lista ya existente, sin poder crear proveedores nuevos).
export async function obtenerOCrearProveedorPorNombre(nombre: string) {
  await requireRol("oficina");
  const limpio = nombre.trim();
  if (!limpio) return null;

  const [existente] = await db
    .select()
    .from(proveedores)
    .where(ilike(proveedores.nombre, limpio))
    .limit(1);
  if (existente) return existente;

  const [creado] = await db
    .insert(proveedores)
    .values({ nombre: limpio })
    .returning();
  return creado;
}

export type DatosTransferencia = {
  banco?: string | null;
  tipoCuenta?: string | null;
  numeroCuenta?: string | null;
  titular?: string | null;
  rutTitular?: string | null;
};

export async function crearProveedor(
  input: {
    nombre: string;
    descuentoPct?: string | null;
    contacto?: string | null;
    telefono?: string | null;
    direccion?: string | null;
    rut?: string | null;
    correo?: string | null;
  } & DatosTransferencia,
) {
  const session = await requireRol("oficina");
  const [row] = await db
    .insert(proveedores)
    .values({
      nombre: input.nombre.trim(),
      rut: input.rut || null,
      correo: input.correo || null,
      descuentoPct: input.descuentoPct || null,
      contacto: input.contacto || null,
      telefono: input.telefono || null,
      direccion: input.direccion || null,
      banco: input.banco || null,
      tipoCuenta: input.tipoCuenta || null,
      numeroCuenta: input.numeroCuenta || null,
      titular: input.titular || null,
      rutTitular: input.rutTitular || null,
    })
    .returning();

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_proveedor",
    entidad: "proveedores",
    entidadId: row.id,
    detalle: { nombre: row.nombre },
  });

  return row;
}

export async function actualizarProveedor(
  id: string,
  input: {
    nombre: string;
    descuentoPct?: string | null;
    contacto?: string | null;
    telefono?: string | null;
    direccion?: string | null;
    rut?: string | null;
    correo?: string | null;
    activo: boolean;
  } & DatosTransferencia,
) {
  const session = await requireRol("oficina");
  await db
    .update(proveedores)
    .set({
      nombre: input.nombre.trim(),
      rut: input.rut || null,
      correo: input.correo || null,
      descuentoPct: input.descuentoPct || null,
      contacto: input.contacto || null,
      telefono: input.telefono || null,
      direccion: input.direccion || null,
      activo: input.activo,
      banco: input.banco || null,
      tipoCuenta: input.tipoCuenta || null,
      numeroCuenta: input.numeroCuenta || null,
      titular: input.titular || null,
      rutTitular: input.rutTitular || null,
    })
    .where(eq(proveedores.id, id));

  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_proveedor",
    entidad: "proveedores",
    entidadId: id,
  });
}



// Lo comprado a cada proveedor, sacado de las cotizaciones: total gastado de
// verdad (precio real de lo ya comprado) y cuanto falta por comprar.
export async function totalesPorProveedor() {
  await requireRol("oficina");
  const filas = await db
    .select({
      proveedorId: cotizacionItems.proveedorId,
      proveedorCompraId: cotizacionItems.proveedorCompraId,
      comprado: cotizacionItems.comprado,
      cantidad: cotizacionItems.cantidad,
      valorUnitario: cotizacionItems.valorUnitario,
      precioReal: cotizacionItems.precioReal,
      estado: cotizaciones.estado,
    })
    .from(cotizacionItems)
    .innerJoin(cotizaciones, eq(cotizaciones.id, cotizacionItems.cotizacionId));
  const mapa = new Map<string, { gastado: number; porComprar: number }>();
  for (const f of filas) {
    // Lo gastado cuenta donde se compro de verdad; lo que falta, al proveedor cotizado.
    const proveedor = f.comprado ? (f.proveedorCompraId ?? f.proveedorId) : f.proveedorId;
    if (!proveedor) continue;
    const t = mapa.get(proveedor) ?? { gastado: 0, porComprar: 0 };
    if (f.comprado) t.gastado += Number(f.precioReal ?? 0);
    else if (f.estado === "aceptada") t.porComprar += Number(f.cantidad) * Number(f.valorUnitario);
    mapa.set(proveedor, t);
  }
  return mapa;
}

export async function comprasDeProveedor(proveedorId: string) {
  await requireRol("oficina");
  return db
    .select({
      id: cotizacionItems.id,
      cotizacionId: cotizaciones.id,
      numero: cotizaciones.numero,
      material: cotizacionItems.material,
      cantidad: cotizacionItems.cantidad,
      unidad: cotizacionItems.unidad,
      valorUnitario: cotizacionItems.valorUnitario,
      comprado: cotizacionItems.comprado,
      fechaCompra: cotizacionItems.fechaCompra,
      precioReal: cotizacionItems.precioReal,
      estado: cotizaciones.estado,
    })
    .from(cotizacionItems)
    .innerJoin(cotizaciones, eq(cotizaciones.id, cotizacionItems.cotizacionId))
    .where(or(eq(cotizacionItems.proveedorId, proveedorId), eq(cotizacionItems.proveedorCompraId, proveedorId)))
    .orderBy(asc(cotizaciones.numero), asc(cotizacionItems.orden));
}
