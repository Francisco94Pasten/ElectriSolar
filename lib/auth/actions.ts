"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";
import { estaBloqueado, registrarIntento } from "./lockout";
import { verifySession } from "./dal";
import { registrarAuditoria } from "@/lib/audit";

const LoginSchema = z.object({
  email: z.string().trim().email({ message: "Ingresa un email valido." }),
  password: z.string().min(1, { message: "Ingresa tu contrasena." }),
});

export type LoginState = { error?: string } | undefined;

export async function login(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "Ingresa un email y contrasena validos." };
  }

  const { email, password } = parsed.data;
  const ip = (await headers()).get("x-forwarded-for");

  if (await estaBloqueado(email)) {
    return {
      error:
        "Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    await registrarIntento(email, ip, false);
    // Si Supabase no responde o rechaza la configuracion (URL o clave anon
    // mal puestas en Vercel), decirlo en vez de culpar a la contrasena.
    if (error && error.code !== "invalid_credentials" && error.status !== 400) {
      console.error("[login] error de Supabase:", error.status, error.message);
      return {
        error: `No se pudo conectar con el sistema de usuarios (detalle: ${error.status ?? ""} ${error.message}).`,
      };
    }
    return { error: "Email o contrasena incorrectos." };
  }

  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, data.user.id))
    .limit(1);

  if (!profile || !profile.activo) {
    await supabase.auth.signOut();
    await registrarIntento(email, ip, false);
    return { error: "Esta cuenta no tiene acceso al sistema." };
  }

  await registrarIntento(email, ip, true);
  await db
    .update(profiles)
    .set({ ultimoAcceso: new Date() })
    .where(eq(profiles.id, profile.id));
  await registrarAuditoria({
    profileId: profile.id,
    accion: "login",
    entidad: "sesion",
    entidadId: profile.id,
  });

  redirect("/dashboard");
}

// El logout vive en app/api/logout/route.ts (Route Handler, no Server
// Action) — ver el comentario en ese archivo para el motivo.

async function obtenerOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

const RecuperarSchema = z.object({
  email: z.string().trim().email({ message: "Ingresa un email valido." }),
});

export type RecuperarState = { ok?: boolean; error?: string } | undefined;

// Siempre responde con el mismo mensaje exista o no la cuenta — no se
// debe revelar por este medio que emails estan registrados en el
// sistema. resetPasswordForEmail de Supabase ya no lanza error si el
// email no existe, asi que esto es principalmente por si falla la red.
export async function solicitarRecuperacion(
  _prevState: RecuperarState,
  formData: FormData,
): Promise<RecuperarState> {
  const parsed = RecuperarSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { error: "Ingresa un email valido." };
  }

  const origin = await obtenerOrigin();
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/confirm`,
  });

  return { ok: true };
}

const NuevaPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, { message: "La contrasena debe tener al menos 8 caracteres." }),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Las contrasenas no coinciden.",
    path: ["confirmPassword"],
  });

export type NuevaPasswordState = { error?: string } | undefined;

// Se llama ya con la sesion de recuperacion activa (establecida por
// app/auth/confirm/route.ts al canjear el link del correo).
export async function actualizarPasswordRecuperacion(
  _prevState: NuevaPasswordState,
  formData: FormData,
): Promise<NuevaPasswordState> {
  const parsed = NuevaPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      error: "No se pudo actualizar la contrasena. Pide un nuevo link de recuperacion.",
    };
  }

  await registrarAuditoria({
    profileId: data.user.id,
    accion: "recuperar_password",
    entidad: "sesion",
    entidadId: data.user.id,
  });

  redirect("/dashboard");
}

const CambiarPasswordSchema = z
  .object({
    passwordActual: z.string().min(1, { message: "Ingresa tu contrasena actual." }),
    passwordNueva: z
      .string()
      .min(8, { message: "La contrasena nueva debe tener al menos 8 caracteres." }),
    confirmPassword: z.string(),
  })
  .refine((v) => v.passwordNueva === v.confirmPassword, {
    message: "Las contrasenas nuevas no coinciden.",
    path: ["confirmPassword"],
  });

export type CambiarPasswordState = { error?: string; ok?: boolean } | undefined;

// Disponible para cualquier rol logueado (no solo administrador) — cada
// quien cambia su propia contrasena, con la anterior como verificacion.
// Supabase no tiene un endpoint de "solo verificar contrasena", asi que
// se reautentica con signInWithPassword para confirmarla antes de
// aplicar el cambio.
export async function cambiarMiPassword(
  _prevState: CambiarPasswordState,
  formData: FormData,
): Promise<CambiarPasswordState> {
  const parsed = CambiarPasswordSchema.safeParse({
    passwordActual: formData.get("passwordActual"),
    passwordNueva: formData.get("passwordNueva"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos invalidos." };
  }

  const session = await verifySession();
  const supabase = await createClient();

  const { error: errorVerificacion } = await supabase.auth.signInWithPassword({
    email: session.email,
    password: parsed.data.passwordActual,
  });
  if (errorVerificacion) {
    return { error: "La contrasena actual no es correcta." };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.passwordNueva,
  });
  if (error) {
    return { error: "No se pudo actualizar la contrasena." };
  }

  await registrarAuditoria({
    profileId: session.userId,
    accion: "cambiar_password",
    entidad: "sesion",
    entidadId: session.userId,
  });

  return { ok: true };
}
