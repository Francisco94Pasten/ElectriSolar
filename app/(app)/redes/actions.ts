"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  actualizarPublicacion,
  agregarImagenesPublicacion,
  cambiarEstadoPublicacion,
  crearPublicacion,
  eliminarPublicacion,
  quitarImagenPublicacion,
  type EstadoPublicacion,
  type PublicacionInput,
} from "@/lib/services/redes";

export type PublicacionState = { error?: string; ok?: boolean } | undefined;

const entero = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v)))
  .pipe(z.number().int().min(0).nullable());

const Schema = z.object({
  titulo: z.string().trim().min(2, { message: "Falta el título." }),
  texto: z.string(),
  hashtags: z.string().trim().nullish(),
  estado: z.enum(["idea", "borrador", "programada", "publicada"]),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).nullish(),
  hora: z.string().regex(/^\d{2}:\d{2}$/).or(z.literal("")).nullish(),
  cotizacionId: z.string().uuid().or(z.literal("")).nullish(),
  urlPublicacion: z.string().trim().nullish(),
  alcance: entero,
  interacciones: entero,
  notas: z.string().trim().nullish(),
});

function leer(formData: FormData): PublicacionInput | { error: string } {
  const parsed = Schema.safeParse({
    titulo: formData.get("titulo") ?? "",
    texto: formData.get("texto") ?? "",
    hashtags: formData.get("hashtags"),
    estado: formData.get("estado"),
    fecha: formData.get("fecha"),
    hora: formData.get("hora"),
    cotizacionId: formData.get("cotizacionId"),
    urlPublicacion: formData.get("urlPublicacion"),
    alcance: formData.get("alcance") ?? "",
    interacciones: formData.get("interacciones") ?? "",
    notas: formData.get("notas"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  return { ...parsed.data, redes: formData.getAll("redes").map(String) } as PublicacionInput;
}

export async function crearPublicacionAction(_prev: PublicacionState, formData: FormData): Promise<PublicacionState> {
  const input = leer(formData);
  if ("error" in input) return { error: input.error };
  let id: string;
  try {
    id = (await crearPublicacion(input)).id;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear la publicación." };
  }
  revalidatePath("/redes");
  redirect(`/redes/${id}`);
}

export async function actualizarPublicacionAction(
  id: string,
  _prev: PublicacionState,
  formData: FormData,
): Promise<PublicacionState> {
  const input = leer(formData);
  if ("error" in input) return { error: input.error };
  try {
    await actualizarPublicacion(id, input);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar la publicación." };
  }
  revalidatePath("/redes");
  revalidatePath(`/redes/${id}`);
  return { ok: true };
}

export async function cambiarEstadoPublicacionAction(id: string, estado: EstadoPublicacion) {
  await cambiarEstadoPublicacion(id, estado);
  revalidatePath("/redes");
  revalidatePath(`/redes/${id}`);
}

export async function eliminarPublicacionAction(id: string) {
  await eliminarPublicacion(id);
  revalidatePath("/redes");
  redirect("/redes");
}

export async function subirImagenesAction(
  id: string,
  _prev: PublicacionState,
  formData: FormData,
): Promise<PublicacionState> {
  const archivos = formData.getAll("archivos").filter((a): a is File => a instanceof File && a.size > 0);
  if (archivos.length === 0) return { error: "Elige al menos una imagen." };
  try {
    await agregarImagenesPublicacion(id, archivos);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudieron subir las imágenes." };
  }
  revalidatePath(`/redes/${id}`);
  return { ok: true };
}

export async function quitarImagenAction(id: string, ruta: string) {
  await quitarImagenPublicacion(id, ruta);
  revalidatePath(`/redes/${id}`);
}
