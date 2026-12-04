"use server";

import { revalidatePath } from "next/cache";
import { listarMisNotificaciones, marcarNotificacionesLeidas } from "@/lib/services/notificaciones";

// Marca leidas las notificaciones del usuario actual (todas, o las que se
// indiquen). revalidatePath("/", "layout") porque la campanita vive en el
// layout de la app, no en una pagina puntual.
export async function marcarNotificacionesLeidasAction(ids?: string[]) {
  await marcarNotificacionesLeidas(ids);
  revalidatePath("/", "layout");
}

// Consulta liviana que la campanita repite cada 30 segundos para avisar
// (con sonido) sin tener que cambiar de pagina (2026-10-06).
export async function misNotificacionesAction() {
  return listarMisNotificaciones();
}
