import { revalidatePath } from "next/cache";

// Pantallas que muestran stock.
//
// Cualquier cosa que mueva stock tiene que invalidarlas o quedan
// mostrando el numero viejo: Next guarda lo ya renderizado y, al volver a
// una pantalla que ya se habia visitado, la muestra tal como estaba.
//
// Paso de verdad (2026-10-22): se vendio un regulador GA866 desde
// Ingresos —el kardex registro la salida correctamente— pero el catalogo
// siguio diciendo "1 en stock", asi que se corrigio a mano un numero que
// ya estaba bien, y quedo descuadrado al reves.
const PANTALLAS_CON_STOCK = [
  "/productos/catalogo",
  "/productos/buscador",
  "/productos/ventas-por-mes",
  "/productos/seguimiento",
  "/productos/entradas",
  "/recepcion/faltantes",
  "/dashboard",
];

export function revalidarStock() {
  for (const ruta of PANTALLAS_CON_STOCK) revalidatePath(ruta);
  // La ficha de cada repuesto muestra su stock y su kardex.
  revalidatePath("/productos/catalogo/[id]", "page");
}
