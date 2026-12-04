"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizarProveedor, crearProveedor } from "@/lib/services/proveedores";

export type ProveedorState = { error?: string; ok?: boolean } | undefined;

const texto = z.string().trim().nullish();

const Schema = z.object({
  nombre: z.string().trim().min(2, { message: "Falta el nombre." }),
  rut: texto,
  correo: z.string().trim().email({ message: "El correo no es válido." }).or(z.literal("")).nullish(),
  contacto: texto,
  telefono: texto,
  direccion: texto,
  descuentoPct: z.string().trim().nullish(),
  banco: texto,
  tipoCuenta: texto,
  numeroCuenta: texto,
  titular: texto,
  rutTitular: texto,
});

function leer(formData: FormData) {
  const datos = Object.fromEntries(formData);
  const parsed = Schema.safeParse(datos);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." } as const;
  const descuento = parsed.data.descuentoPct?.replace(",", ".");
  if (descuento && !(Number(descuento) >= 0 && Number(descuento) <= 100)) {
    return { error: "El descuento debe ser un porcentaje entre 0 y 100." } as const;
  }
  return { datos: { ...parsed.data, descuentoPct: descuento || null }, activo: datos.activo === "on" } as const;
}

export async function crearProveedorAction(_prev: ProveedorState, formData: FormData): Promise<ProveedorState> {
  const r = leer(formData);
  if ("error" in r) return { error: r.error };
  try {
    await crearProveedor(r.datos);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear el proveedor." };
  }
  revalidatePath("/proveedores");
  redirect("/proveedores");
}

export async function actualizarProveedorAction(
  id: string,
  _prev: ProveedorState,
  formData: FormData,
): Promise<ProveedorState> {
  const r = leer(formData);
  if ("error" in r) return { error: r.error };
  try {
    await actualizarProveedor(id, { ...r.datos, activo: r.activo });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar el proveedor." };
  }
  revalidatePath("/proveedores");
  revalidatePath(`/proveedores/${id}`);
  return { ok: true };
}
