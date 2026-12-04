// El catalogo guarda el precio de venta en NETO: asi vino el maestro de
// Bicom (se importo su columna P.Neto) y asi lo deja tambien el margen,
// que se calcula sobre el costo neto de la factura de compra. Pero en el
// taller siempre se trabaja con el BRUTO — es lo que realmente se le cobra
// al cliente — asi que todo lo que se muestra o se usa como precio de
// venta se convierte aca.
//
// Se convierte al mostrar/guardar y no en la base de datos a proposito
// (decision del usuario, 2026-09-08): reescribir las ~5.900 filas
// obligaria ademas a cambiar la formula de margen de Compras/Entradas,
// que hoy razona en neto. Convertir en el borde deja una sola definicion
// de "bruto" y es reversible cambiando este archivo.
export const IVA_PCT = 19;

const FACTOR = 1 + IVA_PCT / 100;

// Neto guardado -> bruto que se muestra. Se redondea porque el bruto real
// es el numero redondo (ej. 29.747,90 neto -> 35.400 bruto exacto); sin
// redondear quedaria 35.400,001 por el arrastre del float.
export function aBruto(neto: number): number {
  return Math.round(neto * FACTOR);
}

// Bruto escrito por el usuario -> neto que se guarda. No se redondea a
// entero (la columna es numeric(12,2)) para que el ida y vuelta sea
// exacto: 35.400 -> 29.747,90 -> 35.400.
export function aNeto(bruto: number): number {
  return Math.round((bruto / FACTOR) * 100) / 100;
}

// Version para los precios que viajan como string desde Drizzle (numeric)
// y que pueden venir en null cuando el rol es Taller (los precios se
// redactan del lado del servidor).
export function aBrutoTexto(neto: string | null): string | null {
  if (neto === null) return null;
  return String(aBruto(Number(neto)));
}
