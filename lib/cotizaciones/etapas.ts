// Etapas de una cotizacion y cuanto se demoro cada paso.

export type EtapaCotizacion = "enviada" | "aceptada" | "terminada" | "entregada";

export const ETAPAS: EtapaCotizacion[] = ["enviada", "aceptada", "terminada", "entregada"];

export type FechasEtapas = Record<EtapaCotizacion, Date | null>;

// Columna (de la cotizacion) donde se guarda cuando se llego a cada etapa.
export const COLUMNA_ETAPA = {
  enviada: "enviadaEn",
  aceptada: "aceptadaEn",
  terminada: "terminadaEn",
  entregada: "entregadaEn",
} as const;

// Al pasar a `estado` se marca su fecha y se borran las de las etapas
// siguientes (si se vuelve atras, esas ya no ocurrieron).
export function cambiosDeEtapa(
  estado: string,
  actuales: FechasEtapas,
  ahora: Date,
): Partial<Record<(typeof COLUMNA_ETAPA)[EtapaCotizacion], Date | null>> {
  const i = ETAPAS.indexOf(estado as EtapaCotizacion);
  const cambios: Partial<Record<(typeof COLUMNA_ETAPA)[EtapaCotizacion], Date | null>> = {};
  if (estado === "borrador") {
    for (const e of ETAPAS) cambios[COLUMNA_ETAPA[e]] = null;
    return cambios;
  }
  if (estado === "rechazada") return cambios;
  if (i < 0) return cambios;
  if (!actuales[estado as EtapaCotizacion]) cambios[COLUMNA_ETAPA[estado as EtapaCotizacion]] = ahora;
  for (const e of ETAPAS.slice(i + 1)) cambios[COLUMNA_ETAPA[e]] = null;
  return cambios;
}

// Dias de calendario entre dos fechas "AAAA-MM-DD" (0 = el mismo dia).
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000);
}

export const textoDias = (n: number) => (n === 0 ? "el mismo día" : n === 1 ? "1 día" : `${n} días`);

// Etapas cuya fecha tiene sentido anotar segun el estado actual.
export function etapasEditables(estado: string): EtapaCotizacion[] {
  if (estado === "rechazada") return ["enviada"];
  const i = ETAPAS.indexOf(estado as EtapaCotizacion);
  return i < 0 ? [] : ETAPAS.slice(0, i + 1);
}

// Revisa las fechas "AAAA-MM-DD" escritas a mano; devuelve el error o null.
export function errorEnFechas(
  fechas: Partial<Record<EtapaCotizacion, string>>,
  hoy: string,
): string | null {
  let anterior: { etapa: EtapaCotizacion; fecha: string } | null = null;
  for (const etapa of ETAPAS) {
    const f = fechas[etapa];
    if (!f) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(Date.parse(`${f}T00:00:00Z`))) {
      return `La fecha de “${etapa}” no es válida.`;
    }
    if (f > hoy) return `La fecha de “${etapa}” no puede ser futura.`;
    if (anterior && f < anterior.fecha) {
      return `“${etapa}” no puede ser antes que “${anterior.etapa}”.`;
    }
    anterior = { etapa, fecha: f };
  }
  return null;
}
