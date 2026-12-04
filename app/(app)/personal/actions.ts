"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  actualizarCuentaPersonal,
  asignarCuentaMovimiento,
  crearCategoriaPersonal,
  crearCuentaPersonal,
  crearMovimientoPersonal,
  crearTransferenciaPersonal,
  eliminarMovimientoPersonal,
  eliminarTransferenciaPersonal,
  guardarPresupuesto,
  guardarSaldoInicial,
  quitarCategoriaPersonal,
  quitarCuentaPersonal,
} from "@/lib/services/personal";
import { obtenerValorUf, pagarGastoFijoPersonal } from "@/lib/services/gastosFijos";

export type PersonalState = { error?: string; ok?: boolean; mensaje?: string } | undefined;

const MovimientoSchema = z.object({
  tipo: z.enum(["ingreso", "egreso"]),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Falta la fecha." }),
  concepto: z.string().trim().min(2, { message: "Falta el concepto." }),
  categoriaMovimientoId: z.string().uuid({ message: "Elige una categoría." }),
  valor: z.coerce.number().finite().positive({ message: "El valor debe ser mayor que cero." }),
  tipoPago: z.enum(["efectivo", "transferencia", "tarjeta", "cheque"], { message: "Elige cómo se pagó." }),
  cuentaPersonalId: z.string().uuid({ message: "Elige la cuenta." }),
  cuotas: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(1).max(60).optional()),
  valorCuota: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().positive().optional()),
});

export async function crearMovimientoPersonalAction(
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const parsed = MovimientoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await crearMovimientoPersonal(parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
  revalidatePath("/personal");
  return { ok: true };
}

export async function eliminarMovimientoPersonalAction(id: string) {
  await eliminarMovimientoPersonal(id);
  revalidatePath("/personal");
}

export async function guardarPresupuestoAction(
  anio: number,
  mes: number,
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const montos: { categoriaId: string; monto: number }[] = [];
  for (const [clave, valor] of formData.entries()) {
    if (!clave.startsWith("p_")) continue;
    const texto = String(valor).trim();
    const monto = texto === "" ? 0 : Number(texto.split(".").join("").replace(",", "."));
    if (!Number.isFinite(monto) || monto < 0) return { error: "Un presupuesto no es un monto válido." };
    montos.push({ categoriaId: clave.slice(2), monto });
  }
  try {
    const cambios = await guardarPresupuesto(anio, mes, montos);
    revalidatePath("/personal");
    return {
      ok: true,
      mensaje: cambios === 0 ? "No había cambios." : `Presupuesto guardado (${cambios} categoría${cambios === 1 ? "" : "s"}).`,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar el presupuesto." };
  }
}

const TransferenciaSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Falta la fecha." }),
  concepto: z.string().trim().optional(),
  cuentaOrigenId: z.string().uuid({ message: "Elige la cuenta de origen." }),
  cuentaDestinoId: z.string().uuid({ message: "Elige la cuenta de destino." }),
  categoriaId: z.string().uuid().optional().or(z.literal("")),
  monto: z.coerce.number().finite().positive({ message: "El monto debe ser mayor que cero." }),
});

export async function crearTransferenciaPersonalAction(
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const parsed = TransferenciaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await crearTransferenciaPersonal({ ...parsed.data, categoriaId: parsed.data.categoriaId || undefined });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
  revalidatePath("/personal");
  return { ok: true };
}

export async function eliminarTransferenciaPersonalAction(id: string) {
  await eliminarTransferenciaPersonal(id);
  revalidatePath("/personal");
}

const CategoriaSchema = z.object({
  tipo: z.enum(["egreso", "ingreso", "transferencia"], { message: "Elige el tipo de categoría." }),
  nombre: z.string().trim().min(2, { message: "Escribe el nombre de la categoría." }),
});

