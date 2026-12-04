"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  crearCliente,
  actualizarCliente,
  eliminarCliente,
} from "@/lib/services/clientes";

const ClienteSchema = z.object({
  nombre: z.string().trim().min(2, { message: "Falta el nombre." }),
  razonSocial: z.string().trim().optional(),
  giro: z.string().trim().optional(),
  contacto: z.string().trim().optional(),
  rut: z.string().trim().optional(),
  telefono: z.string().trim().optional(),
  direccion: z.string().trim().optional(),
  comuna: z.string().trim().optional(),
  ciudad: z.string().trim().optional(),
  email: z.string().trim().optional(),
});

export type ClienteState = { error?: string; ok?: boolean } | undefined;

function leerFormData(formData: FormData) {
  return {
    nombre: formData.get("nombre"),
    razonSocial: formData.get("razonSocial"),
    giro: formData.get("giro"),
    contacto: formData.get("contacto"),
    rut: formData.get("rut"),
    telefono: formData.get("telefono"),
    direccion: formData.get("direccion"),
    comuna: formData.get("comuna"),
    ciudad: formData.get("ciudad"),
    email: formData.get("email"),
  };
}

export async function crearClienteAction(
  _prevState: ClienteState,
  formData: FormData,
): Promise<ClienteState> {
  const parsed = ClienteSchema.safeParse(leerFormData(formData));

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  try {
    await crearCliente(parsed.data);
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al crear el cliente.",
    };
  }

  revalidatePath("/clientes");
  return { ok: true };
}

export async function actualizarClienteAction(
  id: string,
  _prevState: ClienteState,
  formData: FormData,
): Promise<ClienteState> {
  const parsed = ClienteSchema.safeParse(leerFormData(formData));

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  try {
    await actualizarCliente(id, parsed.data);
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al actualizar el cliente.",
    };
  }

  revalidatePath("/clientes");
  return { ok: true };
}

export async function eliminarClienteAction(id: string) {
  await eliminarCliente(id);
  revalidatePath("/clientes");
}

export async function eliminarClienteYVolverAction(id: string) {
  await eliminarCliente(id);
  revalidatePath("/clientes");
  redirect("/clientes");
}
