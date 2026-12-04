// Fecha "de hoy" en la hora de Chile, no en UTC.
//
// Bug real que esto corrige (2026-09-30): todo el sistema calculaba hoy con
// new Date().toISOString().slice(0, 10), que es UTC. Chile esta 3 o 4 horas
// atras, asi que desde las 20:00-21:00 locales el sistema ya creia que era
// el dia siguiente: una OT recepcionada a las 21:30 nacia con la fecha de
// mañana, el resumen de "hoy" de Inicio se reseteaba antes de medianoche y
// el ingreso de una venta nocturna caia en el dia equivocado.
//
// Importa que sea una zona fija y no "la del computador": el servidor de
// Vercel corre en UTC, asi que la misma cuenta hecha en el navegador y en el
// servidor tiene que dar lo mismo — el negocio esta en Chile.
export const ZONA_HORARIA = "America/Santiago";

const FORMATO = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// "AAAA-MM-DD" de un momento puntual, en hora de Chile.
export function fechaEnChile(fecha: Date): string {
  return FORMATO.format(fecha);
}

export function hoyEnChile(): string {
  return fechaEnChile(new Date());
}

// Hoy mas (o menos) N dias, siempre en hora de Chile.
export function hoyMasDiasEnChile(dias: number): string {
  return fechaEnChile(new Date(Date.now() + dias * 86400000));
}

// Dias habiles = lunes a viernes; los feriados no se descuentan (el plazo
// de entrega es aproximado y se corrige a mano al aprobar). Trabaja sobre
// fechas "AAAA-MM-DD" sin hora, asi que da lo mismo la zona horaria.
function esDiaHabil(d: Date) {
  const dia = d.getUTCDay();
  return dia !== 0 && dia !== 6;
}

export function sumarDiasHabiles(desde: string, dias: number): string {
  const d = new Date(`${desde}T00:00:00Z`);
  let faltan = dias;
  while (faltan > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (esDiaHabil(d)) faltan--;
  }
  return d.toISOString().slice(0, 10);
}

// Cuantos dias habiles hay de "desde" (sin contarlo) a "hasta" (contandolo).
export function diasHabilesEntre(desde: string, hasta: string): number {
  const d = new Date(`${desde}T00:00:00Z`);
  const fin = new Date(`${hasta}T00:00:00Z`);
  let dias = 0;
  while (d < fin) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (esDiaHabil(d)) dias++;
  }
  return dias;
}

// "AAAA-MM-DD" y "HH:MM" en hora de Chile → el momento exacto (Date). Cuenta el
// cambio de horario de verano/invierno: se prueba con el desfase que Chile tiene
// en esa fecha, no con uno fijo.
export function chileAUtc(fecha: string, hora: string): Date {
  const [a, m, d] = fecha.split("-").map(Number);
  const [h, mi] = hora.split(":").map(Number);
  const objetivo = Date.UTC(a, m - 1, d, h, mi);
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONA_HORARIA,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  const hora_en_chile = (t: number) => {
    const p = Object.fromEntries(partes.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  // Dos pasadas: la primera estima el desfase, la segunda lo corrige si cae al otro lado de un cambio de hora.
  let t = objetivo - (hora_en_chile(objetivo) - objetivo);
  t = objetivo - (hora_en_chile(t) - t);
  return new Date(t);
}
