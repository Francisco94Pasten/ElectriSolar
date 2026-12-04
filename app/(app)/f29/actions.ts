"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { quitarPagoF29, registrarPagoF29 } from "@/lib/services/f29";

export type PagoF29State = { error?: string; ok?: boolean } | undefined;

const Schema = z.object({
  fechaPago: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Falta la fecha de pago." }),
  monto: z.coerce.number().finite().min(0, { message: "El monto pagado no puede ser negativo." }),
  nota: z.string().trim().nullish(),
});

export async function registrarPagoF29Action(
  anio: number,
  mes: number,
  _prev: PagoF29State,
  formData: FormData,
): Promise<PagoF29State> {
  const parsed = Schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  try {
    await registrarPagoF29(anio, mes, parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar el pago." };
  }
  revalidatePath("/f29");
  return { ok: true };
}

export async function quitarPagoF29Action(anio: number, mes: number) {
  await quitarPagoF29(anio, mes);
  revalidatePath("/f29");
}
