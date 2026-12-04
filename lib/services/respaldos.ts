import "server-only";
import ExcelJS from "exceljs";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  configuracionGeneral,
  proveedores,
  categoriasMovimiento,
  clientes,
  movimientos,
  movimientoCheques,
  gastosFijos,
  notificaciones,
  cotizaciones,
  cotizacionItems,
  f29Pagos,
  presupuestoPersonal,
  cuentasPersonales,
  categoriasTransferencia,
  transferenciasPersonales,
  cuotasTarjeta,
  publicaciones,
  agenteConversaciones,
  agenteUsos,
} from "@/lib/db/schema";

// Las tablas de datos del negocio. Quedan afuera a proposito:
// `profiles` (su id es FK real a auth.users de Supabase, que vive fuera
// de este schema — restaurarla a ciegas podria dejar cuentas sin poder
// entrar), `intentos_login` y `audit_log` (historial de seguridad, no
// tiene sentido revertirlo a un estado viejo).
const TABLAS_RESPALDO: { nombre: string; tabla: PgTable }[] = [
  { nombre: "configuracion_general", tabla: configuracionGeneral },
  { nombre: "proveedores", tabla: proveedores },
  { nombre: "categorias_movimiento", tabla: categoriasMovimiento },
  { nombre: "clientes", tabla: clientes },
  { nombre: "movimientos", tabla: movimientos },
  { nombre: "movimiento_cheques", tabla: movimientoCheques },
  { nombre: "gastos_fijos", tabla: gastosFijos },
  { nombre: "notificaciones", tabla: notificaciones },
  { nombre: "cotizaciones", tabla: cotizaciones },
  { nombre: "cotizacion_items", tabla: cotizacionItems },
  { nombre: "f29_pagos", tabla: f29Pagos },
  { nombre: "presupuesto_personal", tabla: presupuestoPersonal },
  { nombre: "cuentas_personales", tabla: cuentasPersonales },
  { nombre: "categorias_transferencia", tabla: categoriasTransferencia },
  { nombre: "transferencias_personales", tabla: transferenciasPersonales },
  { nombre: "cuotas_tarjeta", tabla: cuotasTarjeta },
  { nombre: "publicaciones", tabla: publicaciones },
  { nombre: "agente_conversaciones", tabla: agenteConversaciones },
  { nombre: "agente_usos", tabla: agenteUsos },
];

// Serializador/deserializador GENERICO basado en el tipo de dato de cada
// columna (getTableColumns expone columnType/dataType) — evita
// hardcodear las 28 tablas a mano. Todo se escribe como texto de celda
// (nunca se deja que ExcelJS auto-detecte numero/fecha), mismo criterio
// ya usado en todo este proyecto de preferir `.text` sobre `.value` al
// leer Excel.
function serializarValor(valor: unknown, dataType: string): string {
  if (valor === null || valor === undefined) return "";
  if (dataType === "date") return (valor as Date).toISOString();
  if (dataType === "json" || dataType === "array") return JSON.stringify(valor);
  return String(valor);
}

function deserializarValor(texto: string, dataType: string): unknown {
  if (texto === "") return null;
  if (dataType === "date") return new Date(texto);
  if (dataType === "json" || dataType === "array") return JSON.parse(texto);
  if (dataType === "boolean") return texto === "true";
  if (dataType === "number") return Number(texto);
  return texto; // uuid, text, enum, numeric-como-string, date-como-string
}

