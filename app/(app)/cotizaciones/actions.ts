"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  actualizarCotizacion,
  cambiarEstadoCotizacion,
  crearCotizacion,
  editarFechasEtapas,
  eliminarCotizacion,
  editarPieImagen,
  guardarImagenCotizacion,
  moverImagenCotizacion,
  quitarCobro,
  registrarCobro,
  quitarImagenCotizacion,
  type CotizacionInput,
} from "@/lib/services/cotizaciones";

export type CotizacionState = { error?: string; ok?: boolean } | undefined;

const num = z.coerce.number().finite();
const textoOpcional = z.string().trim().nullish();

const ItemSchema = z.object({
  id: z.string().uuid().optional(),
  mueble: textoOpcional,
  material: z.string().trim().min(1, { message: "Un material no tiene nombre." }),
  detalle: textoOpcional,
  proveedorId: z.string().uuid().nullish().or(z.literal("")),
  unidad: textoOpcional,
  cantidad: num.min(0, { message: "Una cantidad es negativa." }),
  valorUnitario: num.min(0, { message: "Un valor unitario es negativo." }),
  esFlete: z.boolean(),
  esOtro: z.boolean().optional(),
  comprado: z.boolean(),
  fechaCompra: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  tipoPago: z.enum(["efectivo", "transferencia", "tarjeta", "cheque"]).nullish(),
  precioReal: num.min(0, { message: "Un precio pagado es negativo." }).nullish(),
  precioRealEsNeto: z.boolean().nullish(),
  proveedorCompraId: z.string().uuid().nullish().or(z.literal("")),
  cuentaPagoId: z.string().uuid().nullish().or(z.literal("")),
  compraConFactura: z.boolean().nullish(),
  nota: textoOpcional,
  materialReal: textoOpcional,
  cantidadReal: num.min(0, { message: "Una cantidad real es negativa." }).nullish(),
  notaReal: textoOpcional,
});

const CotizacionSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Falta la fecha." }),
  validezDias: num.int().min(1, { message: "La validez debe ser de al menos 1 día." }),
  clienteId: z.string().uuid().nullish().or(z.literal("")),
  titulo: z.string().trim().min(1, { message: "Falta el título de la cotización." }).max(120, { message: "El título es muy largo (máximo 120 letras)." }),
  descripcion: z.string().trim().min(1, { message: "Falta la descripción del trabajo." }),
  documento: z.enum(["factura", "boleta", "no_aplica"]),
  margenPct: num.min(0).max(500),
  manoDeObraPct: num.min(0).max(1000),
  manoDeObraManual: num.min(0).nullable(),
  anticipoPct: num.min(0).max(100, { message: "El anticipo no puede pasar de 100%." }),
  ivaPct: num.min(0).max(100),
  incluyeMateriales: z.string().nullish().transform((v) => v !== "0"),
  incluyeManoDeObra: z.string().nullish().transform((v) => v !== "0"),
  melamina: textoOpcional,
  espesorMelaminaMm: num.int().min(1).max(60),
  plazo: textoOpcional,
  items: z.array(ItemSchema).max(300),
});

