import "server-only";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { esCategoriaPersonal } from "@/lib/personal/categorias";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  cuentasPersonales,
  cuotasTarjeta,
  gastosFijos,
  movimientos,
} from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { fechaEnChile, hoyEnChile } from "@/lib/fechas";
import { valorUf } from "@/lib/personal/uf";
import { armarCuotas, listarCuentasPersonales, saldosCuentas } from "@/lib/services/personal";

export type EstadoGastoFijo = "activo" | "pausado" | "finalizado";

// Los gastos fijos del negocio los ve la oficina; los personales solo el
// administrador (son parte de sus finanzas personales).
export type AmbitoGastoFijo = "negocio" | "personal";
const rolDe = (ambito: AmbitoGastoFijo) => (ambito === "personal" ? "administrador" : "oficina");

async function categoriaCoincide(categoriaId: string, ambito: AmbitoGastoFijo) {
  const [cat] = await db
    .select()
    .from(categoriasMovimiento)
    .where(eq(categoriasMovimiento.id, categoriaId))
    .limit(1);
  if (!cat || cat.tipo !== "egreso" || esCategoriaPersonal(cat.nombre) !== (ambito === "personal")) {
    throw new Error(
      ambito === "personal"
        ? "Elige una categoría personal para este gasto fijo."
        : "Elige una categoría del negocio para este gasto fijo.",
    );
  }
}

// Carga un gasto fijo y comprueba que quien llama puede tocarlo segun su ambito.
async function cargarConPermiso(id: string) {
  const [row] = await db.select().from(gastosFijos).where(eq(gastosFijos.id, id)).limit(1);
  if (!row) throw new Error("El gasto fijo ya no existe.");
  const session = await requireRol(rolDe(row.ambito));
  return { row, session };
}

export async function listarGastosFijos(ambito: AmbitoGastoFijo = "negocio") {
  await requireRol(rolDe(ambito));
  return db
    .select({
      id: gastosFijos.id,
      nombre: gastosFijos.nombre,
      categoriaMovimientoId: gastosFijos.categoriaMovimientoId,
      categoriaNombre: categoriasMovimiento.nombre,
      montoMensual: gastosFijos.montoMensual,
      fechaInicio: gastosFijos.fechaInicio,
      duracionTipo: gastosFijos.duracionTipo,
      duracionMeses: gastosFijos.duracionMeses,
      estado: gastosFijos.estado,
      cuentaPersonalId: gastosFijos.cuentaPersonalId,
      cuentaNombre: cuentasPersonales.nombre,
      automatico: gastosFijos.automatico,
      moneda: gastosFijos.moneda,
      montoUf: gastosFijos.montoUf,
      diaVencimiento: gastosFijos.diaVencimiento,
    })
    .from(gastosFijos)
    .leftJoin(
      categoriasMovimiento,
      eq(gastosFijos.categoriaMovimientoId, categoriasMovimiento.id),
    )
    .leftJoin(cuentasPersonales, eq(gastosFijos.cuentaPersonalId, cuentasPersonales.id))
    .where(eq(gastosFijos.ambito, ambito))
    .orderBy(asc(gastosFijos.nombre));
}

export async function obtenerGastoFijo(id: string) {
  await requireRol("oficina");
  const [row] = await db
    .select()
    .from(gastosFijos)
    .where(eq(gastosFijos.id, id))
    .limit(1);
  if (row?.ambito === "personal") await requireRol("administrador");
  return row ?? null;
}