export async function generarRespaldoCompleto(): Promise<Buffer> {
  await requireRol("administrador");

  const wb = new ExcelJS.Workbook();
  for (const { nombre, tabla } of TABLAS_RESPALDO) {
    const columnas = getTableColumns(tabla);
    const claves = Object.keys(columnas);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabla generica (backup de las 28 tablas)
    const filas = await db.select().from(tabla as any);

    const ws = wb.addWorksheet(nombre);
    ws.addRow(claves);
    for (const fila of filas) {
      const registro = fila as Record<string, unknown>;
      ws.addRow(claves.map((clave) => serializarValor(registro[clave], columnas[clave].dataType)));
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export type ResumenTablaRestauracion = { nombre: string; filasArchivo: number; filasActuales: number };
export type ResumenRestauracion = { tablas: ResumenTablaRestauracion[]; problemas: string[] };

// Valida que el archivo tenga las 28 hojas esperadas con exactamente las
// columnas esperadas (mismo set, no importa el orden) — si no matchea,
// probablemente es un respaldo de otra version del sistema. Se usa tanto
// en la previsualizacion como (de nuevo, desde cero) al confirmar.
function validarEstructura(wb: ExcelJS.Workbook): string[] {
  const problemas: string[] = [];
  for (const { nombre, tabla } of TABLAS_RESPALDO) {
    const ws = wb.getWorksheet(nombre);
    if (!ws) {
      problemas.push(`Falta la hoja "${nombre}".`);
      continue;
    }
    const clavesEsperadas = Object.keys(getTableColumns(tabla));
    const clavesArchivo: string[] = [];
    ws.getRow(1).eachCell((cell) => clavesArchivo.push(cell.text));
    const faltantes = clavesEsperadas.filter((c) => !clavesArchivo.includes(c));
    const sobrantes = clavesArchivo.filter((c) => !clavesEsperadas.includes(c));
    if (faltantes.length || sobrantes.length) {
      problemas.push(
        `Hoja "${nombre}": columnas no coinciden` +
          (faltantes.length ? ` (faltan: ${faltantes.join(", ")})` : "") +
          (sobrantes.length ? ` (sobran: ${sobrantes.join(", ")})` : "") +
          ".",
      );
    }
  }
  return problemas;
}

export async function previsualizarRestauracion(buffer: Uint8Array): Promise<ResumenRestauracion> {
  await requireRol("administrador");

  const wb = new ExcelJS.Workbook();
  // exceljs tipa esto como Buffer "clasico" (sin el generico que trae
  // @types/node nuevo) — mismo cast ya usado en lib/services/importacion.ts.
  await wb.xlsx.load(buffer as never);

  const problemas = validarEstructura(wb);
  const tablas: ResumenTablaRestauracion[] = [];
  if (!problemas.length) {
    for (const { nombre, tabla } of TABLAS_RESPALDO) {
      const ws = wb.getWorksheet(nombre)!;
      const filasArchivo = Math.max(0, ws.rowCount - 1);
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabla generica (backup de las 28 tablas)
        .from(tabla as any);
      tablas.push({ nombre, filasArchivo, filasActuales: Number(count) });
    }
  }

  return { tablas, problemas };
}

function leerFilasDeHoja(ws: ExcelJS.Worksheet, tabla: PgTable): Record<string, unknown>[] {
  const columnas = getTableColumns(tabla);
  const claves: string[] = [];
  ws.getRow(1).eachCell((cell) => claves.push(cell.text));

  const filas: Record<string, unknown>[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (row.cellCount === 0) continue;
    const registro: Record<string, unknown> = {};
    claves.forEach((clave, i) => {
      const texto = row.getCell(i + 1).text ?? "";
      registro[clave] = deserializarValor(texto, columnas[clave].dataType);
    });
    filas.push(registro);
  }
  return filas;
}

// Reemplaza TODOS los datos de las 28 tablas por los del archivo, en una
// sola transaccion: `session_replication_role = replica` evita tener que
// calcular un orden topologico de borrado/insercion entre tablas con
// referencias cruzadas (bypassa las FK solo dentro de esta transaccion).
// Si cualquier paso falla, la transaccion entera hace rollback — la base
// queda exactamente como estaba antes, nunca a medio borrar.
export async function restaurarBackup(
  buffer: Uint8Array,
): Promise<{ tablasRestauradas: number; filasInsertadas: number }> {
  await requireRol("administrador");

  const wb = new ExcelJS.Workbook();
  // exceljs tipa esto como Buffer "clasico" (sin el generico que trae
  // @types/node nuevo) — mismo cast ya usado en lib/services/importacion.ts.
  await wb.xlsx.load(buffer as never);

  // Nunca confia en una previsualizacion de una request anterior —
  // vuelve a validar la estructura del archivo desde cero.
  const problemas = validarEstructura(wb);
  if (problemas.length) {
    throw new Error(`No se puede restaurar: ${problemas.join(" ")}`);
  }

  let filasInsertadas = 0;
  await db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL session_replication_role = replica`);

    for (const { tabla } of TABLAS_RESPALDO) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabla generica (backup de las 28 tablas)
      await tx.delete(tabla as any);
    }
    for (const { nombre, tabla } of TABLAS_RESPALDO) {
      const filas = leerFilasDeHoja(wb.getWorksheet(nombre)!, tabla);
      if (!filas.length) continue;

      // Postgres tiene un limite duro de 65535 parametros por statement.
      // Tablas grandes (ej. producto_atributos con ~26.000 filas x 3
      // columnas) lo superan facil en un solo INSERT — se manda en lotes.
      const numColumnas = Object.keys(getTableColumns(tabla)).length;
      const tamanoLote = Math.max(1, Math.floor(60000 / numColumnas));
      for (let i = 0; i < filas.length; i += tamanoLote) {
        const lote = filas.slice(i, i + tamanoLote);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabla generica (backup de las 28 tablas)
        await tx.insert(tabla as any).values(lote);
      }
      filasInsertadas += filas.length;
    }
  });

  return { tablasRestauradas: TABLAS_RESPALDO.length, filasInsertadas };
}
