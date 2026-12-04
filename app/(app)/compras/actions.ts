"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { anularCompra, descartarInventario, usarInventario } from "@/lib/services/compras";

export async function anularCompraAction(id: string) {
  try {
    await anularCompra(id);
  } catch (e) {
    redirect(`/compras/facturas/${id}?error=${encodeURIComponent(e instanceof Error ? e.message : "No se pudo anular.")}`);
  }
  revalidatePath("/compras/facturas");
  revalidatePath("/inventario");
  redirect("/compras/facturas");
}

export async function usarInventarioAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const cotizacionId = String(formData.get("cotizacionId") ?? "");
  const cantidad = Number(String(formData.get("cantidad") ?? "").replace(",", "."));
  try {
    if (!cotizacionId) throw new Error("Elige la cotización.");
    await usarInventario(itemId, cotizacionId, cantidad);
  } catch (e) {
    redirect(`/inventario?error=${encodeURIComponent(e instanceof Error ? e.message : "No se pudo.")}`);
  }
  revalidatePath("/inventario");
  redirect("/inventario?ok=1");
}

export async function descartarInventarioAction(itemId: string) {
  await descartarInventario(itemId);
  revalidatePath("/inventario");
  redirect("/inventario");
}