export async function crearGastoFijo(input: {
  nombre: string;
  categoriaMovimientoId: string;
  montoMensual: string;
  fechaInicio: string;
  duracionTipo: "meses" | "indefinido";
  duracionMeses?: string | null;
  ambito?: AmbitoGastoFijo;
  cuentaPersonalId?: string | null;
  automatico?: boolean;
  moneda?: "CLP" | "UF";
  montoUf?: string | null;
  diaVencimiento?: number | null;
}) {
  const ambito = input.ambito ?? "negocio";
  const session = await requireRol(rolDe(ambito));
  await categoriaCoincide(input.categoriaMovimientoId, ambito);
  const cuenta = await validarCuentaDelGasto(ambito, input.cuentaPersonalId, input.automatico);
  const [row] = await db
    .insert(gastosFijos)
    .values({
      ambito,
      nombre: input.nombre.trim(),
      categoriaMovimientoId: input.categoriaMovimientoId,
      montoMensual: input.montoMensual,
      fechaInicio: input.fechaInicio,
      duracionTipo: input.duracionTipo,
      duracionMeses:
        input.duracionTipo === "meses" ? Number(input.duracionMeses) : null,
      cuentaPersonalId: cuenta,
      automatico: cuenta ? !!input.automatico : false,
      ...(await datosDeMoneda(ambito, input.moneda, input.montoUf, input.montoMensual)),
      diaVencimiento: diaValido(ambito, input.diaVencimiento),
      createdBy: session.userId,
    })
    .returning();

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_gasto_fijo",
    entidad: "gastos_fijos",
    entidadId: row.id,
    detalle: { nombre: row.nombre, montoMensual: input.montoMensual },
  });

  return row;
}

export async function actualizarGastoFijo(
  id: string,
  input: {
    nombre: string;
    categoriaMovimientoId: string;
    montoMensual: string;
    fechaInicio: string;
    duracionTipo: "meses" | "indefinido";
    duracionMeses?: string | null;
    cuentaPersonalId?: string | null;
    automatico?: boolean;
    moneda?: "CLP" | "UF";
    montoUf?: string | null;
    diaVencimiento?: number | null;
  },
) {
  const { row: actual, session } = await cargarConPermiso(id);
  await categoriaCoincide(input.categoriaMovimientoId, actual.ambito);
  const cuenta = await validarCuentaDelGasto(actual.ambito, input.cuentaPersonalId, input.automatico);
  await db
    .update(gastosFijos)
    .set({
      nombre: input.nombre.trim(),
      categoriaMovimientoId: input.categoriaMovimientoId,
      montoMensual: input.montoMensual,
      fechaInicio: input.fechaInicio,
      duracionTipo: input.duracionTipo,
      duracionMeses:
        input.duracionTipo === "meses" ? Number(input.duracionMeses) : null,
      cuentaPersonalId: cuenta,
      automatico: cuenta ? !!input.automatico : false,
      ...(await datosDeMoneda(actual.ambito, input.moneda, input.montoUf, input.montoMensual, actual.montoMensual)),
      diaVencimiento: diaValido(actual.ambito, input.diaVencimiento),
    })
    .where(eq(gastosFijos.id, id));

  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_gasto_fijo",
    entidad: "gastos_fijos",
    entidadId: id,
  });
}

// "pausado" = temporal (se puede reactivar). "finalizado" = permanente
// (tipico de un indefinido que termino). "activo" = reactivar desde
// cualquiera de los dos. Ninguno de los tres borra el historial ya
// generado — solo Eliminar borra la definicion del gasto fijo en si.
const ACCION_POR_ESTADO: Record<EstadoGastoFijo, string> = {
  activo: "reactivar_gasto_fijo",
  pausado: "pausar_gasto_fijo",
  finalizado: "finalizar_gasto_fijo",
};

export async function cambiarEstadoGastoFijo(
  id: string,
  estado: EstadoGastoFijo,
) {
  const { session } = await cargarConPermiso(id);
  await db.update(gastosFijos).set({ estado }).where(eq(gastosFijos.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: ACCION_POR_ESTADO[estado],
    entidad: "gastos_fijos",
    entidadId: id,
  });
}

export async function eliminarGastoFijo(id: string) {
  const { session } = await cargarConPermiso(id);
  await db.delete(gastosFijos).where(eq(gastosFijos.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_gasto_fijo",
    entidad: "gastos_fijos",
    entidadId: id,
  });
}

function mesesTranscurridos(fechaInicio: string, hoy: Date) {
  const inicio = new Date(fechaInicio);
  return (
    (hoy.getFullYear() - inicio.getFullYear()) * 12 +
    (hoy.getMonth() - inicio.getMonth())
  );
}

