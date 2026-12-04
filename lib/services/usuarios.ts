import "server-only";
import { eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";

export async function listarUsuarios() {
  await requireAdmin();
  return db.select().from(profiles).orderBy(profiles.createdAt);
}

export async function crearUsuario(input: {
  nombre: string;
  email: string;
  password: string;
  rol: "administrador" | "oficina" | "taller";
}) {
  const session = await requireAdmin();

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
  });

  if (error || !data.user) {
    throw new Error(
      error?.message ?? "No se pudo crear el usuario en Supabase Auth.",
    );
  }

  await db.insert(profiles).values({
    id: data.user.id,
    nombre: input.nombre,
    email: input.email,
    rol: input.rol,
  });

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_usuario",
    entidad: "profiles",
    entidadId: data.user.id,
    detalle: { email: input.email, rol: input.rol },
  });
}

export async function cambiarEstadoUsuario(
  profileId: string,
  activo: boolean,
) {
  const session = await requireAdmin();

  await db.update(profiles).set({ activo }).where(eq(profiles.id, profileId));

  await registrarAuditoria({
    profileId: session.userId,
    accion: activo ? "activar_usuario" : "desactivar_usuario",
    entidad: "profiles",
    entidadId: profileId,
  });
}

// Nunca se puede eliminar una cuenta administradora por aca — es una
// proteccion de servidor, no solo el boton oculto en la UI, para que un
// error humano no deje el sistema sin ningun admin. Borra el usuario de
// Supabase Auth (la fila de profiles cae en cascada via la FK).
export async function eliminarUsuario(profileId: string) {
  const session = await requireAdmin();

  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  if (!profile) return;

  if (profile.rol === "administrador") {
    throw new Error("No se puede eliminar una cuenta de administrador.");
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(profileId);
  if (error) {
    throw new Error(error.message ?? "No se pudo eliminar el usuario.");
  }

  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_usuario",
    entidad: "profiles",
    entidadId: profileId,
    detalle: { email: profile.email, rol: profile.rol },
  });
}
