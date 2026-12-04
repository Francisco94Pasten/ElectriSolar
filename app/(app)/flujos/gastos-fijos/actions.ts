"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  crearGastoFijo,
  actualizarGastoFijo,
  cambiarEstadoGastoFijo,
  eliminarGastoFijo,
  generarEgresosDelMes,
  type EstadoGastoFijo,
} from "@/lib/services/gastosFijos";

// El input de duracionMeses no existe en el DOM cuando duracionTipo es
// "indefinido" (se oculta condicionalmente) — FormData.get() entrega
// null en ese caso, no undefined, y z.string().optional() solo acepta
// undefined.
const nuloComoIndefinido = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === null ? undefined : v), schema);

const GastoFijoSchema = z.object({
  nombre: z.string().trim().min(2, { message: "Falta el nombre." }),
  categoriaMovimientoId: z.string().uuid({ message: "Elige una categoria." }),
  montoMensual: z.string().trim().min(1, { message: "Falta el monto." }),
  fechaInicio: z.string().min(1, { message: "Falta la fecha de inicio." }),
  duracionTipo: z.enum(["meses", "indefinido"]),
  duracionMeses: nuloComoIndefinido(z.string().trim().optional()),
  cuentaPersonalId: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().uuid().optional()),
  automatico: z.boolean(),
  moneda: z.enum(["CLP", "UF"]).catch("CLP"),
  diaVencimiento: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(1).max(31).optional()),
  montoUf: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().trim().optional()),
});

export type GastoFijoState = { error?: string; ok?: boolean } | undefined;

type Ambito = "negocio" | "personal";
const leerAmbito = (formData: FormData): Ambito => (formData.get("ambito") === "personal" ? "personal" : "negocio");
const rutaDe = (ambito: Ambito) => (ambito === "personal" ? "/personal/fijos" : "/flujos/gastos-fijos");
function revalidarGastosFijos() {
  revalidatePath("/flujos/gastos-fijos");
  revalidatePath("/personal/fijos");
}

export async function crearGastoFijoAction(
  _prevState: GastoFijoState,
  formData: FormData,
): Promise<GastoFijoState> {
  const parsed = GastoFijoSchema.safeParse({
    nombre: formData.get("nombre"),
    categoriaMovimientoId: formData.get("categoriaMovimientoId"),
    montoMensual: formData.get("montoMensual"),
    fechaInicio: formData.get("fechaInicio"),
    duracionTipo: formData.get("duracionTipo"),
    duracionMeses: formData.get("duracionMeses"),
    cuentaPersonalId: formData.get("cuentaPersonalId"),
    automatico: formData.get("automatico") === "on",
    moneda: formData.get("moneda"),
    diaVencimiento: formData.get("diaVencimiento"),
    montoUf: formData.get("montoUf"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }
  if (parsed.data.duracionTipo === "meses" && !parsed.data.duracionMeses) {
    return { error: "Indica el numero de meses/cuotas." };
  }

  try {
    await crearGastoFijo({ ...parsed.data, ambito: leerAmbito(formData) });
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al crear el gasto fijo.",
    };
  }

  revalidarGastosFijos();
  return { ok: true };
}

export async function actualizarGastoFijoAction(
  id: string,
  _prevState: GastoFijoState,
  formData: FormData,
): Promise<GastoFijoState> {
  const parsed = GastoFijoSchema.safeParse({
    nombre: formData.get("nombre"),
    categoriaMovimientoId: formData.get("categoriaMovimientoId"),
    montoMensual: formData.get("montoMensual"),
    fechaInicio: formData.get("fechaInicio"),
    duracionTipo: formData.get("duracionTipo"),
    duracionMeses: formData.get("duracionMeses"),
    cuentaPersonalId: formData.get("cuentaPersonalId"),
    automatico: formData.get("automatico") === "on",
    moneda: formData.get("moneda"),
    diaVencimiento: formData.get("diaVencimiento"),
    montoUf: formData.get("montoUf"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }
  if (parsed.data.duracionTipo === "meses" && !parsed.data.duracionMeses) {
    return { error: "Indica el numero de meses/cuotas." };
  }

  try {
    await actualizarGastoFijo(id, parsed.data);
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al guardar los cambios.",
    };
  }

  revalidarGastosFijos();
  return { ok: true };
}

export async function cambiarEstadoGastoFijoAction(
  id: string,
  estado: EstadoGastoFijo,
) {
  await cambiarEstadoGastoFijo(id, estado);
  revalidarGastosFijos();
}

export async function eliminarGastoFijoAction(ambito: Ambito, id: string) {
  await eliminarGastoFijo(id);
  revalidarGastosFijos();
  redirect(rutaDe(ambito));
}

export async function generarEgresosDelMesAction(ambito: Ambito = "negocio") {
  const resumen = await generarEgresosDelMes(ambito);
  revalidarGastosFijos();
  revalidatePath("/flujos/egresos");
  revalidatePath("/personal");
  return resumen;
}
