"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { revalidarStock } from "@/lib/revalidar";
import { redirect } from "next/navigation";
import {
  crearMovimiento,
  actualizarMovimiento,
  crearCategoriaNegocio,
  eliminarMovimiento,
} from "@/lib/services/movimientos";

const MovimientoSchema = z.object({
  fecha: z.string().min(1, { message: "Falta la fecha." }),
  concepto: z.string().trim().min(2, { message: "Falta el concepto." }),
  clienteProveedor: z.string().trim().optional(),
  categoriaMovimientoId: z.string().uuid({ message: "Elige una categoria." }),
  documento: z.string().trim().optional(),
  tipoDocumento: z.enum(["factura", "boleta", "nota_credito", "sin_documento"], {
    message: "Elige un tipo de documento.",
  }),
  valor: z.string().trim().min(1, { message: "Falta el valor." }),
  tipoPago: z.enum(["efectivo", "transferencia", "tarjeta", "cheque"]),
});


const LineaChequeSchema = z.object({
  fecha: z.string().min(1),
  monto: z.string().min(1),
  numeroCheque: z.string().trim().optional(),
});

// "destino" viene del select del formulario: vacio, "taller" o el id de una
// cotizacion.
function leerDestino(formData: FormData) {
  const destino = String(formData.get("destino") ?? "");
  return destino === "taller"
    ? { cotizacionId: null, esTaller: true }
    : { cotizacionId: z.string().uuid().safeParse(destino).success ? destino : null, esTaller: false };
}

export type MovimientoState = { error?: string; ok?: boolean } | undefined;


function parsearCheques(formData: FormData): {
  cheques?: z.infer<typeof LineaChequeSchema>[];
  error?: string;
} {
  const raw = formData.get("chequesJson");
  if (!raw || typeof raw !== "string") return { cheques: undefined };

  let lista: unknown;
  try {
    lista = JSON.parse(raw);
  } catch {
    return { error: "Cheques invalidos." };
  }

  const parsed = z.array(LineaChequeSchema).safeParse(lista);
  if (!parsed.success) return { error: "Cheques invalidos." };

  return { cheques: parsed.data };
}

export async function crearMovimientoAction(
  tipo: "ingreso" | "egreso",
  _prevState: MovimientoState,
  formData: FormData,
): Promise<MovimientoState> {
  const parsed = MovimientoSchema.safeParse({
    fecha: formData.get("fecha"),
    concepto: formData.get("concepto"),
    clienteProveedor: formData.get("clienteProveedor"),
    categoriaMovimientoId: formData.get("categoriaMovimientoId"),
    documento: formData.get("documento"),
    tipoDocumento: formData.get("tipoDocumento"),
    valor: formData.get("valor"),
    tipoPago: formData.get("tipoPago"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  const { cheques, error: chequesError } = parsearCheques(formData);
  if (chequesError) return { error: chequesError };

  try {
    await crearMovimiento({ tipo, ...parsed.data, cheques, destino: leerDestino(formData) });
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al guardar el movimiento.",
    };
  }

  revalidatePath(`/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`);
  // Una venta de meson descuenta stock: hay que refrescar las pantallas
  // que lo muestran, o siguen con el numero viejo.
  revalidarStock();
  return { ok: true };
}

export async function actualizarMovimientoAction(
  tipo: "ingreso" | "egreso",
  id: string,
  _prevState: MovimientoState,
  formData: FormData,
): Promise<MovimientoState> {
  const parsed = MovimientoSchema.safeParse({
    fecha: formData.get("fecha"),
    concepto: formData.get("concepto"),
    clienteProveedor: formData.get("clienteProveedor"),
    categoriaMovimientoId: formData.get("categoriaMovimientoId"),
    documento: formData.get("documento"),
    tipoDocumento: formData.get("tipoDocumento"),
    valor: formData.get("valor"),
    tipoPago: formData.get("tipoPago"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  const { cheques, error: chequesError } = parsearCheques(formData);
  if (chequesError) return { error: chequesError };

  try {
    await actualizarMovimiento(id, { ...parsed.data, cheques, destino: leerDestino(formData) });
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al guardar los cambios.",
    };
  }

  revalidatePath(`/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`);
  // Una venta de meson descuenta stock: hay que refrescar las pantallas
  // que lo muestran, o siguen con el numero viejo.
  revalidarStock();
  return { ok: true };
}

export async function eliminarMovimientoAction(
  tipo: "ingreso" | "egreso",
  id: string,
) {
  await eliminarMovimiento(id);
  revalidatePath(`/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`);
  // Una venta de meson descuenta stock: hay que refrescar las pantallas
  // que lo muestran, o siguen con el numero viejo.
  revalidarStock();
}

export async function eliminarMovimientoYVolverAction(
  tipo: "ingreso" | "egreso",
  id: string,
) {
  await eliminarMovimiento(id);
  revalidatePath(`/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`);
  // Una venta de meson descuenta stock: hay que refrescar las pantallas
  // que lo muestran, o siguen con el numero viejo.
  revalidarStock();
  redirect(`/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`);
}

export async function crearCategoriaNegocioAction(
  tipo: "ingreso" | "egreso",
  _prev: { error?: string; ok?: boolean } | undefined,
  formData: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  try {
    await crearCategoriaNegocio(tipo, String(formData.get("nombre") ?? ""));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear la categoría." };
  }
  revalidatePath(`/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`);
  return { ok: true };
}