// Genera el egreso del mes en curso para cada gasto fijo activo que no lo
// tenga ya generado. Pensado para llamarse desde un boton manual por ahora
// (no hay cron configurado todavia); cuando se despliegue, un cron
// mensual (Vercel Cron o pg_cron de Supabase) puede llamar a esta misma
// funcion sin cambios.
export async function generarEgresosDelMes(ambito: AmbitoGastoFijo = "negocio") {
  const session = await requireRol(rolDe(ambito));
  // Lo personal: los automaticos se anotan solos; los demas se pagan a mano.
  if (ambito === "personal") return generarAutomaticosPersonalesInterno(session.userId);
  const hoy = new Date();
  const primerDiaMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const ultimoDiaMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
  const fechaGeneracion = fechaEnChile(hoy);

  const activos = await db
    .select()
    .from(gastosFijos)
    .where(and(eq(gastosFijos.estado, "activo"), eq(gastosFijos.ambito, ambito)));

  let generados = 0;
  let omitidos = 0;

  for (const gasto of activos) {
    if (new Date(gasto.fechaInicio) > ultimoDiaMes) {
      omitidos++;
      continue; // todavia no empieza
    }

    if (gasto.duracionTipo === "meses" && gasto.duracionMeses) {
      const transcurridos = mesesTranscurridos(gasto.fechaInicio, hoy);
      if (transcurridos >= gasto.duracionMeses) {
        omitidos++;
        continue; // ya se cumplieron todas las cuotas
      }
    }

    // Se compara contra created_at (cuando se genero el registro), no
    // contra fecha (cuando se pago). El admin puede editar la fecha/monto
    // despues si el pago cayo fuera de plazo, y eso no debe hacer que este
    // chequeo lo vuelva a generar duplicado el mismo mes.
    const [yaGenerado] = await db
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(
        and(
          eq(movimientos.origen, "gasto_fijo"),
          eq(movimientos.origenId, gasto.id),
          gte(movimientos.createdAt, primerDiaMes),
          lte(movimientos.createdAt, ultimoDiaMes),
        ),
      )
      .limit(1);

    if (yaGenerado) {
      omitidos++;
      continue;
    }

    await db.insert(movimientos).values({
      tipo: "egreso",
      ambito,
      fecha: fechaGeneracion,
      concepto: gasto.nombre,
      categoriaMovimientoId: gasto.categoriaMovimientoId,
      documento: "GASTO FIJO",
      valor: gasto.montoMensual,
      tipoPago: "transferencia",
      origen: "gasto_fijo",
      origenId: gasto.id,
      createdBy: session.userId,
    });
    generados++;
  }

  await registrarAuditoria({
    profileId: session.userId,
    accion: "generar_egresos_gastos_fijos",
    entidad: "movimientos",
    detalle: { generados, omitidos, mes: fechaGeneracion.slice(0, 7) },
  });

  return { generados, omitidos };
}

// ---------------------------------------------------------------------
// Vista anual (2026-10-13)
// ---------------------------------------------------------------------

export type CeldaGastoAnual =
  | { estado: "pagado"; valor: string; fecha: string; movimientoId: string }
  | { estado: "pendiente" }
  | { estado: "no_corresponde" };

export type FilaGastoAnual = {
  id: string;
  nombre: string;
  categoria: string;
  montoMensual: string;
  estadoGasto: EstadoGastoFijo;
  meses: CeldaGastoAnual[]; // 12, de enero a diciembre
  totalPagado: number;
  mesesPendientes: number;
};

