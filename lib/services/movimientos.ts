import "server-only";
import { and, asc, desc, eq, gte, lte, sql as rawSql, type SQL } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  cotizaciones,
  movimientoCheques,
  movimientos,
} from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { esCategoriaPersonal } from "@/lib/personal/categorias";

// Todo este modulo es exclusivo de administrador — "Flujos de dinero:
// sin acceso (usuario) / acceso total (admin)" en la tabla de permisos
// original. Entradas (compras) es un modulo aparte con reglas distintas.

// A que va asociado un gasto del negocio: a un trabajo (cotizacion) o, si es
// del taller (herramientas, instrumentos, mejoras), marcado como tal.
export type DestinoGasto = { cotizacionId: string | null; esTaller: boolean };

function validarDestino(tipo: "ingreso" | "egreso", destino: DestinoGasto) {
  if (tipo === "egreso" && !destino.cotizacionId && !destino.esTaller) {
    throw new Error(
      "Elige a qué trabajo va este gasto, o márcalo como gasto del taller (herramientas, instrumentos, mejoras).",
    );
  }
}

export type LineaCheque = {
  fecha: string;
  monto: string;
  numeroCheque?: string | null;
};

// Categorias de la contabilidad del negocio: las personales viven en su
// propia pantalla (Mis gastos) y no se ofrecen aca.
export async function listarCategoriasMovimiento(tipo?: "ingreso" | "egreso") {
  await requireRol("oficina");
  const filas = await db
    .select()
    .from(categoriasMovimiento)
    .where(tipo ? eq(categoriasMovimiento.tipo, tipo) : undefined)
    .orderBy(asc(categoriasMovimiento.orden));
  return filas.filter((c) => !esCategoriaPersonal(c.nombre));
}

export async function listarMovimientos(filtros: {
  tipo: "ingreso" | "egreso";
  categoriaMovimientoId?: string;
  tipoPago?: "efectivo" | "transferencia" | "tarjeta";
  desde?: string;
  hasta?: string;
}) {
  await requireRol("oficina");

  // Solo el negocio: lo personal no se mezcla en Ventas ni en Compras y gastos.
  const condiciones: SQL[] = [eq(movimientos.tipo, filtros.tipo), eq(movimientos.ambito, "negocio")];
  if (filtros.categoriaMovimientoId) {
    condiciones.push(
      eq(movimientos.categoriaMovimientoId, filtros.categoriaMovimientoId),
    );
  }
  if (filtros.tipoPago) {
    condiciones.push(eq(movimientos.tipoPago, filtros.tipoPago));
  }
  if (filtros.desde) condiciones.push(gte(movimientos.fecha, filtros.desde));
  if (filtros.hasta) condiciones.push(lte(movimientos.fecha, filtros.hasta));

  return db
    .select({
      id: movimientos.id,
      fecha: movimientos.fecha,
      concepto: movimientos.concepto,
      clienteProveedor: movimientos.clienteProveedor,
      categoriaNombre: categoriasMovimiento.nombre,
      documento: movimientos.documento,
      tipoDocumento: movimientos.tipoDocumento,
      valor: movimientos.valor,
      tipoPago: movimientos.tipoPago,
      origen: movimientos.origen,
      esTaller: movimientos.esTaller,
      numeroCotizacion: cotizaciones.numero,
    })
    .from(movimientos)
    .leftJoin(
      categoriasMovimiento,
      eq(movimientos.categoriaMovimientoId, categoriasMovimiento.id),
    )
    .leftJoin(cotizaciones, eq(movimientos.cotizacionId, cotizaciones.id))
    .where(and(...condiciones))
    .orderBy(desc(movimientos.fecha), desc(movimientos.createdAt));
}

export async function obtenerMovimiento(id: string) {
  await requireRol("oficina");
  const [row] = await db
    .select()
    .from(movimientos)
    .where(and(eq(movimientos.id, id), eq(movimientos.ambito, "negocio")))
    .limit(1);
  if (!row) return null;

  const cheques = await db
    .select({
      fecha: movimientoCheques.fecha,
      monto: movimientoCheques.monto,
      numeroCheque: movimientoCheques.numeroCheque,
    })
    .from(movimientoCheques)
    .where(eq(movimientoCheques.movimientoId, id));

  return { ...row, cheques };
}

// Reemplazo completo al editar: se borran los cheques anteriores y se
// no se valida que la suma de los cheques calce con el valor del
// movimiento (flexible, a pedido del usuario).
async function aplicarCheques(movimientoId: string, cheques: LineaCheque[]) {
  await db.delete(movimientoCheques).where(eq(movimientoCheques.movimientoId, movimientoId));
  if (cheques.length === 0) return;
  await db.insert(movimientoCheques).values(
    cheques.map((c) => ({
      movimientoId,
      fecha: c.fecha,
      monto: c.monto,
      numeroCheque: c.numeroCheque || null,
    })),
  );
}