export async function crearCategoriaPersonalAction(
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const parsed = CategoriaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await crearCategoriaPersonal(parsed.data.tipo, parsed.data.nombre);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear la categoría." };
  }
  revalidatePath("/personal");
  return { ok: true, mensaje: "Categoría creada." };
}

export async function quitarCategoriaPersonalAction(
  tipo: "egreso" | "ingreso" | "transferencia",
  id: string,
) {
  await quitarCategoriaPersonal(tipo, id);
  revalidatePath("/personal");
}

export async function crearCuentaPersonalAction(
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const nombre = z.string().trim().min(2, { message: "Escribe el nombre de la cuenta." }).safeParse(formData.get("nombre"));
  if (!nombre.success) return { error: nombre.error.issues[0]?.message ?? "Datos inválidos." };
  const tipo = z.enum(["cuenta", "tarjeta", "linea"]).catch("cuenta").parse(formData.get("tipo"));
  try {
    await crearCuentaPersonal(nombre.data, tipo);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear la cuenta." };
  }
  revalidatePath("/personal");
  return { ok: true, mensaje: "Cuenta creada." };
}

export async function quitarCuentaPersonalAction(id: string) {
  await quitarCuentaPersonal(id);
  revalidatePath("/personal");
}

export async function guardarSaldoInicialAction(
  cuentaId: string,
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const texto = String(formData.get("saldo") ?? "").trim();
  const monto = texto === "" ? 0 : Number(texto.split(".").join("").replace(",", "."));
  const fecha = String(formData.get("fecha") ?? "");
  try {
    await guardarSaldoInicial(cuentaId, monto, fecha);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar el saldo." };
  }
  revalidatePath("/personal");
  return { ok: true, mensaje: "Saldo guardado." };
}

export async function asignarCuentaMovimientoAction(movimientoId: string, formData: FormData) {
  const cuentaId = z.string().uuid().safeParse(formData.get("cuentaId"));
  if (!cuentaId.success) return;
  await asignarCuentaMovimiento(movimientoId, cuentaId.data);
  revalidatePath("/personal");
}

const numeroOpcional = (v: FormDataEntryValue | null) => {
  const texto = String(v ?? "").trim();
  if (texto === "") return null;
  const n = Number(texto.split(".").join("").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

export async function actualizarCuentaAction(
  cuentaId: string,
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const tipo = z.enum(["cuenta", "tarjeta", "linea"]).safeParse(formData.get("tipo"));
  if (!tipo.success) return { error: "Elige el tipo de cuenta." };
  const diaCorte = numeroOpcional(formData.get("diaCorte"));
  const diaPago = numeroOpcional(formData.get("diaPago"));
  const cupo = numeroOpcional(formData.get("cupo"));
  if ([diaCorte, diaPago, cupo].some((n) => n !== null && Number.isNaN(n))) return { error: "Hay un número inválido." };
  try {
    await actualizarCuentaPersonal(cuentaId, { tipo: tipo.data, diaCorte, diaPago, cupo });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar la cuenta." };
  }
  revalidatePath("/personal");
  return { ok: true, mensaje: "Cuenta guardada." };
}

export async function pagarGastoFijoPersonalAction(
  gastoId: string,
  _prev: PersonalState,
  formData: FormData,
): Promise<PersonalState> {
  const parsed = z
    .object({
      cuentaId: z.string().uuid({ message: "Elige la cuenta con que pagaste." }),
      fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Falta la fecha." }),
      montoPesos: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), z.coerce.number().positive({ message: "El monto en pesos debe ser mayor que cero." }).optional()),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    const r = await pagarGastoFijoPersonal(gastoId, parsed.data.cuentaId, parsed.data.fecha, parsed.data.montoPesos);
    revalidatePath("/personal");
    revalidatePath("/personal/fijos");
    return { ok: true, mensaje: r.aviso ?? "Pago anotado." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo anotar el pago." };
  }
}

export async function valorUfAction(fecha: string) {
  return obtenerValorUf(fecha);
}