// Los 12 meses del año de un vistazo, como la planilla que se usaba antes:
// que gasto se pago en que mes y cual quedo pendiente.
//
// "Pagado" se decide por movimientos.fecha (la fecha contable del pago), no
// por created_at. Son cosas distintas a proposito: created_at es cuando se
// genero el registro y es lo que usa generarEgresosDelMes para no duplicar,
// pero en una vista de año lo que importa es en que mes cayo la plata.
//
// Un mes puede quedar en tres estados: pagado, pendiente (el gasto estaba
// vigente ese mes y ya paso, pero no hay egreso) o no corresponde (el gasto
// todavia no empezaba, ya termino sus cuotas, o el mes es futuro).
export async function gastosFijosDelAnio(anio: number, ambito: AmbitoGastoFijo = "negocio") {
  await requireRol(rolDe(ambito));

  const gastos = await db
    .select({
      id: gastosFijos.id,
      nombre: gastosFijos.nombre,
      categoria: categoriasMovimiento.nombre,
      montoMensual: gastosFijos.montoMensual,
      fechaInicio: gastosFijos.fechaInicio,
      duracionTipo: gastosFijos.duracionTipo,
      duracionMeses: gastosFijos.duracionMeses,
      estado: gastosFijos.estado,
    })
    .from(gastosFijos)
    .innerJoin(
      categoriasMovimiento,
      eq(gastosFijos.categoriaMovimientoId, categoriasMovimiento.id),
    )
    .where(eq(gastosFijos.ambito, ambito))
    .orderBy(asc(gastosFijos.nombre));

  const pagos = await db
    .select({
      id: movimientos.id,
      origenId: movimientos.origenId,
      fecha: movimientos.fecha,
      valor: movimientos.valor,
    })
    .from(movimientos)
    .where(
      and(
        eq(movimientos.origen, "gasto_fijo"),
        eq(movimientos.ambito, ambito),
        gte(movimientos.fecha, `${anio}-01-01`),
        lte(movimientos.fecha, `${anio}-12-31`),
      ),
    );

  // Un gasto puede tener mas de un pago en el mismo mes (se corrigio, se
  // pago en cuotas). Se suman y se muestra el ultimo movimiento, que es el
  // que se abre al hacer clic.
  const porGastoYMes = new Map<string, { total: number; fecha: string; id: string }>();
  for (const p of pagos) {
    if (!p.origenId) continue;
    const mes = Number(p.fecha.slice(5, 7)) - 1;
    const llave = `${p.origenId}:${mes}`;
    const previo = porGastoYMes.get(llave);
    porGastoYMes.set(llave, {
      total: (previo?.total ?? 0) + Number(p.valor),
      fecha: p.fecha,
      id: p.id,
    });
  }

  // Hasta que mes tiene sentido hablar de "pendiente": el actual si estamos
  // en este año, diciembre si el año ya paso, ninguno si es futuro.
  const hoy = new Date(`${fechaEnChile(new Date())}T00:00:00`);
  const mesTope =
    anio < hoy.getFullYear() ? 11 : anio > hoy.getFullYear() ? -1 : hoy.getMonth();

  const filas: FilaGastoAnual[] = gastos.map((g) => {
    const inicio = new Date(`${g.fechaInicio}T00:00:00`);
    const meses: CeldaGastoAnual[] = [];
    let totalPagado = 0;
    let mesesPendientes = 0;

    for (let mes = 0; mes < 12; mes++) {
      const pago = porGastoYMes.get(`${g.id}:${mes}`);
      if (pago) {
        totalPagado += pago.total;
        meses.push({
          estado: "pagado",
          valor: String(pago.total),
          fecha: pago.fecha,
          movimientoId: pago.id,
        });
        continue;
      }

      // Vigencia: empezo antes del fin de este mes y, si tiene cuotas
      // contadas, todavia le quedaban.
      const finDelMes = new Date(anio, mes + 1, 0);
      let vigente = inicio <= finDelMes;
      if (vigente && g.duracionTipo === "meses" && g.duracionMeses) {
        const transcurridos =
          (anio - inicio.getFullYear()) * 12 + (mes - inicio.getMonth());
        vigente = transcurridos < g.duracionMeses;
      }

      // Solo un gasto ACTIVO puede quedar debiendo un mes. Uno pausado o
      // finalizado no se esta pagando, asi que marcarlo pendiente seria
      // mentir: la grilla saldria llena de amarillo por gastos que nadie
      // espera pagar (2026-10-13, al cargar los 28 del Excel pausados).
      if (g.estado === "activo" && vigente && mes <= mesTope) {
        mesesPendientes++;
        meses.push({ estado: "pendiente" });
      } else {
        meses.push({ estado: "no_corresponde" });
      }
    }

    return {
      id: g.id,
      nombre: g.nombre,
      categoria: g.categoria,
      montoMensual: g.montoMensual,
      estadoGasto: g.estado,
      meses,
      totalPagado,
      mesesPendientes,
    };
  });

  // Años con movimiento, para el selector (siempre incluye el actual).
  const anios = await db
    .selectDistinct({ anio: sql<string>`left(${movimientos.fecha}::text, 4)` })
    .from(movimientos)
    .where(and(eq(movimientos.origen, "gasto_fijo"), eq(movimientos.ambito, ambito)));
  const listaAnios = [
    ...new Set([...anios.map((a) => Number(a.anio)), hoy.getFullYear()]),
  ].sort((a, b) => b - a);

  return { filas, anios: listaAnios };
}

