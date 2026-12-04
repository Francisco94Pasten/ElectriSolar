import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { clientes, cotizaciones, publicaciones } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";

export const REDES = ["Instagram", "Facebook", "TikTok", "WhatsApp", "LinkedIn"] as const;
export type Red = (typeof REDES)[number];
export type EstadoPublicacion = "idea" | "borrador" | "programada" | "publicada";

export type PublicacionInput = {
  titulo: string;
  texto: string;
  hashtags?: string | null;
  redes: string[];
  estado: EstadoPublicacion;
  fecha?: string | null;
  hora?: string | null;
  cotizacionId?: string | null;
  urlPublicacion?: string | null;
  alcance?: number | null;
  interacciones?: number | null;
  notas?: string | null;
};

const BUCKET = "publicaciones-imagenes";
const LIMITE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGENES = 10;
const TIPOS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function validar(input: PublicacionInput) {
  if (!input.titulo.trim()) throw new Error("Falta el título de la publicación.");
  if (input.estado === "programada" && !input.fecha) {
    throw new Error("Una publicación programada necesita fecha.");
  }
  if (input.redes.some((r) => !(REDES as readonly string[]).includes(r))) {
    throw new Error("Hay una red social que no corresponde.");
  }
}

function valores(input: PublicacionInput) {
  return {
    titulo: input.titulo.trim(),
    texto: input.texto,
    hashtags: input.hashtags?.trim() || null,
    redes: input.redes,
    estado: input.estado,
    fecha: input.fecha || null,
    hora: input.hora || null,
    cotizacionId: input.cotizacionId || null,
    urlPublicacion: input.urlPublicacion?.trim() || null,
    alcance: input.alcance ?? null,
    interacciones: input.interacciones ?? null,
    notas: input.notas?.trim() || null,
  };
}

export async function listarPublicaciones(filtros?: { estado?: EstadoPublicacion }) {
  await requireRol("oficina");
  return db
    .select({
      p: publicaciones,
      numeroCotizacion: cotizaciones.numero,
    })
    .from(publicaciones)
    .leftJoin(cotizaciones, eq(cotizaciones.id, publicaciones.cotizacionId))
    .where(filtros?.estado ? eq(publicaciones.estado, filtros.estado) : undefined)
    .orderBy(asc(publicaciones.fecha), desc(publicaciones.createdAt))
    .then((filas) => filas.map((f) => ({ ...f.p, numeroCotizacion: f.numeroCotizacion })));
}

export async function obtenerPublicacion(id: string) {
  await requireRol("oficina");
  const [p] = await db.select().from(publicaciones).where(eq(publicaciones.id, id)).limit(1);
  if (!p) return null;
  // Las imagenes son privadas: se muestran con enlaces que vencen en 1 hora.
  const urls: string[] = [];
  if (p.imagenes.length) {
    const { data } = await createAdminClient().storage.from(BUCKET).createSignedUrls(p.imagenes, 3600);
    for (const ruta of p.imagenes) urls.push(data?.find((d) => d.path === ruta)?.signedUrl ?? "");
  }
  return { ...p, imagenUrls: urls };
}

export async function crearPublicacion(input: PublicacionInput) {
  const session = await requireRol("oficina");
  validar(input);
  const [fila] = await db
    .insert(publicaciones)
    .values({ ...valores(input), createdBy: session.userId })
    .returning();
  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_publicacion",
    entidad: "publicaciones",
    entidadId: fila.id,
    detalle: { titulo: fila.titulo },
  });
  return fila;
}

export async function actualizarPublicacion(id: string, input: PublicacionInput) {
  const session = await requireRol("oficina");
  validar(input);
  await db
    .update(publicaciones)
    .set({ ...valores(input), updatedAt: new Date() })
    .where(eq(publicaciones.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_publicacion",
    entidad: "publicaciones",
    entidadId: id,
  });
}

export async function cambiarEstadoPublicacion(id: string, estado: EstadoPublicacion) {
  const session = await requireRol("oficina");
  const [p] = await db.select().from(publicaciones).where(eq(publicaciones.id, id)).limit(1);
  if (!p) return;
  if (estado === "programada" && !p.fecha) throw new Error("Una publicación programada necesita fecha.");
  await db.update(publicaciones).set({ estado, updatedAt: new Date() }).where(eq(publicaciones.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "estado_publicacion",
    entidad: "publicaciones",
    entidadId: id,
    detalle: { estado },
  });
}

export async function eliminarPublicacion(id: string) {
  const session = await requireRol("oficina");
  const [p] = await db.select().from(publicaciones).where(eq(publicaciones.id, id)).limit(1);
  if (!p) return;
  if (p.imagenes.length) await createAdminClient().storage.from(BUCKET).remove(p.imagenes);
  await db.delete(publicaciones).where(eq(publicaciones.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_publicacion",
    entidad: "publicaciones",
    entidadId: id,
    detalle: { titulo: p.titulo },
  });
}

export async function agregarImagenesPublicacion(id: string, archivos: File[]) {
  const session = await requireRol("oficina");
  const [p] = await db.select().from(publicaciones).where(eq(publicaciones.id, id)).limit(1);
  if (!p) throw new Error("La publicación ya no existe.");
  if (p.imagenes.length + archivos.length > MAX_IMAGENES) {
    throw new Error(`Una publicación puede tener hasta ${MAX_IMAGENES} imágenes.`);
  }
  for (const a of archivos) {
    if (!TIPOS[a.type]) throw new Error("Las imágenes tienen que ser JPG, PNG o WebP.");
    if (a.size > LIMITE_BYTES) throw new Error(`"${a.name}" pesa más de 8 MB.`);
  }

  const storage = createAdminClient().storage.from(BUCKET);
  const rutas: string[] = [];
  for (const [i, a] of archivos.entries()) {
    const ruta = `${id}/${Date.now()}-${i}.${TIPOS[a.type]}`;
    const { error } = await storage.upload(ruta, Buffer.from(await a.arrayBuffer()), { contentType: a.type });
    if (error) {
      if (rutas.length) await storage.remove(rutas);
      throw new Error("No se pudo subir una imagen. Intenta de nuevo.");
    }
    rutas.push(ruta);
  }
  await db
    .update(publicaciones)
    .set({ imagenes: [...p.imagenes, ...rutas], updatedAt: new Date() })
    .where(eq(publicaciones.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "imagenes_publicacion",
    entidad: "publicaciones",
    entidadId: id,
    detalle: { agregadas: rutas.length },
  });
}

export async function quitarImagenPublicacion(id: string, ruta: string) {
  const session = await requireRol("oficina");
  const [p] = await db.select().from(publicaciones).where(and(eq(publicaciones.id, id))).limit(1);
  if (!p || !p.imagenes.includes(ruta)) return;
  await db
    .update(publicaciones)
    .set({ imagenes: p.imagenes.filter((r) => r !== ruta), updatedAt: new Date() })
    .where(eq(publicaciones.id, id));
  await createAdminClient().storage.from(BUCKET).remove([ruta]);
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_imagen_publicacion",
    entidad: "publicaciones",
    entidadId: id,
  });
}

// Trabajos de los que se puede sacar una publicacion (los no rechazados).
export async function listarTrabajosParaPublicar() {
  await requireRol("oficina");
  return db
    .select({
      id: cotizaciones.id,
      numero: cotizaciones.numero,
      descripcion: cotizaciones.descripcion,
      estado: cotizaciones.estado,
      cliente: clientes.nombre,
    })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .orderBy(desc(cotizaciones.anio), desc(cotizaciones.correlativo));
}
