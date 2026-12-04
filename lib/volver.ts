// Adonde vuelve la flecha de "atras" de una ficha.
//
// En el navegador uno aprieta atras y sigue con la misma busqueda. En la
// aplicacion de escritorio no existe ese boton: la unica salida de la
// ficha es la flecha de arriba, y esa siempre llevaba al Catalogo. Quien
// llegaba desde el Buscador perdia la busqueda y tenia que escribir todas
// las medidas de nuevo (2026-10-19, reportado por el dueño).
//
// Por eso ahora el que enlaza a una ficha le dice de donde viene, y la
// ficha vuelve a ese mismo lugar con los mismos filtros.

export const PARAM_VOLVER = "volver";

export type Atras = { href: string; texto: string };

// Como se llama cada pantalla en el texto del enlace. El orden importa:
// gana el primer prefijo que calce, asi que las rutas mas largas van
// antes que la corta que las contiene.
const NOMBRES: Array<[string, string]> = [
  ["/productos/buscador", "Volver a la busqueda"],
  ["/productos/catalogo", "Volver al catalogo"],
  ["/productos/entradas", "Volver a entradas"],
  ["/productos/proveedores", "Volver a proveedores"],
  ["/productos/seguimiento", "Volver a los pedidos"],
  ["/flujos/gastos-fijos/anual", "Volver al año"],
  ["/flujos/gastos-fijos", "Volver a gastos fijos"],
  ["/f29", "Volver al F29"],
  ["/personal/fijos", "Volver a gastos fijos personales"],
  ["/personal", "Volver a mis gastos"],
  ["/proveedores", "Volver a proveedores"],
  ["/redes", "Volver a publicaciones"],
  ["/lista-compras", "Volver a la lista de compras"],
  ["/flujos/ingresos", "Volver a ingresos"],
  ["/flujos/egresos", "Volver a egresos"],
  ["/recepcion/kanban", "Volver al tablero"],
  ["/recepcion/ots", "Volver a buscar OT"],
  ["/clientes", "Volver a clientes"],
  ["/recepcion/embobinados", "Volver a embobinados"],
  ["/cotizaciones", "Volver a cotizaciones"],
  ["/compras", "Volver a compras"],
  ["/recepcion/aprobados", "Volver a aprobados"],
  ["/recepcion/faltantes", "Volver a la lista de compras"],
  ["/recepcion/alambre", "Volver al alambre"],
  ["/recepcion/grupo", "Volver a la recepcion"],
  ["/configuracion/categorias", "Volver a categorias"],
];

/** La direccion actual —ruta y filtros— para pasarsela a la ficha. */
export function direccionActual(
  ruta: string,
  parametros: Record<string, string | string[] | undefined>,
  omitir: string[] = [],
) {
  const qs = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (clave === PARAM_VOLVER || omitir.includes(clave)) continue;
    if (typeof valor === "string") {
      if (valor !== "") qs.append(clave, valor);
    } else if (Array.isArray(valor)) {
      for (const v of valor) if (v) qs.append(clave, v);
    }
  }
  const cola = qs.toString();
  return cola ? `${ruta}?${cola}` : ruta;
}

/** Enlace a una ficha, recordando a donde tiene que volver. */
export function enlaceFicha(href: string, volverA: string) {
  return `${href}?${PARAM_VOLVER}=${encodeURIComponent(volverA)}`;
}

/** Lee el parametro y arma el enlace de vuelta. */
export function leerVolver(
  valor: string | string[] | undefined,
  porDefecto: Atras,
): Atras {
  const ruta = typeof valor === "string" ? valor : null;
  // Solo rutas de la propia intranet: tiene que empezar con una barra y no
  // con dos. "//otrositio.cl" es una direccion externa valida para el
  // navegador, y un enlace de vuelta nunca debe poder sacar a nadie de
  // aca.
  if (!ruta || !ruta.startsWith("/") || ruta.startsWith("//")) return porDefecto;
  const nombre = NOMBRES.find(([prefijo]) => ruta.startsWith(prefijo));
  return { href: ruta, texto: nombre ? nombre[1] : porDefecto.texto };
}
