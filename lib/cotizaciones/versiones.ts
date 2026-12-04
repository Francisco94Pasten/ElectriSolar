// Versión guardada de una cotización y su comparación con la actual. Código puro.

import type { DocumentoCotizacion, ResultadoCotizacion } from "./calculo";

export type SnapshotCotizacion = {
  cotizacion: {
    numero: string;
    fecha: string;
    validezDias: number;
    titulo: string;
    descripcion: string;
    documento: DocumentoCotizacion;
    margenPct: number;
    manoDeObraPct: number;
    manoDeObraManual: number | null;
    anticipoPct: number;
    ivaPct: number;
    // Ausentes en las versiones guardadas antes de existir esta opción (= se cobraban).
    incluyeMateriales?: boolean;
    incluyeManoDeObra?: boolean;
    melamina: string | null;
    espesorMelaminaMm: number;
    plazo: string | null;
    estado: string;
  };
  cliente: {
    nombre: string;
    razonSocial: string | null;
    rut: string | null;
    giro: string | null;
    direccion: string | null;
    comuna: string | null;
    ciudad: string | null;
    telefono: string | null;
    email: string | null;
  } | null;
  items: {
    id: string;
    mueble: string | null;
    material: string;
    detalle: string | null;
    unidad: string | null;
    cantidad: number;
    valorUnitario: number;
    esFlete: boolean;
    // Ausente en las versiones guardadas antes de existir los otros ítems.
    esOtro?: boolean;
    proveedor: string | null;
    comprado: boolean;
    precioRealConIva: number | null;
    compraConFactura: boolean | null;
  }[];
  imagenes: { tipo: "vista" | "ambientacion"; ruta: string; pie: string }[];
  resultado: ResultadoCotizacion;
};

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

// Lo que cambió entre la versión guardada y la cotización de hoy, en frases cortas.
export function compararSnapshots(antes: SnapshotCotizacion, ahora: SnapshotCotizacion): string[] {
  const cambios: string[] = [];
  const a = antes.cotizacion;
  const b = ahora.cotizacion;
  const campo = (nombre: string, x: unknown, y: unknown) => {
    if ((x ?? "") !== (y ?? "")) cambios.push(`${nombre}: «${x ?? "—"}» → «${y ?? "—"}»`);
  };
  campo("Título", a.titulo, b.titulo);
  if (a.descripcion.trim() !== b.descripcion.trim()) cambios.push("La descripción que ve el cliente cambió.");
  campo("Documento", a.documento, b.documento);
  campo("Plazo", a.plazo, b.plazo);
  campo("Validez (días)", a.validezDias, b.validezDias);
  campo("Margen de materiales (%)", a.margenPct, b.margenPct);
  campo("Mano de obra (%)", a.manoDeObraPct, b.manoDeObraPct);
  campo("Mano de obra ($)", a.manoDeObraManual, b.manoDeObraManual);
  campo("Anticipo (%)", a.anticipoPct, b.anticipoPct);
  campo("IVA (%)", a.ivaPct, b.ivaPct);
  const si = (v: boolean | undefined) => (v === false ? "no" : "sí");
  campo("Se cobran materiales", si(a.incluyeMateriales), si(b.incluyeMateriales));
  campo("Se cobra mano de obra", si(a.incluyeManoDeObra), si(b.incluyeManoDeObra));

  const antesPorId = new Map(antes.items.map((i) => [i.id, i]));
  const ahoraPorId = new Map(ahora.items.map((i) => [i.id, i]));
  for (const i of ahora.items) {
    const x = antesPorId.get(i.id);
    if (!x) {
      cambios.push(`${i.esOtro ? "Ítem nuevo" : "Material nuevo"}: ${i.material} (${i.cantidad} × ${pesos(i.valorUnitario)})`);
      continue;
    }
    const partes: string[] = [];
    if (x.cantidad !== i.cantidad) partes.push(`cantidad ${x.cantidad} → ${i.cantidad}`);
    if (x.valorUnitario !== i.valorUnitario) partes.push(`valor unitario ${pesos(x.valorUnitario)} → ${pesos(i.valorUnitario)}`);
    if (x.material !== i.material) partes.push(`nombre «${x.material}» → «${i.material}»`);
    if (partes.length) cambios.push(`${i.material}: ${partes.join(", ")}`);
  }
  for (const i of antes.items) if (!ahoraPorId.has(i.id)) cambios.push(`${i.esOtro ? "Ítem quitado" : "Material quitado"}: ${i.material}`);
  return cambios;
}
