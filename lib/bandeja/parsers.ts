// Lee los avisos de los bancos (notificaciones del celular y correos) y los
// convierte en una propuesta de movimiento. Codigo puro: sin base de datos.
// Cada banco tiene su formato; lo que no se reconoce devuelve null y queda en
// la bandeja como "no entendi", nunca se pierde.

export type TipoAviso = "compra" | "transferencia_enviada" | "abono";

export type Aviso = {
  tipo: TipoAviso;
  monto: number;
  // YYYY-MM-DD si el aviso la trae; si no, quien llama usa el dia en que llego.
  fecha: string | null;
  // Comercio (compras) o destinatario / remitente.
  descripcion: string | null;
  // Digitos con que el banco nombra TU cuenta o tarjeta (origen).
  cuentaRef: string | null;
  destinoRef: string | null;
  destinoNombre: string | null;
  destinoRut: string | null;
  destinoBanco: string | null;
  comentario: string | null;
};

const vacio = (tipo: TipoAviso, monto: number): Aviso => ({
  tipo,
  monto,
  fecha: null,
  descripcion: null,
  cuentaRef: null,
  destinoRef: null,
  destinoNombre: null,
  destinoRut: null,
  destinoBanco: null,
  comentario: null,
});

const limpiar = (t: string) => t.replace(/[   ]/g, " ").replace(/\s+/g, " ").trim();
const pesos = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

// 27/10/2026 o 27-10-2026 -> 2026-10-27
function fechaIso(s: string | undefined): string | null {
  const m = s?.match(/(\d{2})[/-](\d{2})[/-](\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// RUT sin puntos ni guion: "12.345.678-9" -> "123456789".
export const rutSolo = (rut: string | null | undefined) => (rut ?? "").replace(/[^0-9kK]/g, "").toUpperCase();

// Comprobante de transferencia (TEF) de Banco Estado.
function bancoEstadoTef(t: string): Aviso | null {
  const monto = t.match(/Monto transferido:?\s*\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)/i);
  if (!monto) return null;
  const [desde, hacia = ""] = t.split(/\bHacia:?/i);
  const a = vacio("transferencia_enviada", pesos(monto[1]));
  a.cuentaRef = desde.match(/N[°º]?\s*de cuenta\s*:?\s*(\d+)/i)?.[1] ?? null;
  a.fecha = fechaIso(desde.match(/Fecha y Hora de TEF\s*:?\s*([\d/]+)/i)?.[1]);
  a.destinoNombre = hacia.match(/Nombre\s*:?\s*(.+?)\s+RUT\b/i)?.[1] ?? null;
  a.destinoRut = hacia.match(/RUT\s*:?\s*([\dkK.\-]+)/i)?.[1] ?? null;
  a.destinoBanco = hacia.match(/Banco\s*:?\s*(.+?)\s+N[°º]?\s*de cuenta/i)?.[1] ?? null;
  a.destinoRef = hacia.match(/N[°º]?\s*de cuenta\s*:?\s*(\d+)/i)?.[1] ?? null;
  a.comentario = hacia.match(/Comentario\s*:?\s*(.+?)(?:\s+Operaci[oó]n|\s+600 |$)/i)?.[1]?.trim() || null;
  a.descripcion = a.destinoNombre;
  return a;
}

// Correo de transferencia de Banco Falabella ("Detalle - Nombre destinatario ...").
function falabellaTransferencia(t: string): Aviso | null {
  const monto = t.match(/Monto transferencia\s*\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)/i);
  if (!monto || !/Nombre destinatario/i.test(t)) return null;
  const a = vacio("transferencia_enviada", pesos(monto[1]));
  a.destinoNombre = t.match(/Nombre destinatario\s+(.+?)\s+Rut\b/i)?.[1] ?? null;
  a.destinoRut = t.match(/\bRut\s+([\dkK.\-]+)/i)?.[1] ?? null;
  a.destinoBanco = t.match(/\bBanco\s+(.+?)\s+Producto\b/i)?.[1] ?? null;
  a.destinoRef = t.match(/N[úu]mero de cuenta\s+(\d+)/i)?.[1] ?? null;
  a.cuentaRef = t.match(/Cuenta de origen\s+(?:Cuenta\s+)?(\d+)/i)?.[1] ?? null;
  a.fecha = fechaIso(t.match(/\bFecha\s+([\d/-]{10})/i)?.[1]);
  a.comentario = t.match(/Asunto\s+(.+?)\s+Monto transferencia/i)?.[1] ?? null;
  a.descripcion = a.destinoNombre;
  return a;
}

// "Se ha realizado una compra por $14.891 en Farmacias Ahumada asociado a su CuentaRUT ****1234, el dia 09-10-2026 ..."
function rutpayEstado(t: string): Aviso | null {
  const m = t.match(/compra por \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d) en (.+?) asociado a su .*?\*+(\d+),? el d[ií]a (\d{2}-\d{2}-\d{4})/i);
  if (!m) return null;
  const a = vacio("compra", pesos(m[1]));
  a.descripcion = m[2].trim();
  a.cuentaRef = m[3];
  a.fecha = fechaIso(m[4]);
  return a;
}

