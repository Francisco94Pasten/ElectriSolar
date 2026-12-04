// Calculo de cuotas de una tarjeta de credito. Funciones puras, sin base de
// datos: la regla de "en que estado de cuenta cae una compra" vive solo aca.

function ultimoDiaDelMes(anio: number, mes: number) {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

function iso(anio: number, mes: number, dia: number) {
  return `${anio}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, ultimoDiaDelMes(anio, mes))).padStart(2, "0")}`;
}

function sumarMeses(anio: number, mes: number, n: number) {
  const idx = anio * 12 + (mes - 1) + n;
  return { anio: Math.floor(idx / 12), mes: (idx % 12) + 1 };
}

// Una compra hasta el dia de corte (inclusive) entra al estado de cuenta que
// cierra ese mes; despues del corte, al del mes siguiente. El estado de
// cuenta se paga el siguiente "dia de pago" posterior al corte. La cuota k
// se paga k-1 meses despues de la primera.
export function fechasPagoCuotas(fechaCompra: string, diaCorte: number, diaPago: number, cuotas: number) {
  const [anio, mes, dia] = fechaCompra.split("-").map(Number);
  const corte = sumarMeses(anio, mes, dia <= diaCorte ? 0 : 1);
  const primerPago = sumarMeses(corte.anio, corte.mes, diaPago > diaCorte ? 0 : 1);
  return Array.from({ length: cuotas }, (_, i) => {
    const p = sumarMeses(primerPago.anio, primerPago.mes, i);
    return iso(p.anio, p.mes, diaPago);
  });
}

// Reparte el monto en cuotas. Con valor de cuota (compra con interes) todas
// valen lo mismo; sin el, es una compra sin interes y la ultima cuota
// absorbe el redondeo para que la suma calce.
export function montosCuotas(total: number, cuotas: number, valorCuota?: number) {
  if (valorCuota && valorCuota > 0) return Array.from({ length: cuotas }, () => Math.round(valorCuota));
  const base = Math.floor(total / cuotas);
  return Array.from({ length: cuotas }, (_, i) => (i === cuotas - 1 ? Math.round(total) - base * (cuotas - 1) : base));
}