export async function crearMovimiento(input: {
  tipo: "ingreso" | "egreso";
  fecha: string;
  concepto: string;
  clienteProveedor?: string | null;
  categoriaMovimientoId: string;
  documento?: string | null;
  tipoDocumento: "factura" | "boleta" | "nota_credito" | "sin_documento";
  valor: string;
  tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
  cheques?: LineaCheque[];
  destino: DestinoGasto;
  // Cuenta propia (ej. MercadoPago) por donde salio o entro la plata: la suma a su saldo.
  cuentaPersonalId?: string | null;
}) {
  const session = await requireRol("oficina");
  validarDestino(input.tipo, input.destino);

  const [row] = await db
    .insert(movimientos)
    .values({
      tipo: input.tipo,
      fecha: input.fecha,
      concepto: input.concepto.trim(),
      clienteProveedor: input.clienteProveedor || null,
      categoriaMovimientoId: input.categoriaMovimientoId,
      documento: input.documento || null,
      tipoDocumento: input.tipoDocumento,
      valor: input.valor,
      tipoPago: input.tipoPago,
      cuentaPersonalId: input.cuentaPersonalId || null,
      origen: "manual",
      cotizacionId: input.tipo === "egreso" ? input.destino.cotizacionId : null,
      esTaller: input.tipo === "egreso" ? input.destino.esTaller : false,
      createdBy: session.userId,
    })
    .returning();

  if (input.tipoPago === "cheque" && input.cheques?.length) {
    await aplicarCheques(row.id, input.cheques);
  }

  await registrarAuditoria({
    profileId: session.userId,
    accion: input.tipo === "ingreso" ? "crear_ingreso" : "crear_egreso",
    entidad: "movimientos",
    entidadId: row.id,
    detalle: {
      valor: input.valor,
      concepto: input.concepto,
      cheques: input.cheques?.length ?? 0,
    },
  });

  return row;
}

export async function actualizarMovimiento(
  id: string,
  input: {
    fecha: string;
    concepto: string;
    clienteProveedor?: string | null;
    categoriaMovimientoId: string;
    documento?: string | null;
    tipoDocumento: "factura" | "boleta" | "nota_credito" | "sin_documento";
    valor: string;
    tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
    cheques?: LineaCheque[];
    destino: DestinoGasto;
  },
) {
  const session = await requireRol("oficina");

  // Lo que nace de una cotizacion o de una compra de trabajo es el reflejo
  // de ese trabajo: editarlo por aca lo dejaria distinto de su origen. Se
  // edita desde el trabajo. La UI ya no ofrece el formulario en ese caso,
  // pero se valida igual en el servidor.
  const [actual] = await db
    .select({ origen: movimientos.origen, tipo: movimientos.tipo, ambito: movimientos.ambito })
    .from(movimientos)
    .where(eq(movimientos.id, id))
    .limit(1);
  if (!actual) throw new Error("Movimiento no encontrado.");
  // Los gastos fijos y los personales no se asocian a un trabajo.
  if (actual.origen === "manual" && actual.ambito === "negocio") {
    validarDestino(actual.tipo, input.destino);
  }
  if (actual.origen === "cotizacion" || actual.origen === "compra_trabajo" || actual.origen === "compra") {
    throw new Error("Este movimiento viene de un trabajo — editalo desde su cotizacion.");
  }

  await db
    .update(movimientos)
    .set({
      fecha: input.fecha,
      concepto: input.concepto.trim(),
      clienteProveedor: input.clienteProveedor || null,
      categoriaMovimientoId: input.categoriaMovimientoId,
      documento: input.documento || null,
      tipoDocumento: input.tipoDocumento,
      valor: input.valor,
      tipoPago: input.tipoPago,
      ...(actual.tipo === "egreso" && actual.origen === "manual"
        ? { cotizacionId: input.destino.cotizacionId, esTaller: input.destino.esTaller }
        : {}),
    })
    .where(eq(movimientos.id, id));

  // Siempre se reemplaza (incluso a vacio) para que cambiar el tipo de
  // pago fuera de "cheque" limpie las lineas que hubiera antes.
  await aplicarCheques(id, input.tipoPago === "cheque" ? input.cheques ?? [] : []);

  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_movimiento",
    entidad: "movimientos",
    entidadId: id,
    detalle: { valor: input.valor, concepto: input.concepto },
  });
}

export async function eliminarMovimiento(id: string) {
  const session = await requireRol("oficina");
  await db.delete(movimientos).where(eq(movimientos.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_movimiento",
    entidad: "movimientos",
    entidadId: id,
  });
}

// Categorias del negocio que el dueño crea desde Ingresos / Egresos. Las
// personales se crean en Mis gastos y no se mezclan aca.
export async function crearCategoriaNegocio(tipo: "ingreso" | "egreso", nombreCrudo: string) {
  const session = await requireRol("oficina");
  const nombre = nombreCrudo.trim();
  if (nombre.length < 2) throw new Error("Escribe el nombre de la categoría.");
  if (esCategoriaPersonal(nombre)) throw new Error("Ese nombre se reserva para categorías personales.");

  const existentes = await db.select().from(categoriasMovimiento).where(eq(categoriasMovimiento.tipo, tipo));
  const repetida = existentes.find((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
  if (repetida?.activo) throw new Error("Ya existe una categoría con ese nombre.");

  // Si estaba oculta, se vuelve a mostrar en vez de duplicarla.
  if (repetida) {
    await db.update(categoriasMovimiento).set({ activo: true }).where(eq(categoriasMovimiento.id, repetida.id));
  } else {
    const orden = existentes.reduce((m, c) => Math.max(m, c.orden), 0) + 10;
    await db.insert(categoriasMovimiento).values({ tipo, nombre, orden });
  }
  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_categoria_negocio",
    entidad: "categorias_movimiento",
    detalle: { tipo, nombre },
  });
}
