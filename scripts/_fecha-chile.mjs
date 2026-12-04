// La fecha de hoy en Chile, para nombrar respaldos desde los scripts.
// Mismo criterio que lib/fechas.ts: toISOString() adelanta el dia desde
// las 21:00, y un respaldo con la fecha de manana confunde al buscarlo.
export function hoyEnChile() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
