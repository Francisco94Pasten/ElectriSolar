"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  actualizarItem,
  agregarOpcion,
  cambiarEstadoItem,
  crearItem,
  eliminarItem,
  elegirOpcion,
  marcarComprado,
  quitarOpcion,
  type Ambito,
  type EstadoItem,
  type GastoInput,
} from "@/lib/services/lista-compras";

export type ListaState = { error?: string; ok?: boolean } | undefined;

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal(""));
const monto = z
  .string()
  .trim()
  .transform((v) => v.replace(/\./g, "").replace(/^\$/, ""))
  .transform((v) => (v === "" ? null : Number(v)))
  .pipe(z.number().int().min(0, { message: "El precio no puede ser negativo." }).nullable());

const Item = z.object({
  nombre: z.string().trim().min(2, { message: "Escribe qué necesitas." }),
  categoria: z.string().trim(),
  necesidad: z.string().trim().nullish(),
  notas: z.string().trim().nullish(),
  esperaHasta: fecha.nullish(),
  estado: z.enum(["necesidad", "investigando", "decidido", "comprado", "descartado"]).nullish(),
});

const Opcion = z.object({
  proveedor: z.string().trim().min(1, { message: "Falta dónde se compra." }),
  precio: monto,
  enlace: z.string().trim().nullish(),
  nota: z.string().trim().nullish(),
});

const Gasto = z.object({
  categoriaMovimientoId: z.string().uuid({ message: "Elige la categoría del gasto." }),
  tipoDocumento: z.enum(["factura", "boleta", "sin_documento"]),
  tipoPago: z.enum(["efectivo", "transferencia", "tarjeta", "cheque"]),
  cotizacionId: z.string().uuid().or(z.literal("")),
});

const msg =(e: unknown, def: string) => (e instanceof Error ? e.message : def);

export async function crearItemAction(ambito: Ambito, _prev: ListaState, fd: FormData): Promise<ListaState> {
  const p = Item.safeParse({
    nombre: fd.get("nombre") ?? "",
    categoria: fd.get("categoria") ?? "",
    necesidad: fd.get("necesidad"),
    notas: null,
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await crearItem(ambito, { ...p.data, estado: undefined, esperaHasta: undefined });
  } catch (e) {
    return { error: msg(e, "No se pudo anotar.") };
  }
  revalidatePath("/lista-compras");
  return { ok: true };
}

export async function actualizarItemAction(id: string, _prev: ListaState, fd: FormData): Promise<ListaState> {
  const p = Item.safeParse({
    nombre: fd.get("nombre") ?? "",
    categoria: fd.get("categoria") ?? "",
    necesidad: fd.get("necesidad"),
    notas: fd.get("notas"),
    esperaHasta: fd.get("esperaHasta"),
    estado: fd.get("estado"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await actualizarItem(id, { ...p.data, estado: (p.data.estado ?? undefined) as EstadoItem | undefined });
  } catch (e) {
    return { error: msg(e, "No se pudo guardar.") };
  }
  revalidatePath("/lista-compras");
  revalidatePath(`/lista-compras/${id}`);
  return { ok: true };
}

export async function agregarOpcionAction(itemId: string, _prev: ListaState, fd: FormData): Promise<ListaState> {
  const p = Opcion.safeParse({
    proveedor: fd.get("proveedor") ?? "",
    precio: fd.get("precio") ?? "",
    enlace: fd.get("enlace"),
    nota: fd.get("nota"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await agregarOpcion(itemId, p.data);
  } catch (e) {
    return { error: msg(e, "No se pudo agregar la opción.") };
  }
  revalidatePath(`/lista-compras/${itemId}`);
  revalidatePath("/lista-compras");
  return { ok: true };
}

export async function quitarOpcionAction(itemId: string, opcionId: string) {
  await quitarOpcion(itemId, opcionId);
  revalidatePath(`/lista-compras/${itemId}`);
  revalidatePath("/lista-compras");
}

export async function elegirOpcionAction(itemId: string, opcionId: string) {
  await elegirOpcion(itemId, opcionId);
  revalidatePath(`/lista-compras/${itemId}`);
  revalidatePath("/lista-compras");
}

export async function marcarCompradoAction(itemId: string, _prev: ListaState, fd: FormData): Promise<ListaState> {
  const p = monto.safeParse(fd.get("precioPagado") ?? "");
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Precio inválido." };
  let gasto: GastoInput | null = null;
  if (fd.get("anotarGasto") === "on") {
    const g = Gasto.safeParse({
      categoriaMovimientoId: fd.get("categoriaMovimientoId") ?? "",
      tipoDocumento: fd.get("tipoDocumento") ?? "sin_documento",
      tipoPago: fd.get("tipoPago") ?? "transferencia",
      cotizacionId: fd.get("cotizacionId") ?? "",
    });
    if (!g.success) return { error: g.error.issues[0]?.message ?? "Datos del gasto inválidos." };
    gasto = { ...g.data, cotizacionId: g.data.cotizacionId || null };
  }
  try {
    await marcarComprado(itemId, p.data, gasto);
  } catch (e) {
    return { error: msg(e, "No se pudo marcar como comprado.") };
  }
  revalidatePath(`/lista-compras/${itemId}`);
  revalidatePath("/lista-compras");
  revalidatePath("/flujos/egresos");
  revalidatePath("/personal");
  return { ok: true };
}

export async function cambiarEstadoItemAction(itemId: string, estado: EstadoItem) {
  await cambiarEstadoItem(itemId, estado);
  revalidatePath(`/lista-compras/${itemId}`);
  revalidatePath("/lista-compras");
  revalidatePath("/flujos/egresos");
  revalidatePath("/personal");
}

export async function eliminarItemAction(itemId: string, ambito: Ambito) {
  await eliminarItem(itemId);
  revalidatePath("/lista-compras");
  redirect(`/lista-compras?ambito=${ambito}`);
}
