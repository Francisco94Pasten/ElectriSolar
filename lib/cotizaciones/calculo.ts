// Formula de precio de la plantilla de Excel (hoja Cotizacion), sin acceso
// a la base: sirve igual en el servidor y en la pantalla para mostrar el
// precio mientras se escribe.
//
//   materiales cobrados = (costo materiales sin flete) x (1 + margen)    -> a la centena
//   mano de obra        = monto manual, o (costo materiales sin flete) x % -> al millar
//   flete               = a costo, sin margen, fuera de la base anterior
//   otros ítems         = cantidad x valor unitario tal cual, sin margen y fuera de la base
//   neto                = materiales + mano de obra + flete + otros ítems
//   IVA                 = neto x IVA, salvo que el documento sea "no_aplica"
//   anticipo            = total x %, saldo a la entrega

export type DocumentoCotizacion = "factura" | "boleta" | "no_aplica";

export type ItemCosteo = {
  cantidad: number;
  valorUnitario: number;
  esFlete: boolean;
  // Otro ítem cobrado tal cual: sin margen ni mano de obra.
  esOtro?: boolean;
  comprado?: boolean;
  precioReal?: number | null;
  compraConFactura?: boolean | null;
};

export type ReglasCotizacion = {
  documento: DocumentoCotizacion;
  margenPct: number;
  manoDeObraPct: number;
  manoDeObraManual: number | null;
  anticipoPct: number;
  ivaPct: number;
  // false = esa línea no se cobra (por defecto sí).
  incluyeMateriales?: boolean;
  incluyeManoDeObra?: boolean;
};

export type ResultadoCotizacion = {
  costoMateriales: number;
  costoFlete: number;
  materiales: number;
  manoDeObra: number;
  flete: number;
  // Suma de los otros ítems (cantidad × valor unitario), tal cual.
  otros: number;
  neto: number;
  iva: number;
  total: number;
  anticipo: number;
  saldo: number;
  // Lo gastado de verdad (suma de "precio real" de lo ya comprado).
  gastadoReal: number;
  pendientesDeCompra: number;
  gananciaEstimada: number;
  // null mientras no haya ninguna compra registrada.
  gananciaReal: number | null;
  // Compras con boleta: su IVA no se recupera y el margen real queda corto.
  comprasConBoleta: number;
};

const aCentena = (n: number) => Math.round(n / 100) * 100;
const aMillar = (n: number) => Math.round(n / 1000) * 1000;

export function cobraIva(documento: DocumentoCotizacion) {
  return documento !== "no_aplica";
}

export function calcularCotizacion(
  items: ItemCosteo[],
  reglas: ReglasCotizacion,
): ResultadoCotizacion {
  const total = (i: ItemCosteo) => i.cantidad * i.valorUnitario;
  const costoFlete = items.filter((i) => i.esFlete).reduce((a, i) => a + total(i), 0);
  const otros = items.filter((i) => i.esOtro && !i.esFlete).reduce((a, i) => a + total(i), 0);
  const costoMateriales = items.filter((i) => !i.esFlete && !i.esOtro).reduce((a, i) => a + total(i), 0);

  const materiales = reglas.incluyeMateriales === false ? 0 : aCentena(costoMateriales * (1 + reglas.margenPct / 100));
  const manoDeObra =
    reglas.incluyeManoDeObra === false
      ? 0
      : reglas.manoDeObraManual !== null
      ? reglas.manoDeObraManual
      : aMillar(costoMateriales * (reglas.manoDeObraPct / 100));
  const flete = costoFlete;

  const neto = materiales + manoDeObra + flete + otros;
  const iva = cobraIva(reglas.documento) ? Math.round(neto * (reglas.ivaPct / 100)) : 0;
  const totalFinal = neto + iva;
  const anticipo = Math.round(totalFinal * (reglas.anticipoPct / 100));

  const gastadoReal = items.reduce((a, i) => a + (i.precioReal ?? 0), 0);

  return {
    costoMateriales,
    costoFlete,
    materiales,
    manoDeObra,
    flete,
    otros,
    neto,
    iva,
    total: totalFinal,
    anticipo,
    saldo: totalFinal - anticipo,
    gastadoReal,
    // Los otros ítems suelen ser servicios (instalación, diseño): no se compran.
    pendientesDeCompra: items.filter((i) => i.cantidad > 0 && !i.comprado && !i.esOtro).length,
    gananciaEstimada: neto - (costoMateriales + costoFlete),
    gananciaReal: gastadoReal > 0 ? neto - gastadoReal : null,
    comprasConBoleta: items.filter((i) => i.comprado && i.compraConFactura === false).length,
  };
}

// Texto de condiciones que sale en la cotizacion al cliente.
export function textoDocumento(documento: DocumentoCotizacion, ivaPct: number) {
  if (documento === "factura") return `Valores con factura (IVA ${ivaPct}% incluido en el total).`;
  if (documento === "boleta") return `Valores con boleta (IVA ${ivaPct}% incluido en el total).`;
  return "Valores sin documento tributario (sin IVA).";
}