// ---------------------------------------------------------------------
// Gastos fijos personales con cuenta (2026-10-27)
// ---------------------------------------------------------------------

// Solo los personales llevan cuenta. "Automatico" exige cuenta: es lo que
// permite anotar el gasto solo, ya descontado de ella.
async function validarCuentaDelGasto(
  ambito: AmbitoGastoFijo,
  cuentaId: string | null | undefined,
  automatico: boolean | undefined,
) {
  if (ambito !== "personal" || !cuentaId) {
    if (ambito === "personal" && automatico) throw new Error("Para que se anote solo, elige la cuenta con que se paga.");
    return null;
  }
  const cuentas = await listarCuentasPersonales();
  if (!cuentas.some((c) => c.id === cuentaId)) throw new Error("Esa cuenta no existe.");
  return cuentaId;
}

function mesDe(fechaIso: string) {
  return { anio: Number(fechaIso.slice(0, 4)), mes: Number(fechaIso.slice(5, 7)) };
}

// El gasto ya empezo y, si tiene cuotas contadas, todavia le quedan.
function corresponderEnMes(
  gasto: { fechaInicio: string; duracionTipo: "meses" | "indefinido"; duracionMeses: number | null },
  hoy: string,
) {
  const h = mesDe(hoy);
  const i = mesDe(gasto.fechaInicio);
  const transcurridos = (h.anio - i.anio) * 12 + (h.mes - i.mes);
  if (transcurridos < 0) return false;
  if (gasto.duracionTipo === "meses" && gasto.duracionMeses && transcurridos >= gasto.duracionMeses) return false;
  return true;
}

function rangoMes(hoy: string) {
  const { anio, mes } = mesDe(hoy);
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return { desde: `${hoy.slice(0, 7)}-01`, hasta: `${hoy.slice(0, 7)}-${String(ultimo).padStart(2, "0")}`, ultimo };
}

async function idsYaAnotadosEnElMes(ids: string[], desde: string, hasta: string) {
  if (!ids.length) return new Set<string>();
  const filas = await db
    .select({ origenId: movimientos.origenId })
    .from(movimientos)
    .where(
      and(
        eq(movimientos.origen, "gasto_fijo"),
        eq(movimientos.ambito, "personal"),
        inArray(movimientos.origenId, ids),
        gte(movimientos.fecha, desde),
        lte(movimientos.fecha, hasta),
      ),
    );
  return new Set(filas.map((f) => f.origenId));
}

// Anota el gasto en la cuenta: egreso personal y, si la cuenta es una
// tarjeta de credito, su cuota unica (se cobra en el estado de cuenta que
// toque segun la fecha).
async function anotarGastoFijoPersonal(
  gasto: typeof gastosFijos.$inferSelect,
  cuenta: { id: string; tipo: string; diaCorte: number | null; diaPago: number | null; nombre: string },
  fecha: string,
  createdBy: string | null,
  valor: number,
) {
  const esTarjeta = cuenta.tipo === "tarjeta";
  if (esTarjeta && (!cuenta.diaCorte || !cuenta.diaPago)) {
    throw new Error(`Define el día de corte y el de pago de ${cuenta.nombre} para poder anotar gastos con ella.`);
  }
  await db.transaction(async (tx) => {
    const [mov] = await tx
      .insert(movimientos)
      .values({
        tipo: "egreso",
        ambito: "personal",
        fecha,
        concepto: gasto.nombre,
        categoriaMovimientoId: gasto.categoriaMovimientoId,
        documento: "GASTO FIJO",
        tipoDocumento: "sin_documento",
        valor: String(Math.round(valor)),
        tipoPago: esTarjeta ? "tarjeta" : "transferencia",
        cuentaPersonalId: cuenta.id,
        origen: "gasto_fijo",
        origenId: gasto.id,
        createdBy,
      })
      .returning();
    if (esTarjeta) {
      await tx.insert(cuotasTarjeta).values(armarCuotas(mov.id, cuenta, fecha, Math.round(valor), 1));
    }
  });
}