// Notificación de Banco Estado en el celular:
// "... con fecha 22/11/2026 22:36:22 has realizado una transferencia a Juan Pérez por $1.000
//  a su Chequera Electrónica 1234567890 de Mercado Pago."
function bancoEstadoPush(t: string): Aviso | null {
  const m = t.match(
    /has realizado una transferencia a (.+?) por \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)(?: a su (.+?) (\d{4,}) de (.+?)(?:\.|$))?/i,
  );
  if (!m) return null;
  const a = vacio("transferencia_enviada", pesos(m[2]));
  a.destinoNombre = m[1].trim();
  a.descripcion = a.destinoNombre;
  a.destinoRef = m[4] ?? null;
  a.destinoBanco = m[5]?.trim() ?? null;
  a.fecha = fechaIso(t.match(/con fecha (\d{2}\/\d{2}\/\d{4})/i)?.[1]);
  return a;
}

// Notificaciones de Banco Falabella en el celular.
function falabellaPush(t: string): Aviso | null {
  const compra = t.match(/Compraste \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d) en (.+?)(?:\s+Con tu .*?terminada en (\d+)|\.|$)/i);
  if (compra) {
    const a = vacio("compra", pesos(compra[1]));
    a.descripcion = compra[2].trim();
    a.cuentaRef = compra[3] ?? t.match(/terminada en (\d{4,})/i)?.[1] ?? t.match(/\btu (?:Cuenta|Tarjeta)\b[^\d$]{0,40}?(\d{4,})/i)?.[1] ?? null;
    return a;
  }
  // "Recibiste $1.000 Te transfirieron $1.000 a tu Cuenta Banco Falabella 1234. ..."
  const tuCuenta = t.match(/\btu (?:Cuenta|Tarjeta)\b[^\d$]{0,40}?(\d{4,})/i)?.[1] ?? null;
  const abono = t.match(/Recibiste \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)(?: de (.+?)(?:\.|$))?/i);
  if (abono) {
    const a = vacio("abono", pesos(abono[1]));
    a.descripcion = abono[2]?.trim() ?? null;
    a.destinoNombre = a.descripcion;
    a.cuentaRef = tuCuenta;
    return a;
  }
  const envio = t.match(/Transferiste \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)(?: a (.+?)(?:\.|$))?/i);
  if (envio) {
    const a = vacio("transferencia_enviada", pesos(envio[1]));
    a.descripcion = envio[2]?.trim() ?? null;
    a.destinoNombre = a.descripcion;
    a.cuentaRef = tuCuenta;
    return a;
  }
  return null;
}

