// Comprueba la regla de IVA con casos hechos a mano.
import { cobradoConIva, desgloseIva, valorAnotadoDeCobro } from "../lib/contabilidad/iva.ts";

let fallas = 0;
const igual = (nombre: string, obtenido: number | boolean, esperado: number | boolean) => {
  const ok = typeof esperado === "boolean" ? obtenido === esperado : Math.abs(Number(obtenido) - esperado) < 0.5;
  console.log(`${ok ? "OK   " : "FALLA"} ${nombre}: ${obtenido} (esperado ${esperado})`);
  if (!ok) fallas++;
};

// Venta con factura: el valor es el neto, el IVA se suma.
const vf = desgloseIva("ingreso", "factura", 100000, 19);
igual("venta factura: neto", vf.neto, 100000);
igual("venta factura: IVA", vf.iva, 19000);

// Venta con boleta: el valor trae el IVA adentro.
const vb = desgloseIva("ingreso", "boleta", 119000, 19);
igual("venta boleta: neto", vb.neto, 100000);
igual("venta boleta: IVA", vb.iva, 19000);

// Compra con factura da credito; con boleta no, y se informa el IVA perdido.
const cf = desgloseIva("egreso", "factura", 100000, 19);
igual("compra factura: credito", cf.iva, 19000);
const cb = desgloseIva("egreso", "boleta", 119000, 19);
igual("compra boleta: entra al F29", cb.entraAlF29, false);
igual("compra boleta: IVA no recuperable", cb.ivaNoRecuperable, 19000);

// Sin documento: nada entra al F29.
igual("venta sin documento: entra al F29", desgloseIva("ingreso", "sin_documento", 50000, 19).entraAlF29, false);

// Nota de credito resta.
igual("nota de credito: IVA con signo", desgloseIva("ingreso", "nota_credito", 10000, 19).iva, -1900);

// Cobros de cotizacion (anticipo de la Cot 26: $523.422 con IVA).
igual("cobro con factura: valor anotado (neto)", valorAnotadoDeCobro("factura", 523422, 19), 439850);
igual("cobro con boleta: valor anotado (total)", valorAnotadoDeCobro("boleta", 523422, 19), 523422);
igual("cobro sin documento: valor anotado (total)", valorAnotadoDeCobro("no_aplica", 523422, 19), 523422);
igual("ida y vuelta factura", cobradoConIva("factura", valorAnotadoDeCobro("factura", 358785, 19), 19), 358785);

process.exit(fallas === 0 ? 0 : 1);
