import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";

// Sesion se cierra sola tras este tiempo sin actividad (paginas visitadas).
const LIMITE_INACTIVIDAD_MINUTOS = 240; // 4 horas

export type Rol = "administrador" | "oficina" | "taller";

export type Session = {
  userId: string;
  email: string;
  nombre: string;
  rol: Rol;
};

// Jerarquia: administrador > oficina > taller. Usada por requireRol para
// decidir si el rol de la sesion alcanza el minimo pedido por el modulo.
const NIVEL_ROL: Record<Rol, number> = {
  taller: 0,
  oficina: 1,
  administrador: 2,
};

// Sesion "prestada": el asistente por Telegram no trae cookies, asi que ejecuta
// las acciones como el administrador dueño, pero SOLO dentro de este bloque y
// solo despues de comprobar el secreto del webhook y el chat autorizado.
const sesionPrestada = new AsyncLocalStorage<Session>();
export function ejecutarComoSesion<T>(sesion: Session, fn: () => Promise<T>): Promise<T> {
  return sesionPrestada.run(sesion, fn);
}

// cache() memoiza por render pass: se puede llamar varias veces en la misma
// request (layout + page + componentes) sin repetir la consulta.
export const verifySession = cache(async (): Promise<Session> => {
  const prestada = sesionPrestada.getStore();
  if (prestada) return prestada;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  if (!profile || !profile.activo) {
    await supabase.auth.signOut();
    redirect("/login");
  }

  if (profile.ultimoAcceso) {
    const minutosInactivo =
      (Date.now() - profile.ultimoAcceso.getTime()) / 60_000;
    if (minutosInactivo > LIMITE_INACTIVIDAD_MINUTOS) {
      await supabase.auth.signOut();
      redirect("/login?expirada=1");
    }
  }

  await db
    .update(profiles)
    .set({ ultimoAcceso: new Date() })
    .where(eq(profiles.id, profile.id));

  return {
    userId: profile.id,
    email: profile.email,
    nombre: profile.nombre,
    rol: profile.rol,
  };
});

// Verificacion de rol minimo del lado servidor — nunca confiar solo en
// ocultar el boton/link en el frontend. Cada funcion de servicio llama a
// esto (o a requireAdmin) antes de leer o escribir datos sensibles al rol.
export async function requireRol(minimo: Rol): Promise<Session> {
  const session = await verifySession();
  if (NIVEL_ROL[session.rol] < NIVEL_ROL[minimo]) {
    redirect("/dashboard");
  }
  return session;
}

// Para pantallas/acciones exclusivas de administrador.
export async function requireAdmin(): Promise<Session> {
  return requireRol("administrador");
}