// Anota los gastos fijos personales marcados "automatico" cuyo dia de cobro
// ya llego este mes (el dia de su fecha de inicio) y que todavia no estan
// anotados. Lo llama el cron diario y el boton de la pantalla; no revisa
// sesion: quien lo expone es responsable de autenticar.
export async function generarAutomaticosPersonalesInterno(createdBy: string | null) {
  const hoy = hoyEnChile();
  const { desde, hasta, ultimo } = rangoMes(hoy);
  const diaHoy = Number(hoy.slice(8, 10));

  const activos = await db
    .select()
    .from(gastosFijos)
    .where(
      and(eq(gastosFijos.estado, "activo"), eq(gastosFijos.ambito, "personal"), eq(gastosFijos.automatico, true)),
    );
  const cuentas = await db.select().from(cuentasPersonales);
  const yaAnotados = await idsYaAnotadosEnElMes(
    activos.map((g) => g.id),
    desde,
    hasta,
  );

  let generados = 0;
  let omitidos = 0;
  const problemas: string[] = [];
  for (const gasto of activos) {
    const cuenta = cuentas.find((c) => c.id === gasto.cuentaPersonalId);
    const diaCobro = Math.min(gasto.diaVencimiento ?? Number(gasto.fechaInicio.slice(8, 10)), ultimo);
    if (!cuenta || !corresponderEnMes(gasto, hoy) || yaAnotados.has(gasto.id) || diaHoy < diaCobro) {
      omitidos++;
      continue;
    }
    try {
      const fechaCobro = `${hoy.slice(0, 7)}-${String(diaCobro).padStart(2, "0")}`;
      let valor = Number(gasto.montoMensual);
      if (gasto.moneda === "UF") {
        const uf = await valorUf(fechaCobro);
        if (!uf) throw new Error("No se pudo obtener el valor de la UF; anótalo a mano.");
        valor = Number(gasto.montoUf) * uf;
      }
      await anotarGastoFijoPersonal(gasto, cuenta, fechaCobro, createdBy, valor);
      generados++;
    } catch (e) {
      omitidos++;
      problemas.push(`${gasto.nombre}: ${e instanceof Error ? e.message : "error"}`);
    }
  }

  if (generados > 0 || problemas.length > 0) {
    await registrarAuditoria({
      profileId: createdBy,
      accion: "generar_gastos_fijos_automaticos",
      entidad: "movimientos",
      detalle: { generados, omitidos, mes: hoy.slice(0, 7), problemas },
    });
  }
  return { generados, omitidos, problemas };
}

export type GastoPorPagar = {
  id: string;
  nombre: string;
  categoriaNombre: string | null;
  monto: number;
  cuentaPersonalId: string | null;
  moneda: "CLP" | "UF";
  montoUf: number | null;
  // Fecha de vencimiento de este mes (YYYY-MM-DD), si el gasto tiene dia.
  vence: string | null;
};

// Los gastos fijos personales que se pagan a mano (creditos, por ejemplo)
// y todavia no tienen su pago anotado este mes.
export async function listarPorPagarPersonales(): Promise<GastoPorPagar[]> {
  await requireRol("administrador");
  const hoy = hoyEnChile();
  const { desde, hasta } = rangoMes(hoy);
  const gastos = await db
    .select({
      id: gastosFijos.id,
      nombre: gastosFijos.nombre,
      categoriaNombre: categoriasMovimiento.nombre,
      monto: gastosFijos.montoMensual,
      cuentaPersonalId: gastosFijos.cuentaPersonalId,
      fechaInicio: gastosFijos.fechaInicio,
      duracionTipo: gastosFijos.duracionTipo,
      duracionMeses: gastosFijos.duracionMeses,
      moneda: gastosFijos.moneda,
      montoUf: gastosFijos.montoUf,
      diaVencimiento: gastosFijos.diaVencimiento,
    })
    .from(gastosFijos)
    .leftJoin(categoriasMovimiento, eq(gastosFijos.categoriaMovimientoId, categoriasMovimiento.id))
    .where(and(eq(gastosFijos.estado, "activo"), eq(gastosFijos.ambito, "personal"), eq(gastosFijos.automatico, false)))
    .orderBy(asc(gastosFijos.nombre));
  const vigentes = gastos.filter((g) => corresponderEnMes(g, hoy));
  const pagados = await idsYaAnotadosEnElMes(
    vigentes.map((g) => g.id),
    desde,
    hasta,
  );
  const { ultimo } = rangoMes(hoy);
  const lista: GastoPorPagar[] = vigentes
    .filter((g) => !pagados.has(g.id))
    .map((g) => ({
      id: g.id,
      nombre: g.nombre,
      categoriaNombre: g.categoriaNombre,
      monto: Number(g.monto),
      cuentaPersonalId: g.cuentaPersonalId,
      moneda: g.moneda === "UF" ? "UF" : "CLP",
      montoUf: g.montoUf === null ? null : Number(g.montoUf),
      vence: g.diaVencimiento
        ? `${hoy.slice(0, 7)}-${String(Math.min(g.diaVencimiento, ultimo)).padStart(2, "0")}`
        : null,
    }));
  // Los que vencen antes, primero; los sin fecha, al final.
  return lista.sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999") || a.nombre.localeCompare(b.nombre));
}

