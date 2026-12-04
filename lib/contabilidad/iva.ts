// Como se anota cada movimiento y que IVA le corresponde. Una sola regla
// para el F29, el reporte de IVA y los cobros de cotizaciones.
//
// Convencion de la app (ver schema, tipoDocumentoEnum):
//   factura        -> el valor es el NETO; el IVA va aparte (se suma)
//   boleta         -> el valor es el TOTAL pagado, con el IVA adentro
//   sin documento  -> el valor es el total; no hay IVA que declarar
//   nota de credito-> como una factura (valor neto) pero resta
//
// Credito fiscal: solo las facturas de compra. El IVA de una boleta de
// compra no se recupera (se informa aparte para ver cuanto se pierde).

export type TipoMovimiento = "ingreso" | "egreso";
export type TipoDocumentoMovimiento = "factura" | "boleta" | "nota_credito" | "sin_documento";

export type DesgloseIva = {
  // Base de la operacion sin IVA, con signo (la nota de credito resta).
  neto: number;
  // IVA que entra al F29 (debito si es ingreso, credito si es egreso), con signo.
  iva: number;
  // false = no entra al F29 (sin documento, o boleta de compra).
  entraAlF29: boolean;
  // Solo compras: IVA pagado que no se puede recuperar.
  ivaNoRecuperable: number;
};

export function desgloseIva(
  tipo: TipoMovimiento,
  documento: TipoDocumentoMovimiento,
  valor: number,
  ivaPct: number,
): DesgloseIva {
  const tasa = ivaPct / 100;

  if (documento === "factura" || documento === "nota_credito") {
    const signo = documento === "nota_credito" ? -1 : 1;
    return {
      neto: signo * valor,
      iva: signo * valor * tasa,
      entraAlF29: true,
      ivaNoRecuperable: 0,
    };
  }

  const netoDeTotal = valor / (1 + tasa);
  const ivaDeTotal = valor - netoDeTotal;

  if (documento === "boleta") {
    // Una boleta de venta declara su IVA; una de compra no da credito.
    return tipo === "ingreso"
      ? { neto: netoDeTotal, iva: ivaDeTotal, entraAlF29: true, ivaNoRecuperable: 0 }
      : { neto: valor, iva: 0, entraAlF29: false, ivaNoRecuperable: ivaDeTotal };
  }

  // Sin documento: ni IVA ni credito. En compras igual se paga IVA sin poder
  // recuperarlo.
  return {
    neto: valor,
    iva: 0,
    entraAlF29: false,
    ivaNoRecuperable: tipo === "egreso" ? ivaDeTotal : 0,
  };
}

// Valor que se anota en un ingreso a partir de lo que paga el cliente (con
// IVA): con factura se anota el neto, con boleta o sin documento lo cobrado.
export function valorAnotadoDeCobro(
  documento: "factura" | "boleta" | "no_aplica",
  montoConIva: number,
  ivaPct: number,
) {
  return documento === "factura" ? Math.round(montoConIva / (1 + ivaPct / 100)) : Math.round(montoConIva);
}

// Lo que el cliente efectivamente pago (con IVA) segun lo anotado: la
// operacion inversa de la anterior.
export function cobradoConIva(
  documento: TipoDocumentoMovimiento,
  valorAnotado: number,
  ivaPct: number,
) {
  return documento === "factura" ? Math.round(valorAnotado * (1 + ivaPct / 100)) : Math.round(valorAnotado);
}
