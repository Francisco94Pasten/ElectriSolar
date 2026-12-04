// Comprueba la formula con la Cot 26 (total recalculado: $1.046.843; el valor
// guardado en el Excel quedo viejo, con 20 bisagras en vez de 24).
import { calcularCotizacion } from "../lib/cotizaciones/calculo.ts";

const items = [
  [4, 66190], [85, 250], [3, 12990], [24, 892], [12, 1812], [6, 5990], [500, 15],
].map(([cantidad, valorUnitario]) => ({ cantidad, valorUnitario, esFlete: false }));
items.push({ cantidad: 1, valorUnitario: 15000, esFlete: true });

const base = { margenPct: 10, manoDeObraPct: 100, manoDeObraManual: null, anticipoPct: 50, ivaPct: 19 };
const r = calcularCotizacion(items, { ...base, documento: "factura" });
console.log(r);
const ok = r.neto === 879700 && r.iva === 167143 && r.total === 1046843 && r.anticipo === 523422;
console.log(ok ? "OK: calza con el Excel" : "FALLA: no calza con el Excel");
const sin = calcularCotizacion(items, { ...base, documento: "no_aplica" });
console.log("no_aplica -> total", sin.total, "iva", sin.iva);
process.exit(ok && sin.total === 879700 ? 0 : 1);
