"use server";

import { revalidatePath } from "next/cache";
import { recuperarAviso, resolverAviso, type Resolucion } from "@/lib/services/bandeja";

export async function recuperarAvisoAction(id: string) {
  await recuperarAviso(id);
  revalidatePath("/bandeja");
}

export type BandejaState = { error?: string; ok?: boolean } | undefined;

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim();
const numero = (fd: FormData, campo: string) => {
  const t = texto(fd, campo).replace(/\./g, "").replace(",", ".");
  return t === "" ? undefined : Number(t);
};

export async function resolverAvisoAction(id: string, _prev: BandejaState, fd: FormData): Promise<BandejaState> {
  const accion = texto(fd, "accion");
  const fecha = texto(fd, "fecha");
  const concepto = texto(fd, "concepto");
  const cuentaId = texto(fd, "cuentaId");
  const categoriaId = texto(fd, "categoriaId");

  const pide = (cond: boolean, mensaje: string) => {
    if (!cond) throw new Error(mensaje);
  };

  try {
    let r: Resolucion;
    switch (accion) {
      case "descartar":
        r = { accion };
        break;
      case "personal":
        pide(/^\d{4}-\d{2}-\d{2}$/.test(fecha), "Falta la fecha.");
        pide(!!cuentaId, "Elige la cuenta.");
        pide(!!categoriaId, "Elige la categoría.");
        pide(concepto.length > 0, "Escribe qué fue.");
        r = { accion, fecha, concepto, categoriaId, cuentaId, cuotas: numero(fd, "cuotas"), valorCuota: numero(fd, "valorCuota") };
        break;
      case "negocio": {
        pide(/^\d{4}-\d{2}-\d{2}$/.test(fecha), "Falta la fecha.");
        pide(!!cuentaId, "Elige la cuenta.");
        pide(!!categoriaId, "Elige la categoría.");
        pide(concepto.length > 0, "Escribe qué fue.");
        const destino = texto(fd, "destino");
        const documento = texto(fd, "documento");
        pide(["factura", "boleta", "sin_documento"].includes(documento), "Elige el documento.");
        r = {
          accion,
          fecha,
          concepto,
          categoriaId,
          cuentaId,
          documento: documento as "factura" | "boleta" | "sin_documento",
          cotizacionId: destino && destino !== "taller" ? destino : null,
          esTaller: destino === "taller",
        };
        break;
      }
      case "ya_anotado":
        pide(!!texto(fd, "movimientoId"), "Elige el gasto que ya anotaste.");
        pide(!!cuentaId, "Elige la cuenta.");
        r = { accion, movimientoId: texto(fd, "movimientoId"), cuentaId };
        break;
      case "entre_cuentas":
        pide(/^\d{4}-\d{2}-\d{2}$/.test(fecha), "Falta la fecha.");
        pide(!!texto(fd, "origenId") && !!texto(fd, "destinoId"), "Elige de qué cuenta a cuál.");
        r = {
          accion,
          fecha,
          concepto,
          origenId: texto(fd, "origenId"),
          destinoId: texto(fd, "destinoId"),
          categoriaId: texto(fd, "categoriaTransferenciaId") || undefined,
        };
        break;
      case "cobro":
        pide(/^\d{4}-\d{2}-\d{2}$/.test(fecha), "Falta la fecha.");
        pide(!!texto(fd, "cotizacionId"), "Elige la cotización.");
        pide(!!categoriaId, "Elige la categoría del cobro.");
        pide(!!cuentaId, "Elige la cuenta donde cayó el pago.");
        r = {
          accion,
          fecha,
          cotizacionId: texto(fd, "cotizacionId"),
          tipo: (["anticipo", "saldo", "total", "otro"].includes(texto(fd, "tipoCobro")) ? texto(fd, "tipoCobro") : "otro") as "anticipo" | "saldo" | "total" | "otro",
          categoriaId,
          cuentaId,
        };
        break;
      default:
        return { error: "Elige qué hacer con este aviso." };
    }
    await resolverAviso(id, r);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
  revalidatePath("/bandeja");
  revalidatePath("/personal");
  return { ok: true };
}
