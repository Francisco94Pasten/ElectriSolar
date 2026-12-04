import "server-only";
import { db } from "@/lib/db";
import { intentosLogin } from "@/lib/db/schema";
import { and, eq, gt } from "drizzle-orm";

const VENTANA_MINUTOS = 15;
const MAX_INTENTOS_FALLIDOS = 5;
const BLOQUEO_MINUTOS = 15;

export async function estaBloqueado(email: string) {
  const desde = new Date(Date.now() - VENTANA_MINUTOS * 60_000);

  const intentos = await db
    .select()
    .from(intentosLogin)
    .where(
      and(eq(intentosLogin.email, email), gt(intentosLogin.createdAt, desde)),
    );

  const fallidos = intentos
    .filter((i) => !i.exitoso)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  if (fallidos.length < MAX_INTENTOS_FALLIDOS) return false;

  const minutosDesdeUltimoFallido =
    (Date.now() - fallidos[0].createdAt.getTime()) / 60_000;

  return minutosDesdeUltimoFallido < BLOQUEO_MINUTOS;
}

export async function registrarIntento(
  email: string,
  ip: string | null,
  exitoso: boolean,
) {
  await db.insert(intentosLogin).values({ email, ip, exitoso });
}
