"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  crearUsuario,
  cambiarEstadoUsuario,
  eliminarUsuario,
} from "@/lib/services/usuarios";

const CrearUsuarioSchema = z.object({
  nombre: z.string().trim().min(2, { message: "Nombre muy corto." }),
  email: z.string().trim().email({ message: "Email invalido." }),
  password: z
    .string()
    .min(8, { message: "La contrasena debe tener al menos 8 caracteres." }),
  rol: z.enum(["administrador", "oficina", "taller"]),
});

export type CrearUsuarioState = { error?: string; ok?: boolean } | undefined;

export async function crearUsuarioAction(
  _prevState: CrearUsuarioState,
  formData: FormData,
): Promise<CrearUsuarioState> {
  const parsed = CrearUsuarioSchema.safeParse({
    nombre: formData.get("nombre"),
    email: formData.get("email"),
    password: formData.get("password"),
    rol: formData.get("rol"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  try {
    await crearUsuario(parsed.data);
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Error al crear el usuario.",
    };
  }

  revalidatePath("/configuracion/usuarios");
  return { ok: true };
}

export async function toggleUsuarioAction(
  profileId: string,
  activo: boolean,
) {
  await cambiarEstadoUsuario(profileId, activo);
  revalidatePath("/configuracion/usuarios");
}

export async function eliminarUsuarioAction(profileId: string) {
  await eliminarUsuario(profileId);
  revalidatePath("/configuracion/usuarios");
}
