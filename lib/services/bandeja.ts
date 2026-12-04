import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, ne } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  bandejaBancaria,
  cotizaciones,
  cuentasPersonales,
  movimientos,
  transferenciasPersonales,
} from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { hoyEnChile } from "@/lib/fechas";
import { esPublicidad, interpretarAviso, rutSolo, type Aviso } from "@/lib/bandeja/parsers";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { crearMovimiento } from "@/lib/services/movimientos";
import { registrarCobro, type TipoCobro } from "@/lib/services/cotizaciones";
import { crearMovimientoPersonal, crearTransferenciaPersonal } from "@/lib/services/personal";

// RUT del dueño (sin puntos ni guion, ej. "123456789"): un destinatario con este RUT es una cuenta propia.
const RUT_PROPIO = (process.env.RUT_PROPIO ?? "").replace(/[^dkK]/g, "").toLowerCase();

type Cuenta = typeof cuentasPersonales.$inferSelect;

// Los bancos nombran la cuenta por sus ultimos digitos o su numero completo;
// la cuenta guarda uno o varios identificadores separados por coma.
export function cuentaPorReferencia(cuentas: Cuenta[], ref: string | null | undefined) {
  const r = (ref ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (r.length < 4) return undefined;
  return cuentas.find((c) =>
    (c.identificador ?? "")
      .split(",")
      .map((t) => t.replace(/\D/g, "").replace(/^0+/, ""))
      .some((t) => t.length >= 4 && (r.endsWith(t) || t.endsWith(r))),
  );
}

const fechaChile = (iso: string | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-CA", { timeZone: "America/Santiago" }) : hoyEnChile();
};

const diasEntre = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

// ---- Entrada (sin sesion: la ruta comprueba la clave secreta) ---------------

// Registra un aviso. Devuelve "duplicado" si ya estaba, "espejo" si es la otra
// cara de una transferencia entre cuentas que ya se anoto, "pendiente" o
// "no_entendido".
export async function recibirAviso(input: {
  fuente: string;
  texto: string;
  recibido?: string;
  idExterno?: string;
}): Promise<"duplicado" | "espejo" | "pendiente" | "no_entendido"> {
  const fuente = input.fuente.trim().toLowerCase().slice(0, 40) || "desconocida";
  const texto = input.texto.trim();
  if (!texto) throw new Error("El aviso viene vacío.");

  const claveUnica = input.idExterno
    ? `${fuente}:${input.idExterno}`.slice(0, 200)
    : createHash("sha256")
        .update(`${fuente}|${texto.replace(/\s+/g, " ")}|${(input.recibido ?? "").slice(0, 16)}`)
        .digest("hex");

  const aviso = interpretarAviso(fuente, texto);
  const fecha = aviso?.fecha ?? fechaChile(input.recibido);

  let estado: "pendiente" | "no_entendido" | "descartado" = aviso ? "pendiente" : "no_entendido";
  let nota: string | null = null;
  // La prueba de conexión del celular no trae "$" pero debe verse en la bandeja.
  if (!aviso && esPublicidad(texto) && !texto.startsWith("Prueba de conexión")) {
    estado = "descartado";
    nota = NOTA_PUBLICIDAD;
  }
  if (aviso && (await esEspejoDeTransferencia(aviso, fecha))) {
    estado = "descartado";
    nota = "Es la otra cara de una transferencia entre tus cuentas que ya anotaste.";
  }

  const insertadas = await db
    .insert(bandejaBancaria)
    .values({
      fuente,
      claveUnica,
      tipo: aviso?.tipo ?? "desconocido",
      fecha,
      monto: aviso ? String(aviso.monto) : null,
      descripcion: aviso?.descripcion ?? null,
      cuentaRef: aviso?.cuentaRef ?? null,
      destinoRef: aviso?.destinoRef ?? null,
      destinoNombre: aviso?.destinoNombre ?? null,
      destinoRut: aviso?.destinoRut ?? null,
      destinoBanco: aviso?.destinoBanco ?? null,
      comentario: aviso?.comentario ?? null,
      extracto: texto.slice(0, 600),
      estado,
      nota,
      resueltoEn: estado === "descartado" ? new Date() : null,
    })
    .onConflictDoNothing({ target: bandejaBancaria.claveUnica })
    .returning({ id: bandejaBancaria.id });

  if (insertadas.length === 0) return "duplicado";
  if (estado !== "descartado") await avisarPorTelegram(fuente, aviso, texto).catch(() => {});
  return estado === "descartado" ? "espejo" : estado;
}

const NOTA_PUBLICIDAD = "Publicidad del banco: se descartó sola.";

const BANCO: Record<string, string> = { falabella: "Falabella", bancoestado: "BancoEstado", mercadopago: "Mercado Pago" };
const NOMBRE_TIPO = { compra: "Compra", transferencia_enviada: "Transferencia enviada", abono: "Dinero recibido" };

// el asistente avisa por Telegram de cada aviso nuevo por confirmar; el dueño puede responderle ahí mismo
// qué fue (el mensaje queda en la conversación para que el asistente sepa a qué aviso se refiere).
async function avisarPorTelegram(fuente: string, aviso: Aviso | null, texto: string) {
  const { enviarTelegram, telegramConfigurado } = await import("@/lib/asistente/telegram");
  if (!telegramConfigurado()) return;
  const banco = Object.entries(BANCO).find(([k]) => fuente.startsWith(k))?.[1] ?? fuente;
  const monto = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
  const cuerpo = aviso
    ? `${NOMBRE_TIPO[aviso.tipo]} de ${monto(aviso.monto)}${aviso.descripcion ? ` · ${aviso.descripcion}` : ""} (${banco}).`
    : `No lo entendí (${banco}): «${texto.slice(0, 200)}».`;
  const mensaje = `🏦 Llegó un aviso: ${cuerpo}\n\n¿Qué fue? Respóndeme, por ejemplo: «personal, comida», «para la cot 33» o «traspaso a Mercado Pago». También puedes confirmarlo en la app (Por confirmar).`;
  await enviarTelegram(process.env.TELEGRAM_CHAT_ID!, mensaje);
  const { guardarMensajeSaliente } = await import("@/lib/asistente/asistente");
  await guardarMensajeSaliente("telegram", mensaje).catch(() => {});
}

// Publicidad que se descartó sola en los últimos 7 días: por si alguna era un movimiento real.
export async function listarDescartadosSolos() {
  await requireRol("administrador");
  return db
    .select({ id: bandejaBancaria.id, fuente: bandejaBancaria.fuente, extracto: bandejaBancaria.extracto, createdAt: bandejaBancaria.createdAt })
    .from(bandejaBancaria)
    .where(
      and(
        eq(bandejaBancaria.estado, "descartado"),
        inArray(bandejaBancaria.nota, [NOTA_PUBLICIDAD, "Publicidad del banco (sin monto): se descartó sola."]),
        gte(bandejaBancaria.createdAt, new Date(Date.now() - 7 * 86400000)),
      ),
    )
    .orderBy(desc(bandejaBancaria.createdAt));
}

// Devuelve a "Por confirmar" un aviso que se descartó solo (vuelve a intentar leerlo).
export async function recuperarAviso(id: string) {
  await requireRol("administrador");
  const [f] = await db.select().from(bandejaBancaria).where(eq(bandejaBancaria.id, id)).limit(1);
  if (!f || f.estado !== "descartado") throw new Error("Ese aviso ya no está descartado.");
  const a = interpretarAviso(f.fuente, f.extracto);
  await db
    .update(bandejaBancaria)
    .set({
      estado: a ? "pendiente" : "no_entendido",
      nota: null,
      resueltoEn: null,
      ...(a
        ? {
            tipo: a.tipo,
            monto: String(a.monto),
            descripcion: a.descripcion,
            cuentaRef: a.cuentaRef,
            destinoRef: a.destinoRef,
            destinoNombre: a.destinoNombre,
            destinoRut: a.destinoRut,
            destinoBanco: a.destinoBanco,
            comentario: a.comentario,
          }
        : {}),
    })
    .where(eq(bandejaBancaria.id, id));
}

// Un aviso de abono (o de salida) cuya transferencia ya existe entre mis
// cuentas: solo se descarta si la cuenta del aviso se reconoce con certeza.
async function esEspejoDeTransferencia(aviso: Aviso, fecha: string) {
  if (aviso.tipo === "compra" || !aviso.cuentaRef) return false;
  const cuentas = await db.select().from(cuentasPersonales);
  const cuenta = cuentaPorReferencia(cuentas, aviso.cuentaRef);
  if (!cuenta) return false;
  const recientes = await db
    .select()
    .from(transferenciasPersonales)
    .where(gte(transferenciasPersonales.fecha, new Date(Date.parse(fecha) - 3 * 86400000).toISOString().slice(0, 10)));
  return recientes.some(
    (t) =>
      Number(t.monto) === aviso.monto &&
      diasEntre(t.fecha, fecha) <= 1 &&
      (aviso.tipo === "abono" ? t.cuentaDestinoId === cuenta.id : t.cuentaOrigenId === cuenta.id),
  );
}

// ---- Lectura -----------------------------------------------------------------

export async function listarBandeja() {
  await requireRol("administrador");
  const [filas, cuentas] = await Promise.all([
    db
      .select()
      .from(bandejaBancaria)
      .where(inArray(bandejaBancaria.estado, ["pendiente", "no_entendido"]))
      .orderBy(desc(bandejaBancaria.fecha), desc(bandejaBancaria.createdAt)),
    db.select().from(cuentasPersonales).where(eq(cuentasPersonales.activo, true)),
  ]);

  // Egresos del negocio sin cuenta (ej. lo comprado desde una cotizacion): un
  // pago con tarjeta puede ser justamente uno de ellos.
  const desde = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const sinCuenta = await db
    .select({
      id: movimientos.id,
      fecha: movimientos.fecha,
      concepto: movimientos.concepto,
      valor: movimientos.valor,
      tipoDocumento: movimientos.tipoDocumento,
      numeroCotizacion: cotizaciones.numero,
    })
    .from(movimientos)
    .leftJoin(cotizaciones, eq(movimientos.cotizacionId, cotizaciones.id))
    .where(
      and(
        eq(movimientos.ambito, "negocio"),
        eq(movimientos.tipo, "egreso"),
        isNull(movimientos.cuentaPersonalId),
        gte(movimientos.fecha, desde),
      ),
    );
  const iva = Number((await obtenerConfiguracion()).ivaPct) / 100;

  const avisos = filas.map((f) => {
    const monto = f.monto === null ? null : Number(f.monto);
    const cuenta = cuentaPorReferencia(cuentas, f.cuentaRef);
    const destinoCuenta = cuentaPorReferencia(cuentas, f.destinoRef);
    const esMio = rutSolo(f.destinoRut) === RUT_PROPIO || !!destinoCuenta;
    const yaAnotados =
      monto === null || f.tipo === "abono"
        ? []
        : sinCuenta
            .filter((m) => {
              const neto = Number(m.valor);
              const bruto = m.tipoDocumento === "factura" ? Math.round(neto * (1 + iva)) : neto;
              return Math.abs(bruto - monto) <= 2;
            })
            .map((m) => ({ id: m.id, fecha: m.fecha, concepto: m.concepto, numeroCotizacion: m.numeroCotizacion }));
    return {
      id: f.id,
      fuente: f.fuente,
      tipo: f.tipo as Aviso["tipo"] | "desconocido",
      estado: f.estado,
      fecha: f.fecha,
      monto,
      descripcion: f.descripcion,
      destinoNombre: f.destinoNombre,
      destinoBanco: f.destinoBanco,
      comentario: f.comentario,
      extracto: f.extracto,
      cuentaId: cuenta?.id ?? null,
      cuentaNombre: cuenta?.nombre ?? null,
      destinoCuentaId: destinoCuenta?.id ?? null,
      esMio,
      yaAnotados,
    };
  });
  return { avisos, cuentas };
}

export async function contarPendientesBandeja() {
  await requireRol("administrador");
  const filas = await db
    .select({ id: bandejaBancaria.id })
    .from(bandejaBancaria)
    .where(inArray(bandejaBancaria.estado, ["pendiente", "no_entendido"]));
  return filas.length;
}

// ---- Resolucion ---------------------------------------------------------------

export type Resolucion =
  | { accion: "descartar" }
  | { accion: "personal"; fecha: string; concepto: string; categoriaId: string; cuentaId: string; cuotas?: number; valorCuota?: number }
  | {
      accion: "negocio";
      fecha: string;
      concepto: string;
      categoriaId: string;
      cuentaId: string;
      documento: "factura" | "boleta" | "sin_documento";
      cotizacionId: string | null;
      esTaller: boolean;
    }
  | { accion: "ya_anotado"; movimientoId: string; cuentaId: string }
  | { accion: "entre_cuentas"; fecha: string; concepto: string; origenId: string; destinoId: string; categoriaId?: string }
  | { accion: "cobro"; fecha: string; cotizacionId: string; tipo: TipoCobro; categoriaId: string; cuentaId: string };

export async function resolverAviso(id: string, r: Resolucion) {
  const session = await requireRol("administrador");
  const [aviso] = await db.select().from(bandejaBancaria).where(eq(bandejaBancaria.id, id)).limit(1);
  if (!aviso) throw new Error("Ese aviso ya no está.");
  if (aviso.estado === "confirmado" || aviso.estado === "descartado") throw new Error("Ese aviso ya estaba resuelto.");
  const monto = aviso.monto === null ? 0 : Number(aviso.monto);
  const esIngreso = aviso.tipo === "abono";

  if (r.accion !== "descartar" && !(monto > 0)) throw new Error("Este aviso no trae un monto: solo se puede descartar.");

  switch (r.accion) {
    case "descartar":
      break;

    case "personal": {
      const [cuenta] = await db.select().from(cuentasPersonales).where(eq(cuentasPersonales.id, r.cuentaId)).limit(1);
      await crearMovimientoPersonal({
        tipo: esIngreso ? "ingreso" : "egreso",
        fecha: r.fecha,
        concepto: r.concepto,
        categoriaMovimientoId: r.categoriaId,
        valor: monto,
        tipoPago: cuenta?.tipo === "tarjeta" || aviso.tipo === "compra" ? "tarjeta" : "transferencia",
        cuentaPersonalId: r.cuentaId,
        cuotas: r.cuotas,
        valorCuota: r.valorCuota,
      });
      break;
    }

    case "negocio": {
      // Con factura se anota el neto; con boleta o sin documento, lo pagado.
      const iva = Number((await obtenerConfiguracion()).ivaPct);
      const valor = r.documento === "factura" ? Math.round(monto / (1 + iva / 100)) : Math.round(monto);
      await crearMovimiento({
        tipo: esIngreso ? "ingreso" : "egreso",
        fecha: r.fecha,
        concepto: r.concepto,
        categoriaMovimientoId: r.categoriaId,
        tipoDocumento: r.documento,
        valor: String(valor),
        tipoPago: aviso.tipo === "compra" ? "tarjeta" : "transferencia",
        destino: { cotizacionId: r.cotizacionId, esTaller: r.esTaller },
        cuentaPersonalId: r.cuentaId,
      });
      break;
    }

    case "ya_anotado": {
      const filas = await db
        .update(movimientos)
        .set({ cuentaPersonalId: r.cuentaId })
        .where(and(eq(movimientos.id, r.movimientoId), eq(movimientos.ambito, "negocio"), isNull(movimientos.cuentaPersonalId)))
        .returning({ id: movimientos.id });
      if (filas.length === 0) throw new Error("Ese gasto ya tiene cuenta o ya no existe.");
      break;
    }

    case "entre_cuentas":
      await crearTransferenciaPersonal({
        fecha: r.fecha,
        concepto: r.concepto,
        cuentaOrigenId: r.origenId,
        cuentaDestinoId: r.destinoId,
        categoriaId: r.categoriaId,
        monto,
      });
      break;

    case "cobro":
      await registrarCobro(r.cotizacionId, {
        tipo: r.tipo,
        montoConIva: monto,
        fecha: r.fecha,
        tipoPago: "transferencia",
        categoriaMovimientoId: r.categoriaId,
        cuentaPersonalId: r.cuentaId,
      });
      break;
  }

  const descartar = r.accion === "descartar";
  await db
    .update(bandejaBancaria)
    .set({ estado: descartar ? "descartado" : "confirmado", resueltoEn: new Date() })
    .where(eq(bandejaBancaria.id, id));

  // Una transferencia entre mis cuentas llega como dos avisos (sale de una,
  // entra a otra): al anotar uno, el otro se descarta.
  if (r.accion === "entre_cuentas") {
    const cuentas = await db.select().from(cuentasPersonales);
    const otros = await db
      .select()
      .from(bandejaBancaria)
      .where(and(eq(bandejaBancaria.estado, "pendiente"), ne(bandejaBancaria.id, id), eq(bandejaBancaria.monto, String(monto))));
    for (const o of otros) {
      if (o.tipo === aviso.tipo || o.tipo === "compra" || diasEntre(o.fecha, aviso.fecha) > 1) continue;
      const cuentaOtro = cuentaPorReferencia(cuentas, o.cuentaRef);
      const esperada = o.tipo === "abono" ? r.destinoId : r.origenId;
      // Solo se descarta si la cuenta del otro aviso se reconoce con certeza.
      if (!cuentaOtro || cuentaOtro.id !== esperada) continue;
      await db
        .update(bandejaBancaria)
        .set({ estado: "descartado", resueltoEn: new Date(), nota: "Es la otra cara de una transferencia entre tus cuentas." })
        .where(eq(bandejaBancaria.id, o.id));
    }
  }

  await registrarAuditoria({
    profileId: session.userId,
    accion: descartar ? "descartar_aviso_bancario" : "confirmar_aviso_bancario",
    entidad: "bandeja_bancaria",
    entidadId: id,
    detalle: { accion: r.accion, monto },
  });
}
