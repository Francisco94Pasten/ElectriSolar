import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { cotizacionVersiones, proveedores } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { calcularCotizacion } from "@/lib/cotizaciones/calculo";
import type { SnapshotCotizacion } from "@/lib/cotizaciones/versiones";
import { itemsParaCalculo, listarImagenesCotizacion, obtenerCotizacion, reglasDe } from "./cotizaciones";

// La cotización de hoy en el mismo formato en que se guarda cada versión.
export async function armarSnapshot(cotizacionId: string): Promise<SnapshotCotizacion> {
  const cot = await obtenerCotizacion(cotizacionId);
  if (!cot) throw new Error("La cotización ya no existe.");
  const provs = new Map((await db.select().from(proveedores)).map((p) => [p.id, p.nombre]));
  const imagenes = await listarImagenesCotizacion(cotizacionId);
  const c = cot.cliente;
  return {
    cotizacion: {
      numero: cot.numero,
      fecha: cot.fecha,
      validezDias: cot.validezDias,
      titulo: cot.titulo,
      descripcion: cot.descripcion,
      documento: cot.documento,
      margenPct: Number(cot.margenPct),
      manoDeObraPct: Number(cot.manoDeObraPct),
      manoDeObraManual: cot.manoDeObraManual === null ? null : Number(cot.manoDeObraManual),
      anticipoPct: Number(cot.anticipoPct),
      ivaPct: Number(cot.ivaPct),
      incluyeMateriales: cot.incluyeMateriales,
      incluyeManoDeObra: cot.incluyeManoDeObra,
      melamina: cot.melamina,
      espesorMelaminaMm: cot.espesorMelaminaMm,
      plazo: cot.plazo,
      estado: cot.estado,
    },
    cliente: c
      ? {
          nombre: c.nombre,
          razonSocial: c.razonSocial,
          rut: c.rut,
          giro: c.giro,
          direccion: c.direccion,
          comuna: c.comuna,
          ciudad: c.ciudad,
          telefono: c.telefono,
          email: c.email,
        }
      : null,
    items: cot.items.map((i) => ({
      id: i.id,
      mueble: i.mueble,
      material: i.material,
      detalle: i.detalle,
      unidad: i.unidad,
      cantidad: Number(i.cantidad),
      valorUnitario: Number(i.valorUnitario),
      esFlete: i.esFlete,
      esOtro: i.esOtro,
      proveedor: i.proveedorId ? (provs.get(i.proveedorId) ?? null) : null,
      comprado: i.comprado,
      precioRealConIva: i.precioReal === null ? null : Number(i.precioReal),
      compraConFactura: i.compraConFactura,
    })),
    imagenes: imagenes.map((i) => ({ tipo: i.tipo === "ambientacion" ? "ambientacion" : "vista", ruta: i.ruta, pie: i.pie })),
    resultado: calcularCotizacion(itemsParaCalculo(cot.items), reglasDe(cot)),
  };
}

// Guarda una versión nueva. Con motivo "envio" (al marcarla como enviada) no
// repite la última si no cambió nada.
export async function guardarVersion(cotizacionId: string, motivo: "envio" | "manual") {
  const session = await requireRol("oficina");
  const datos = await armarSnapshot(cotizacionId);
  const ultima = await db
    .select()
    .from(cotizacionVersiones)
    .where(eq(cotizacionVersiones.cotizacionId, cotizacionId))
    .orderBy(desc(cotizacionVersiones.numero))
    .limit(1);
  const firma = (d: SnapshotCotizacion) => JSON.stringify({ ...d, cotizacion: { ...d.cotizacion, estado: "" } });
  if (motivo === "envio" && ultima[0] && firma(ultima[0].datos as SnapshotCotizacion) === firma(datos)) return null;

  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(max(${cotizacionVersiones.numero}), 0)::int` })
    .from(cotizacionVersiones)
    .where(eq(cotizacionVersiones.cotizacionId, cotizacionId));
  const [fila] = await db
    .insert(cotizacionVersiones)
    .values({ cotizacionId, numero: n + 1, motivo, datos, total: String(Math.round(datos.resultado.total)), createdBy: session.userId })
    .returning();
  await registrarAuditoria({
    profileId: session.userId,
    accion: "version_cotizacion",
    entidad: "cotizaciones",
    entidadId: cotizacionId,
    detalle: { numero: fila.numero, motivo },
  });
  return fila;
}

export async function listarVersiones(cotizacionId: string) {
  await requireRol("oficina");
  return db
    .select({
      id: cotizacionVersiones.id,
      numero: cotizacionVersiones.numero,
      motivo: cotizacionVersiones.motivo,
      total: cotizacionVersiones.total,
      createdAt: cotizacionVersiones.createdAt,
    })
    .from(cotizacionVersiones)
    .where(eq(cotizacionVersiones.cotizacionId, cotizacionId))
    .orderBy(asc(cotizacionVersiones.numero));
}

export async function obtenerVersion(cotizacionId: string, versionId: string) {
  await requireRol("oficina");
  const [v] = await db
    .select()
    .from(cotizacionVersiones)
    .where(and(eq(cotizacionVersiones.id, versionId), eq(cotizacionVersiones.cotizacionId, cotizacionId)))
    .limit(1);
  return v ? { ...v, datos: v.datos as SnapshotCotizacion } : null;
}