// Paga a mano un gasto fijo personal eligiendo la cuenta. Avisa si la cuenta
// queda con saldo negativo (hay que transferir plata a ella).
export async function pagarGastoFijoPersonal(id: string, cuentaId: string, fecha: string, montoPesos?: number) {
  const session = await requireRol("administrador");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error("Falta la fecha del pago.");
  const [gasto] = await db.select().from(gastosFijos).where(eq(gastosFijos.id, id)).limit(1);
  if (!gasto || gasto.ambito !== "personal") throw new Error("El gasto fijo ya no existe.");

  const cuentas = await listarCuentasPersonales();
  const cuenta = cuentas.find((c) => c.id === cuentaId);
  if (!cuenta) throw new Error("Elige la cuenta con que pagaste.");

  const { desde, hasta } = rangoMes(fecha);
  if ((await idsYaAnotadosEnElMes([id], desde, hasta)).has(id)) {
    throw new Error("Ese gasto ya tiene su pago anotado en ese mes.");
  }

  const valor = montoPesos ?? Number(gasto.montoMensual);
  if (!(valor > 0)) throw new Error("El monto en pesos debe ser mayor que cero.");
  if (gasto.moneda === "UF" && montoPesos === undefined) throw new Error("Indica el monto en pesos de este mes.");
  await anotarGastoFijoPersonal(gasto, cuenta, fecha, session.userId, valor);
  await registrarAuditoria({
    profileId: session.userId,
    accion: "pagar_gasto_fijo_personal",
    entidad: "gastos_fijos",
    entidadId: id,
    detalle: { cuentaId, fecha, valor },
  });

  const saldo = (await saldosCuentas()).filas.find((f) => f.cuentaId === cuentaId);
  if (saldo && cuenta.tipo === "cuenta" && saldo.saldo < 0) {
    return { aviso: `${cuenta.nombre} quedó con saldo negativo. Transfiere plata a esa cuenta desde otra.`, saldo: saldo.saldo };
  }
  return { aviso: null, saldo: saldo?.saldo ?? 0 };
}

// En UF la cuota se guarda en UF; "montoMensual" queda como estimacion en
// pesos con la UF de hoy (el monto real se calcula al pagar). Solo lo
// personal puede estar en UF.
async function datosDeMoneda(
  ambito: AmbitoGastoFijo,
  moneda: "CLP" | "UF" | undefined,
  montoUf: string | null | undefined,
  montoMensual: string,
  montoPrevio?: string,
) {
  if (ambito !== "personal" || moneda !== "UF") return { moneda: "CLP", montoUf: null };
  const uf = Number(montoUf);
  if (!(uf > 0)) throw new Error("Indica la cuota en UF.");
  const hoy = await valorUf(hoyEnChile());
  const estimado = hoy ? Math.round(uf * hoy) : Number(montoPrevio ?? montoMensual) || 0;
  return { moneda: "UF", montoUf: String(uf), montoMensual: String(estimado) };
}

// Para que la pantalla de pago proponga el valor de la UF de una fecha.
export async function obtenerValorUf(fecha: string) {
  await requireRol("administrador");
  return valorUf(fecha);
}

// Dia de vencimiento: solo lo personal lo lleva (1 a 31).
function diaValido(ambito: AmbitoGastoFijo, dia: number | null | undefined) {
  if (ambito !== "personal" || dia === null || dia === undefined) return null;
  if (!(Number.isInteger(dia) && dia >= 1 && dia <= 31)) throw new Error("El día de vencimiento debe ir entre 1 y 31.");
  return dia;
}