// MercadoPago (formato por confirmar con notificaciones reales: se cubren las
// frases conocidas de sus correos).
function mercadoPago(t: string): Aviso | null {
  // Plata que entra a Mercado Pago desde otro banco:
  // "Tu dinero ya está disponible Transferiste $ 1.000 desde tu cuenta de Banco Estado."
  const ingreso = t.match(/Transferiste \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d) desde tu cuenta(?: de)? (.+?)(?:\.|$)/i);
  if (ingreso) {
    const a = vacio("abono", pesos(ingreso[1]));
    a.destinoBanco = ingreso[2].trim();
    a.descripcion = `Desde tu cuenta de ${a.destinoBanco}`;
    return a;
  }
  const envio = t.match(/Ya enviamos tu transferencia de \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)/i);
  if (envio) {
    const a = vacio("transferencia_enviada", pesos(envio[1]));
    a.destinoNombre = t.match(/(?:a|para)\s+([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ .]+?)(?:\.|,| en | cuenta|$)/)?.[1]?.trim() ?? null;
    a.descripcion = a.destinoNombre;
    return a;
  }
  const compra =
    t.match(/Le compraste a (.+?)(?:\.| Pagaste|$).*?Pagaste \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)/i) ??
    t.match(/Pagaste \$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)(?: (?:a|en) (.+?)(?:\.|$))?/i);
  if (compra) {
    // La primera forma entrega (comercio, monto); la segunda (monto, comercio).
    const primera = /^Le compraste/i.test(compra[0]);
    const a = vacio("compra", pesos(primera ? compra[2] : compra[1]));
    a.descripcion = (primera ? compra[1] : compra[2])?.trim() ?? null;
    return a;
  }
  const abono = t.match(/(?:Recibiste|Te lleg[oó]|Te pagaron|Te transfirieron) (?:un pago de |una transferencia de )?\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)(?: de (.+?)(?:\.|$))?/i);
  if (abono) {
    const a = vacio("abono", pesos(abono[1]));
    a.descripcion = abono[2]?.trim() ?? null;
    a.destinoNombre = a.descripcion;
    return a;
  }
  return null;
}

// Cuenta (digitos) que corresponde a cada origen cuando el aviso no la trae.
// Banco Estado: sus notificaciones no dicen desde qué cuenta; la de uso diario es la CuentaRUT
// (se puede cambiar al confirmar).
// Número de la cuenta que avisa cada app (cuando el aviso no lo trae): se llena con las cuentas del dueño.
const CUENTA_POR_FUENTE: Record<string, string> = {};

// Publicidad de los bancos: se usa SOLO con avisos que ningún lector entendió. Es publicidad si
// no trae un monto en pesos, si trae emojis (los avisos de movimientos reales vistos hasta ahora
// —Falabella, BancoEstado, Mercado Pago— no los usan) o si habla de descuentos y promociones.
// Entra a la bandeja ya descartada; se puede recuperar desde "Descartados solos".
const PROMO = /\b(dto|descuento|devoluci[oó]n en|cuotas sin inter[eé]s|aprovecha|cup[oó]n|sujeto a evaluaci[oó]n|suj\.? a ev|tasa especial|avance|simula|puntos)\b/i;
export const esPublicidad = (texto: string) => !/\$\s*\d/.test(texto) || /\p{Extended_Pictographic}/u.test(texto) || PROMO.test(texto);

export function interpretarAviso(fuente: string, textoCrudo: string): Aviso | null {
  const t = limpiar(textoCrudo);
  if (!t) return null;
  const lectores = fuente.startsWith("mercadopago")
    ? [mercadoPago]
    : [bancoEstadoTef, bancoEstadoPush, falabellaTransferencia, rutpayEstado, falabellaPush, mercadoPago];
  for (const leer of lectores) {
    const a = leer(t);
    if (a && a.monto > 0) {
      const base = Object.entries(CUENTA_POR_FUENTE).find(([k]) => fuente.startsWith(k))?.[1];
      if (!a.cuentaRef && base) a.cuentaRef = base;
      return a;
    }
  }
  return null;
}
