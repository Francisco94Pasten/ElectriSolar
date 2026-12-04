"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { actualizarConfiguracion } from "@/lib/services/configuracion";

export type ConfiguracionState = { error?: string; ok?: boolean } | undefined;

const num = z.coerce.number().finite();
const texto = z.string().trim().nullish();

const Schema = z.object({
  margenMaterialesPct: num.min(0).max(500),
  manoDeObraPct: num.min(0).max(1000),
  anticipoPct: num.min(0).max(100, { message: "El anticipo no puede pasar de 100%." }),
  validezDias: num.int().min(1, { message: "La validez debe ser de al menos 1 día." }),
  ivaPct: num.min(0).max(100),
  ppmPct: num.min(0).max(100),
  diaVencimientoF29: num.int().min(1).max(31),
  usdClp: num.int().min(1, { message: "El valor del dólar no es válido." }).max(10000),
  agenteTopeMensualUsd: num.min(0, { message: "El tope de los agentes no puede ser negativo." }).max(10000),
  negocioNombre: z.string().trim().min(1, { message: "Falta el nombre del negocio." }),
  negocioRut: texto,
  negocioGiro: texto,
  negocioDireccion: texto,
  negocioFono: texto,
  negocioCorreo: texto,
  transferenciaBanco: texto,
  transferenciaTipoCuenta: texto,
  transferenciaNumero: texto,
  transferenciaTitular: texto,
  transferenciaRut: texto,
});

export async function guardarConfiguracionAction(
  _prev: ConfiguracionState,
  formData: FormData,
): Promise<ConfiguracionState> {
  const parsed = Schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  try {
    await actualizarConfiguracion(parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
  revalidatePath("/configuracion/negocio");
  return { ok: true };
}