function leer(formData: FormData): CotizacionInput | { error: string } {
  let items: unknown;
  try {
    items = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { error: "No se pudo leer la lista de materiales. Recarga la página." };
  }
  const manual = String(formData.get("manoDeObraManual") ?? "").trim();
  const parsed = CotizacionSchema.safeParse({
    fecha: formData.get("fecha"),
    validezDias: formData.get("validezDias"),
    clienteId: formData.get("clienteId"),
    titulo: formData.get("titulo"),
    descripcion: formData.get("descripcion"),
    documento: formData.get("documento"),
    margenPct: formData.get("margenPct"),
    manoDeObraPct: formData.get("manoDeObraPct"),
    manoDeObraManual: manual === "" ? null : manual,
    anticipoPct: formData.get("anticipoPct"),
    ivaPct: formData.get("ivaPct"),
    incluyeMateriales: formData.get("incluyeMateriales"),
    incluyeManoDeObra: formData.get("incluyeManoDeObra"),
    melamina: formData.get("melamina"),
    espesorMelaminaMm: formData.get("espesorMelaminaMm") ?? 15, // columna heredada, sin uso en este rubro
    plazo: formData.get("plazo"),
    items,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  return parsed.data as CotizacionInput;
}

export async function crearCotizacionAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const input = leer(formData);
  if ("error" in input) return { error: input.error };

  let id: string;
  try {
    id = (await crearCotizacion(input)).id;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear la cotización." };
  }
  revalidatePath("/cotizaciones");
  redirect(`/cotizaciones/${id}`);
}

export async function actualizarCotizacionAction(
  id: string,
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const input = leer(formData);
  if ("error" in input) return { error: input.error };

  try {
    await actualizarCotizacion(id, input, {
      version: String(formData.get("version") ?? ""),
      confirmaCambioEnviada: formData.get("confirmaCambioEnviada") === "on",
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar la cotización." };
  }
  revalidatePath("/cotizaciones");
  revalidatePath(`/cotizaciones/${id}`);
  // Se recarga la ficha (en vez de devolver "ok") porque la pantalla se
  // vuelve a armar con los datos guardados y el aviso se perderia.
  const volver = String(formData.get("volver") ?? "");
  const cola = new URLSearchParams({ guardado: "1" });
  const tab = String(formData.get("tab") ?? "");
  if (["cotizacion", "costeo"].includes(tab)) cola.set("tab", tab);
  if (volver.startsWith("/") && !volver.startsWith("//")) cola.set("volver", volver);
  redirect(`/cotizaciones/${id}?${cola}`);
}

export async function cambiarEstadoAction(
  id: string,
  estado: "borrador" | "enviada" | "aceptada" | "rechazada" | "terminada" | "entregada",
) {
  await cambiarEstadoCotizacion(id, estado);
  revalidatePath("/cotizaciones");
  revalidatePath(`/cotizaciones/${id}`);
}

export async function editarFechasEtapasAction(
  id: string,
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const fechas: Partial<Record<"enviada" | "aceptada" | "terminada" | "entregada", string>> = {};
  for (const etapa of ["enviada", "aceptada", "terminada", "entregada"] as const) {
    const v = formData.get(etapa);
    if (typeof v === "string" && v) fechas[etapa] = v;
  }
  try {
    await editarFechasEtapas(id, fechas);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudieron guardar las fechas." };
  }
  revalidatePath(`/cotizaciones/${id}`);
  return { ok: true };
}

export async function eliminarCotizacionYVolverAction(id: string) {
  await eliminarCotizacion(id);
  revalidatePath("/cotizaciones");
  redirect("/cotizaciones");
}

export async function subirImagenesAction(
  id: string,
  tipo: "isometrica" | "ambientacion",
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const archivos = formData.getAll("archivos").filter((f): f is File => f instanceof File && f.size > 0);
  if (archivos.length === 0) return { error: "Elige al menos una imagen primero." };
  // El pie de foto escrito al subir vale solo si es una imagen; con varias se escribe después en cada una.
  const pie = archivos.length === 1 ? String(formData.get("pie") ?? "") : "";
  try {
    for (const a of archivos) await guardarImagenCotizacion(id, tipo, a, pie);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo subir la imagen." };
  }
  revalidatePath(`/cotizaciones/${id}`);
  return { ok: true };
}

export async function editarPieImagenAction(
  id: string,
  imagenId: string,
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  try {
    await editarPieImagen(imagenId, String(formData.get("pie") ?? ""));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar el pie de foto." };
  }
  revalidatePath(`/cotizaciones/${id}`);
  return { ok: true };
}

export async function quitarImagenAction(id: string, imagenId: string) {
  await quitarImagenCotizacion(imagenId);
  revalidatePath(`/cotizaciones/${id}`);
}

export async function moverImagenAction(id: string, imagenId: string, direccion: "arriba" | "abajo") {
  await moverImagenCotizacion(imagenId, direccion);
  revalidatePath(`/cotizaciones/${id}`);
}

const CobroSchema = z.object({
  tipo: z.enum(["anticipo", "saldo", "total", "otro"]),
  montoConIva: z.coerce.number().finite().positive({ message: "El monto cobrado debe ser mayor que cero." }),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Falta la fecha del cobro." }),
  tipoPago: z.enum(["efectivo", "transferencia", "tarjeta", "cheque"], { message: "Elige cómo pagó el cliente." }),
  documentoRef: z.string().trim().nullish(),
  categoriaMovimientoId: z.string().uuid({ message: "Elige una categoría." }),
});

export async function registrarCobroAction(
  cotizacionId: string,
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const parsed = CobroSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await registrarCobro(cotizacionId, parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo registrar el cobro." };
  }
  revalidatePath(`/cotizaciones/${cotizacionId}`);
  revalidatePath("/cotizaciones");
  revalidatePath("/flujos/ingresos");
  revalidatePath("/f29");
  redirect(`/cotizaciones/${cotizacionId}?cobro=1`);
}

export async function quitarCobroAction(cotizacionId: string, movimientoId: string) {
  await quitarCobro(cotizacionId, movimientoId);
  revalidatePath(`/cotizaciones/${cotizacionId}`);
  revalidatePath("/flujos/ingresos");
  revalidatePath("/f29");
}

// Guarda a mano la cotización de hoy como una versión enviada (respaldo de lo que se le mandó al cliente).
export async function guardarVersionManualAction(id: string) {
  const { guardarVersion } = await import("@/lib/services/cotizacion-versiones");
  await guardarVersion(id, "manual");
  revalidatePath(`/cotizaciones/${id}`);
}

// ---- Costo real: gastos fuera de lo cotizado y notas de construcción ------

export type DatosExtra = {
  descripcion: string;
  precio: number;
  esNeto: boolean;
  proveedorCompraId: string | null;
  cuentaPagoId?: string | null;
  fechaCompra: string | null;
  tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque" | null;
  compraConFactura: boolean | null;
  nota: string | null;
};

export async function guardarExtraAction(id: string, extraId: string | null, datos: DatosExtra) {
  try {
    const { guardarExtra } = await import("@/lib/services/costo-real");
    await guardarExtra(id, datos, extraId ?? undefined);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar el gasto." };
  }
  revalidatePath(`/cotizaciones/${id}`);
  return { ok: true as const };
}

export async function quitarExtraAction(id: string, extraId: string) {
  const { quitarExtra } = await import("@/lib/services/costo-real");
  await quitarExtra(extraId);
  revalidatePath(`/cotizaciones/${id}`);
}

export async function guardarNotasObraAction(id: string, texto: string) {
  const { guardarNotasObra } = await import("@/lib/services/costo-real");
  await guardarNotasObra(id, texto);
  revalidatePath(`/cotizaciones/${id}`);
}
