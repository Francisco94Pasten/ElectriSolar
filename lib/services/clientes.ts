import "server-only";
import { asc, ilike, or, eq, type SQL } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { clientes } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";

export type ClienteInput = {
  nombre: string;
  razonSocial?: string | null;
  giro?: string | null;
  contacto?: string | null;
  rut?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  comuna?: string | null;
  ciudad?: string | null;
  email?: string | null;
};

// Solo oficina/administrador gestionan clientes — Taller no crea/edita
// OT, asi que no necesita este modulo (ve el nombre del cliente via la
// OT misma, sin contacto, cuando se construya esa pantalla).
export async function listarClientes(filtros?: { texto?: string }) {
  await requireRol("oficina");

  const condiciones: SQL[] = [];
  if (filtros?.texto) {
    const like = `%${filtros.texto}%`;
    const cond = or(
      ilike(clientes.nombre, like),
      ilike(clientes.razonSocial, like),
      ilike(clientes.rut, like),
    );
    if (cond) condiciones.push(cond);
  }

  return db
    .select()
    .from(clientes)
    .where(condiciones.length ? condiciones[0] : undefined)
    .orderBy(asc(clientes.nombre));
}

export async function obtenerCliente(id: string) {
  await requireRol("oficina");
  const [row] = await db.select().from(clientes).where(eq(clientes.id, id)).limit(1);
  return row ?? null;
}

export async function crearCliente(input: ClienteInput) {
  const session = await requireRol("oficina");
  const [row] = await db
    .insert(clientes)
    .values({
      nombre: input.nombre.trim(),
      razonSocial: input.razonSocial || null,
      giro: input.giro || null,
      contacto: input.contacto || null,
      rut: input.rut || null,
      telefono: input.telefono || null,
      direccion: input.direccion || null,
      comuna: input.comuna || null,
      ciudad: input.ciudad || null,
      email: input.email || null,
    })
    .returning();

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_cliente",
    entidad: "clientes",
    entidadId: row.id,
    detalle: { nombre: row.nombre },
  });

  return row;
}

export async function actualizarCliente(id: string, input: ClienteInput) {
  const session = await requireRol("oficina");
  await db
    .update(clientes)
    .set({
      nombre: input.nombre.trim(),
      razonSocial: input.razonSocial || null,
      giro: input.giro || null,
      contacto: input.contacto || null,
      rut: input.rut || null,
      telefono: input.telefono || null,
      direccion: input.direccion || null,
      comuna: input.comuna || null,
      ciudad: input.ciudad || null,
      email: input.email || null,
    })
    .where(eq(clientes.id, id));

  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_cliente",
    entidad: "clientes",
    entidadId: id,
  });
}

export type DatosFacturacionCliente = {
  telefono?: string | null;
  razonSocial?: string | null;
  giro?: string | null;
  rut?: string | null;
  direccion?: string | null;
  email?: string | null;
};

// Usado desde el formulario de OT: si ya existe un cliente con ese nombre
// (sin distinguir mayusculas), actualiza su ficha con los datos de
// facturacion recibidos (decision confirmada: la OT es el punto natural
// donde se corrigen estos datos, no queremos que queden desactualizados);
// si no existe, lo crea con esos mismos datos — asi cada cliente que llega
// a una OT queda ingresado sin pasar antes por la pantalla de Clientes.
export async function upsertClientePorNombre(
  nombre: string,
  datos?: DatosFacturacionCliente,
) {
  const session = await requireRol("oficina");
  const limpio = nombre.trim();
  if (!limpio) return null;

  const [existente] = await db
    .select()
    .from(clientes)
    .where(ilike(clientes.nombre, limpio))
    .limit(1);

  if (existente) {
    const [actualizado] = await db
      .update(clientes)
      .set({
        telefono: datos?.telefono || null,
        razonSocial: datos?.razonSocial || null,
        giro: datos?.giro || null,
        rut: datos?.rut || null,
        direccion: datos?.direccion || null,
        email: datos?.email || null,
      })
      .where(eq(clientes.id, existente.id))
      .returning();

    await registrarAuditoria({
      profileId: session.userId,
      accion: "editar_cliente",
      entidad: "clientes",
      entidadId: existente.id,
      detalle: { origen: "ot" },
    });

    return actualizado;
  }

  const [creado] = await db
    .insert(clientes)
    .values({
      nombre: limpio,
      telefono: datos?.telefono || null,
      razonSocial: datos?.razonSocial || null,
      giro: datos?.giro || null,
      rut: datos?.rut || null,
      direccion: datos?.direccion || null,
      email: datos?.email || null,
    })
    .returning();

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_cliente",
    entidad: "clientes",
    entidadId: creado.id,
    detalle: { nombre: creado.nombre, origen: "ot" },
  });

  return creado;
}

export async function eliminarCliente(id: string) {
  const session = await requireRol("oficina");

  try {
    await db.delete(clientes).where(eq(clientes.id, id));
  } catch {
    throw new Error(
      "No se puede eliminar: este cliente tiene ordenes de trabajo asociadas.",
    );
  }

  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_cliente",
    entidad: "clientes",
    entidadId: id,
  });
}
