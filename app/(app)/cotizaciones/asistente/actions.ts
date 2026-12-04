"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AgenteError, ejecutarTurno } from "@/lib/agentes/cotizaciones/agente";
import { crearCotizacionDesdeBorrador } from "@/lib/agentes/cotizaciones/conversaciones";

export type AsistenteState = { error?: string; ok?: boolean } | undefined;

export async function enviarMensajeAction(
  conversacionId: string | null,
  _prev: AsistenteState,
  formData: FormData,
): Promise<AsistenteState> {
  const archivos = formData.getAll("archivos").filter((a): a is File => a instanceof File && a.size > 0);
  let id: string;
  try {
    ({ conversacionId: id } = await ejecutarTurno({
      conversacionId,
      texto: String(formData.get("texto") ?? ""),
      archivos,
    }));
  } catch (e) {
    if (e instanceof AgenteError) return { error: e.message };
    console.error("Asistente de cotizaciones:", e);
    return { error: "El asistente tuvo un problema inesperado. Intenta de nuevo." };
  }
  revalidatePath("/cotizaciones/asistente");
  // La conversacion nueva recien tiene numero: se abre su pagina.
  if (!conversacionId) redirect(`/cotizaciones/asistente?c=${id}`);
  return { ok: true };
}

export async function crearDesdeBorradorAction(
  conversacionId: string,
  _prev: AsistenteState,
  formData: FormData,
): Promise<AsistenteState> {
  const clienteId = String(formData.get("clienteId") ?? "");
  let cotizacionId: string;
  try {
    cotizacionId = (await crearCotizacionDesdeBorrador(conversacionId, clienteId || null)).id;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear la cotización." };
  }
  revalidatePath("/cotizaciones");
  redirect(`/cotizaciones/${cotizacionId}`);
}
