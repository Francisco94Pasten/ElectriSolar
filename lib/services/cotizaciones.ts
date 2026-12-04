import { MARCA } from "@/lib/marca";
import "server-only";
import { and, asc, desc, eq, gt, inArray, max, notInArray, sql } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  categoriasMovimiento,
  clientes,
  configuracionGeneral,
  cotizacionExtras,
  cotizacionImagenes,
  cotizacionItems,
  cotizaciones,
  movimientos,
  proveedores,
} from "@/lib/db/schema";
import { cobradoConIva, valorAnotadoDeCobro } from "@/lib/contabilidad/iva";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrarAuditoria } from "@/lib/audit";
import { hoyEnChile } from "@/lib/fechas";
import {
  cambiosDeEtapa,
  COLUMNA_ETAPA,
  errorEnFechas,
  etapasEditables,
  type EtapaCotizacion,
  type FechasEtapas,
} from "@/lib/cotizaciones/etapas";
import {
  borrarEgresosDeCotizacion,
  sincronizarEgresosCompras,
} from "@/lib/cotizaciones/egresos-compras";
import {
  calcularCotizacion,
  type DocumentoCotizacion,
  type ItemCosteo,
  type ReglasCotizacion,
} from "@/lib/cotizaciones/calculo";

export type EstadoCotizacion = "borrador" | "enviada" | "aceptada" | "rechazada" | "terminada" | "entregada";

export type ItemInput = {
  // Sin id = fila nueva.
  id?: string;
  mueble?: string | null;
  material: string;
  detalle?: string | null;
  proveedorId?: string | null;
  unidad?: string | null;
  cantidad: number;
  valorUnitario: number;
  esFlete: boolean;
  esOtro?: boolean;
  comprado: boolean;
  fechaCompra?: string | null;
  tipoPago?: "efectivo" | "transferencia" | "tarjeta" | "cheque" | null;
  precioReal?: number | null;
  precioRealEsNeto?: boolean | null;
  proveedorCompraId?: string | null;
  cuentaPagoId?: string | null;
  compraConFactura?: boolean | null;
  nota?: string | null;
  materialReal?: string | null;
  cantidadReal?: number | null;
  notaReal?: string | null;
};

export type CotizacionInput = {
  fecha: string;
  validezDias: number;
  clienteId?: string | null;
  titulo: string;
  descripcion: string;
  documento: DocumentoCotizacion;
  margenPct: number;
  manoDeObraPct: number;
  manoDeObraManual: number | null;
  anticipoPct: number;
  ivaPct: number;
  incluyeMateriales?: boolean;
  incluyeManoDeObra?: boolean;
  melamina?: string | null;
  espesorMelaminaMm: number;
  plazo?: string | null;
  items: ItemInput[];
};

export function reglasDe(c: {
  documento: DocumentoCotizacion;
  margenPct: string;
  manoDeObraPct: string;
  manoDeObraManual: string | null;
  anticipoPct: string;
  ivaPct: string;
  incluyeMateriales?: boolean;
  incluyeManoDeObra?: boolean;
}): ReglasCotizacion {
  return {
    documento: c.documento,
    margenPct: Number(c.margenPct),
    manoDeObraPct: Number(c.manoDeObraPct),
    manoDeObraManual: c.manoDeObraManual === null ? null : Number(c.manoDeObraManual),
    anticipoPct: Number(c.anticipoPct),
    ivaPct: Number(c.ivaPct),
    incluyeMateriales: c.incluyeMateriales ?? true,
    incluyeManoDeObra: c.incluyeManoDeObra ?? true,
  };
}

export function itemsParaCalculo(
  items: { cantidad: string; valorUnitario: string; esFlete: boolean; esOtro?: boolean; comprado: boolean; precioReal: string | null; compraConFactura: boolean | null }[],
  // Gastos fuera de lo cotizado: suman al gasto real, pero no al costo cotizado ni al precio.
  extras: { precioReal: string; compraConFactura: boolean | null }[] = [],
): ItemCosteo[] {
  return [
    ...items.map((i) => ({
      cantidad: Number(i.cantidad),
      valorUnitario: Number(i.valorUnitario),
      esFlete: i.esFlete,
      esOtro: !!i.esOtro,
      comprado: i.comprado,
      precioReal: i.precioReal === null ? null : Number(i.precioReal),
      compraConFactura: i.compraConFactura,
    })),
    ...extras.map((e) => ({
      cantidad: 0,
      valorUnitario: 0,
      esFlete: false,
      comprado: true,
      precioReal: Number(e.precioReal),
      compraConFactura: e.compraConFactura,
    })),
  ];
}

export async function listarCotizaciones(filtros?: { estado?: EstadoCotizacion | EstadoCotizacion[] }) {
  await requireRol("oficina");

  const filas = await db
    .select({
      c: cotizaciones,
      clienteNombre: clientes.nombre,
      clienteComuna: clientes.comuna,
      clienteCiudad: clientes.ciudad,
    })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .where(
      !filtros?.estado
        ? undefined
        : Array.isArray(filtros.estado)
          ? inArray(cotizaciones.estado, filtros.estado)
          : eq(cotizaciones.estado, filtros.estado),
    )
    .orderBy(desc(cotizaciones.anio), desc(cotizaciones.correlativo));

  if (filas.length === 0) return [];

  const ids = filas.map((f) => f.c.id);
  const items = await db.select().from(cotizacionItems).where(inArray(cotizacionItems.cotizacionId, ids));
  const extras = await db.select().from(cotizacionExtras).where(inArray(cotizacionExtras.cotizacionId, ids));

  return filas.map(({ c, clienteNombre, clienteComuna, clienteCiudad }) => {
    const propios = items.filter((i) => i.cotizacionId === c.id);
    return {
      ...c,
      clienteNombre,
      clienteComuna,
      clienteCiudad,
      resultado: calcularCotizacion(
        itemsParaCalculo(propios, extras.filter((e) => e.cotizacionId === c.id)),
        reglasDe(c),
      ),
    };
  });
}

export async function obtenerCotizacion(id: string) {
  await requireRol("oficina");

  const [fila] = await db
    .select({ c: cotizaciones, cliente: clientes })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .where(eq(cotizaciones.id, id))
    .limit(1);
  if (!fila) return null;

  const items = await db
    .select()
    .from(cotizacionItems)
    .where(eq(cotizacionItems.cotizacionId, id))
    .orderBy(asc(cotizacionItems.orden));
  const extras = await db
    .select()
    .from(cotizacionExtras)
    .where(eq(cotizacionExtras.cotizacionId, id))
    .orderBy(asc(cotizacionExtras.createdAt));

  return { ...fila.c, cliente: fila.cliente, items, extras };
}

// Las reglas con que arranca una cotizacion nueva: las de Configuracion.
export async function reglasPorDefecto() {
  await requireRol("oficina");
  const [cfg] = await db.select().from(configuracionGeneral).limit(1);
  return {
    validezDias: cfg?.validezDias ?? 15,
    margenPct: Number(cfg?.margenMaterialesPct ?? 10),
    manoDeObraPct: Number(cfg?.manoDeObraPct ?? 100),
    anticipoPct: Number(cfg?.anticipoPct ?? 50),
    ivaPct: Number(cfg?.ivaPct ?? 19),
  };
}

function valoresItem(cotizacionId: string, i: ItemInput, orden: number) {
  return {
    cotizacionId,
    orden,
    mueble: i.mueble || null,
    material: i.material.trim(),
    detalle: i.detalle || null,
    proveedorId: i.proveedorId || null,
    unidad: i.unidad || null,
    cantidad: String(i.cantidad),
    valorUnitario: String(i.valorUnitario),
    esFlete: i.esFlete,
    esOtro: !!i.esOtro && !i.esFlete,
    comprado: i.comprado,
    fechaCompra: i.comprado ? i.fechaCompra || null : null,
    tipoPago: i.comprado ? i.tipoPago || null : null,
    precioReal: i.comprado && i.precioReal != null ? String(i.precioReal) : null,
    precioRealEsNeto: i.comprado ? !!i.precioRealEsNeto : false,
    proveedorCompraId: i.comprado ? i.proveedorCompraId || null : null,
    cuentaPagoId: i.comprado ? i.cuentaPagoId || null : null,
    compraConFactura: i.comprado ? (i.compraConFactura ?? null) : null,
    nota: i.nota || null,
    materialReal: i.materialReal?.trim() || null,
    cantidadReal: i.cantidadReal == null ? null : String(i.cantidadReal),
    notaReal: i.notaReal?.trim() || null,
  };
}

function valoresCabecera(input: CotizacionInput) {
  return {
    fecha: input.fecha,
    validezDias: input.validezDias,
    clienteId: input.clienteId || null,
    titulo: input.titulo.trim(),
    descripcion: input.descripcion.trim(),
    documento: input.documento,
    margenPct: String(input.margenPct),
    manoDeObraPct: String(input.manoDeObraPct),
    manoDeObraManual: input.manoDeObraManual === null ? null : String(input.manoDeObraManual),
    anticipoPct: String(input.anticipoPct),
    ivaPct: String(input.ivaPct),
    incluyeMateriales: input.incluyeMateriales ?? true,
    incluyeManoDeObra: input.incluyeManoDeObra ?? true,
    melamina: input.melamina || null,
    espesorMelaminaMm: input.espesorMelaminaMm,
    plazo: input.plazo || null,
  };
}

export async function crearCotizacion(input: CotizacionInput) {
  const session = await requireRol("oficina");
  const anio = Number(input.fecha.slice(0, 4)) || Number(hoyEnChile().slice(0, 4));

  const creada = await db.transaction(async (tx) => {
    // Numero siguiente del ano. La primera de todas arranca en el numero
    // de Configuracion (las anteriores viven en los Excel). Si dos personas
    // crean a la vez, el indice unico rechaza a la segunda.
    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(cotizaciones);
    const [{ ultimo }] = await tx
      .select({ ultimo: max(cotizaciones.correlativo) })
      .from(cotizaciones)
      .where(eq(cotizaciones.anio, anio));
    const [cfg] = await tx.select().from(configuracionGeneral).limit(1);

    const correlativo =
      ultimo !== null ? ultimo + 1 : total === 0 ? (cfg?.cotizacionCorrelativoInicial ?? 1) : 1;
    const numero = `${MARCA.prefijoCotizacion}-${anio}-${String(correlativo).padStart(3, "0")}`;

    const [fila] = await tx
      .insert(cotizaciones)
      .values({
        ...valoresCabecera(input),
        numero,
        anio,
        correlativo,
        createdBy: session.userId,
      })
      .returning();

    if (input.items.length > 0) {
      await tx
        .insert(cotizacionItems)
        .values(input.items.map((i, orden) => valoresItem(fila.id, i, orden)));
    }
    return fila;
  });

  await registrarAuditoria({
    profileId: session.userId,
    accion: "crear_cotizacion",
    entidad: "cotizaciones",
    entidadId: creada.id,
    detalle: { numero: creada.numero },
  });

  return creada;
}

// Guarda la cotizacion completa. Dos resguardos:
//  - "version" es el updated_at que tenia la pantalla al abrirse: si en el
//    medio alguien guardo, se niega en vez de pisarlo.
//  - Una cotizacion ya enviada (o aceptada/rechazada) solo se cambia si
//    quien edita lo confirma, porque el cliente puede tener la anterior.
export async function actualizarCotizacion(
  id: string,
  input: CotizacionInput,
  opciones: { version: string; confirmaCambioEnviada: boolean },
) {
  const session = await requireRol("oficina");

  await db.transaction(async (tx) => {
    const [actual] = await tx.select().from(cotizaciones).where(eq(cotizaciones.id, id)).limit(1);
    if (!actual) throw new Error("La cotización ya no existe.");
    if (actual.updatedAt.toISOString() !== opciones.version) {
      throw new Error(
        "Esta cotización cambió mientras la tenías abierta. Recarga la página para ver la última versión.",
      );
    }
    if (actual.estado !== "borrador" && !opciones.confirmaCambioEnviada) {
      // Anotar lo comprado (comprado / precio real / factura o boleta) es
      // trabajo normal de un proyecto aceptado y no cambia lo que ve el
      // cliente: eso no pide confirmacion.
      const itemsActuales = await tx
        .select()
        .from(cotizacionItems)
        .where(eq(cotizacionItems.cotizacionId, id))
        .orderBy(asc(cotizacionItems.orden));
      if (firmaVisible(actual, itemsActuales) !== firmaVisibleInput(input)) {
        throw new Error(
          "Esta cotización ya se envió al cliente. Marca la casilla de confirmación para cambiarla.",
        );
      }
    }

    await tx
      .update(cotizaciones)
      .set({ ...valoresCabecera(input), updatedAt: new Date() })
      .where(eq(cotizaciones.id, id));

    // Filas con id se actualizan, las nuevas se insertan y las que ya no
    // vienen se borran. Mantener el id evita perder el vinculo con las
    // compras ya registradas.
    const idsExistentes = (
      await tx
        .select({ id: cotizacionItems.id })
        .from(cotizacionItems)
        .where(eq(cotizacionItems.cotizacionId, id))
    ).map((r) => r.id);
    const conservar = input.items.map((i) => i.id).filter((x): x is string => !!x && idsExistentes.includes(x));

    await tx
      .delete(cotizacionItems)
      .where(
        conservar.length
          ? and(eq(cotizacionItems.cotizacionId, id), notInArray(cotizacionItems.id, conservar))
          : eq(cotizacionItems.cotizacionId, id),
      );

    for (const [orden, i] of input.items.entries()) {
      if (i.id && conservar.includes(i.id)) {
        await tx.update(cotizacionItems).set(valoresItem(id, i, orden)).where(eq(cotizacionItems.id, i.id));
      } else {
        await tx.insert(cotizacionItems).values(valoresItem(id, i, orden));
      }
    }

    await sincronizarEgresosCompras(tx, id, session.userId);
  });

  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_cotizacion",
    entidad: "cotizaciones",
    entidadId: id,
  });
}

async function tieneCobros(id: string) {
  const [fila] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(movimientos)
    .where(and(eq(movimientos.cotizacionId, id), eq(movimientos.origen, "cotizacion")));
  return (fila?.n ?? 0) > 0;
}

export function fechasDe(c: typeof cotizaciones.$inferSelect): FechasEtapas {
  return { enviada: c.enviadaEn, aceptada: c.aceptadaEn, terminada: c.terminadaEn, entregada: c.entregadaEn };
}

export async function cambiarEstadoCotizacion(id: string, estado: EstadoCotizacion) {
  const session = await requireRol("oficina");
  if ((estado === "borrador" || estado === "rechazada") && (await tieneCobros(id))) {
    throw new Error("Esta cotización ya tiene cobros registrados: quítalos primero para cambiar su estado.");
  }
  const [actual] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, id)).limit(1);
  if (!actual) throw new Error("La cotización ya no existe.");
  const ahora = new Date();
  await db
    .update(cotizaciones)
    .set({ estado, updatedAt: ahora, ...cambiosDeEtapa(estado, fechasDe(actual), ahora) })
    .where(eq(cotizaciones.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "estado_cotizacion",
    entidad: "cotizaciones",
    entidadId: id,
    detalle: { estado },
  });
  // Al enviarla (desde borrador o rechazada) queda guardada una copia de lo que se mandó.
  // Import dinámico para no armar un ciclo entre los dos módulos.
  if (estado === "enviada" && (actual.estado === "borrador" || actual.estado === "rechazada")) {
    const { guardarVersion } = await import("./cotizacion-versiones");
    await guardarVersion(id, "envio");
  }
}

// Corregir a mano las fechas del historial (p. ej. un trabajo anterior a la app).
// Una fecha vacía borra esa etapa; solo se tocan las etapas que ya corresponden al estado.
export async function editarFechasEtapas(
  id: string,
  fechas: Partial<Record<EtapaCotizacion, string>>,
) {
  const session = await requireRol("oficina");
  const [c] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, id)).limit(1);
  if (!c) throw new Error("La cotización ya no existe.");
  const error = errorEnFechas(fechas, hoyEnChile());
  if (error) throw new Error(error);

  const cambios: Partial<Record<(typeof COLUMNA_ETAPA)[EtapaCotizacion], Date | null>> = {};
  for (const etapa of etapasEditables(c.estado)) {
    const f = fechas[etapa];
    // Mediodía UTC cae el mismo día en Chile (UTC-3 / UTC-4).
    cambios[COLUMNA_ETAPA[etapa]] = f ? new Date(`${f}T15:00:00Z`) : null;
  }
  await db.update(cotizaciones).set(cambios).where(eq(cotizaciones.id, id));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_fechas_cotizacion",
    entidad: "cotizaciones",
    entidadId: id,
    detalle: fechas,
  });
}

export async function eliminarCotizacion(id: string) {
  const session = await requireRol("oficina");
  const [c] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, id)).limit(1);
  if (!c) return;
  if (c.estado !== "borrador") {
    throw new Error("Solo se puede eliminar una cotización en borrador.");
  }
  if (await tieneCobros(id)) {
    throw new Error("Esta cotización tiene cobros registrados: quítalos primero.");
  }
  await db.transaction(async (tx) => {
    await borrarEgresosDeCotizacion(tx, id);
    await tx.delete(cotizaciones).where(eq(cotizaciones.id, id));
  });
  await registrarAuditoria({
    profileId: session.userId,
    accion: "eliminar_cotizacion",
    entidad: "cotizaciones",
    entidadId: id,
    detalle: { numero: c.numero },
  });
}

// Lo que el cliente puede ver o que mueve el precio, en un texto para
// comparar antes y despues de guardar.
function firmaVisible(
  c: typeof cotizaciones.$inferSelect,
  items: (typeof cotizacionItems.$inferSelect)[],
) {
  return JSON.stringify([
    c.fecha, c.validezDias, c.clienteId, c.descripcion.trim(), c.documento,
    Number(c.margenPct), Number(c.manoDeObraPct),
    c.manoDeObraManual === null ? null : Number(c.manoDeObraManual),
    Number(c.anticipoPct), Number(c.ivaPct), c.incluyeMateriales, c.incluyeManoDeObra, c.melamina ?? null, c.espesorMelaminaMm, c.plazo ?? null,
    items.map((i) => [i.id, i.mueble ?? null, i.material, i.detalle ?? null, Number(i.cantidad), Number(i.valorUnitario), i.esFlete, i.esOtro]),
  ]);
}

function firmaVisibleInput(input: CotizacionInput) {
  return JSON.stringify([
    input.fecha, input.validezDias, input.clienteId || null, input.descripcion.trim(), input.documento,
    input.margenPct, input.manoDeObraPct, input.manoDeObraManual,
    input.anticipoPct, input.ivaPct, input.incluyeMateriales ?? true, input.incluyeManoDeObra ?? true, input.melamina || null, input.espesorMelaminaMm, input.plazo || null,
    input.items.map((i) => [i.id ?? null, i.mueble || null, i.material.trim(), i.detalle || null, i.cantidad, i.valorUnitario, i.esFlete, !!i.esOtro && !i.esFlete]),
  ]);
}

// ---- Imagenes del diseño (pagina 2 del PDF) ------------------------------

const BUCKET_IMAGENES = "cotizacion-imagenes";
const LIMITE_IMAGEN_BYTES = 8 * 1024 * 1024;
// El PDF solo sabe incrustar JPG y PNG.
const TIPOS_IMAGEN: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png" };

export type TipoImagenCotizacion = "isometrica" | "ambientacion";

const tipoGuardado = (t: TipoImagenCotizacion) => (t === "isometrica" ? "vista" : "ambientacion");

export async function listarImagenesCotizacion(cotizacionId: string) {
  await requireRol("oficina");
  return db
    .select()
    .from(cotizacionImagenes)
    .where(eq(cotizacionImagenes.cotizacionId, cotizacionId))
    .orderBy(asc(cotizacionImagenes.orden), asc(cotizacionImagenes.createdAt));
}

// Agrega una imagen al diseño propuesto (se pueden agregar varias, cada una con su pie de foto).
export async function guardarImagenCotizacion(
  id: string,
  tipo: TipoImagenCotizacion,
  archivo: File,
  pie = "",
) {
  const session = await requireRol("oficina");

  const extension = TIPOS_IMAGEN[archivo.type];
  if (!extension) throw new Error("La imagen tiene que ser JPG o PNG.");
  if (archivo.size > LIMITE_IMAGEN_BYTES) throw new Error("La imagen pesa más de 8 MB.");

  const [c] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, id)).limit(1);
  if (!c) throw new Error("La cotización ya no existe.");

  const supabase = createAdminClient();
  const ruta = `${id}/${tipoGuardado(tipo)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${extension}`;
  const { error } = await supabase.storage
    .from(BUCKET_IMAGENES)
    .upload(ruta, Buffer.from(await archivo.arrayBuffer()), { contentType: archivo.type });
  if (error) throw new Error("No se pudo subir la imagen. Intenta de nuevo.");

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(cotizacionImagenes)
    .where(eq(cotizacionImagenes.cotizacionId, id));
  await db.insert(cotizacionImagenes).values({ cotizacionId: id, tipo: tipoGuardado(tipo), ruta, pie: pie.trim(), orden: n });

  await registrarAuditoria({
    profileId: session.userId,
    accion: "imagen_cotizacion",
    entidad: "cotizaciones",
    entidadId: id,
    detalle: { tipo },
  });
}

export async function editarPieImagen(imagenId: string, pie: string) {
  const session = await requireRol("oficina");
  const [im] = await db
    .update(cotizacionImagenes)
    .set({ pie: pie.trim().slice(0, 300) })
    .where(eq(cotizacionImagenes.id, imagenId))
    .returning();
  if (!im) throw new Error("Esa imagen ya no existe.");
  await registrarAuditoria({ profileId: session.userId, accion: "pie_imagen_cotizacion", entidad: "cotizaciones", entidadId: im.cotizacionId });
}

export async function quitarImagenCotizacion(imagenId: string) {
  const session = await requireRol("oficina");
  const [im] = await db.delete(cotizacionImagenes).where(eq(cotizacionImagenes.id, imagenId)).returning();
  if (!im) return;
  await createAdminClient().storage.from(BUCKET_IMAGENES).remove([im.ruta]);
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_imagen_cotizacion",
    entidad: "cotizaciones",
    entidadId: im.cotizacionId,
    detalle: { tipo: im.tipo },
  });
}

// Mueve una imagen un lugar hacia arriba o hacia abajo dentro de su cotización.
export async function moverImagenCotizacion(imagenId: string, direccion: "arriba" | "abajo") {
  await requireRol("oficina");
  const [im] = await db.select().from(cotizacionImagenes).where(eq(cotizacionImagenes.id, imagenId)).limit(1);
  if (!im) return;
  const todas = await listarImagenesCotizacion(im.cotizacionId);
  const mismas = todas.filter((x) => x.tipo === im.tipo);
  const k = mismas.findIndex((x) => x.id === im.id);
  const otra = mismas[direccion === "arriba" ? k - 1 : k + 1];
  if (!otra) return;
  // Se renumera todo para que el orden siempre sea limpio.
  const orden = todas.map((x) => x.id);
  const a = orden.indexOf(im.id);
  const b = orden.indexOf(otra.id);
  [orden[a], orden[b]] = [orden[b], orden[a]];
  for (const [n, id] of orden.entries()) await db.update(cotizacionImagenes).set({ orden: n }).where(eq(cotizacionImagenes.id, id));
}

export async function obtenerImagenCotizacion(cotizacionId: string, imagenId: string) {
  await requireRol("oficina");
  const [im] = await db
    .select()
    .from(cotizacionImagenes)
    .where(and(eq(cotizacionImagenes.id, imagenId), eq(cotizacionImagenes.cotizacionId, cotizacionId)))
    .limit(1);
  return im ?? null;
}

export async function descargarImagenCotizacion(ruta: string | null) {
  await requireRol("oficina");
  if (!ruta) return null;
  const { data, error } = await createAdminClient().storage.from(BUCKET_IMAGENES).download(ruta);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

// ---- Compras por trabajo --------------------------------------------------

// Lo que falta comprar de los trabajos ya aceptados, agrupado por proveedor
// (es la lista con la que se sale a comprar).
export async function comprasPendientes() {
  await requireRol("oficina");

  const filas = await db
    .select({
      item: cotizacionItems,
      numero: cotizaciones.numero,
      cotizacionId: cotizaciones.id,
      clienteNombre: clientes.nombre,
      proveedorNombre: proveedores.nombre,
    })
    .from(cotizacionItems)
    .innerJoin(cotizaciones, eq(cotizaciones.id, cotizacionItems.cotizacionId))
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .leftJoin(proveedores, eq(proveedores.id, cotizacionItems.proveedorId))
    .where(
      and(
        eq(cotizaciones.estado, "aceptada"),
        eq(cotizacionItems.comprado, false),
        gt(cotizacionItems.cantidad, "0"),
        eq(cotizacionItems.esOtro, false),
      ),
    )
    .orderBy(asc(proveedores.nombre), asc(cotizaciones.numero), asc(cotizacionItems.orden));

  const grupos = new Map<string, { proveedor: string; total: number; filas: typeof filas }>();
  for (const f of filas) {
    const clave = f.proveedorNombre ?? "Sin proveedor";
    const g = grupos.get(clave) ?? { proveedor: clave, total: 0, filas: [] };
    g.total += Number(f.item.cantidad) * Number(f.item.valorUnitario);
    g.filas.push(f);
    grupos.set(clave, g);
  }
  return [...grupos.values()];
}

// Trabajos a los que se puede asociar un gasto (los rechazados no).
export async function listarTrabajosParaGastos() {
  await requireRol("oficina");
  const filas = await db
    .select({ id: cotizaciones.id, numero: cotizaciones.numero, cliente: clientes.nombre })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .where(inArray(cotizaciones.estado, ["borrador", "enviada", "aceptada", "terminada", "entregada"]))
    .orderBy(desc(cotizaciones.anio), desc(cotizaciones.correlativo));
  return filas;
}

// ---- Cobros (lo que paga el cliente) --------------------------------------

export type TipoCobro = "anticipo" | "saldo" | "total" | "otro";

// Los cobros de una cotizacion son los ingresos que nacen de ella. Con
// factura se anota el neto; con boleta o sin documento, lo cobrado. Aqui se
// devuelve siempre lo que pago el cliente (con IVA) para poder compararlo
// con el total de la cotizacion.
export async function listarCobros(cotizacionId: string) {
  await requireRol("oficina");
  const [cot] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, cotizacionId)).limit(1);
  if (!cot) return { cobros: [], cobradoTotal: 0 };

  const filas = await db
    .select()
    .from(movimientos)
    .where(and(eq(movimientos.cotizacionId, cotizacionId), eq(movimientos.origen, "cotizacion")))
    .orderBy(asc(movimientos.fecha), asc(movimientos.createdAt));

  const cobros = filas.map((m) => ({
    id: m.id,
    fecha: m.fecha,
    concepto: m.concepto,
    tipoPago: m.tipoPago,
    documento: m.documento,
    tipoDocumento: m.tipoDocumento,
    cobradoConIva: cobradoConIva(m.tipoDocumento, Number(m.valor), Number(cot.ivaPct)),
  }));
  return { cobros, cobradoTotal: cobros.reduce((a, c) => a + c.cobradoConIva, 0) };
}

export async function listarCategoriasDeCobro() {
  await requireRol("oficina");
  const filas = await db
    .select()
    .from(categoriasMovimiento)
    .where(and(eq(categoriasMovimiento.tipo, "ingreso"), eq(categoriasMovimiento.activo, true)))
    .orderBy(asc(categoriasMovimiento.orden));
  // "Retiro del negocio" es plata personal, no un cobro de trabajo.
  return filas.filter((c) => !/retiro/i.test(c.nombre));
}

export async function registrarCobro(
  cotizacionId: string,
  input: {
    tipo: TipoCobro;
    montoConIva: number;
    fecha: string;
    tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
    documentoRef?: string | null;
    categoriaMovimientoId: string;
    // Cuenta propia donde cayo el pago (ej. la Cta. Cte. Falabella): suma a su saldo.
    cuentaPersonalId?: string | null;
  },
) {
  const session = await requireRol("oficina");
  if (!(input.montoConIva > 0)) throw new Error("El monto cobrado debe ser mayor que cero.");

  const [fila] = await db
    .select({ c: cotizaciones, clienteNombre: clientes.nombre })
    .from(cotizaciones)
    .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
    .where(eq(cotizaciones.id, cotizacionId))
    .limit(1);
  if (!fila) throw new Error("La cotización ya no existe.");
  const { c, clienteNombre } = fila;
  if (c.estado === "borrador" || c.estado === "rechazada") {
    throw new Error("Solo se pueden registrar cobros en una cotización enviada o aceptada.");
  }

  const etiqueta = { anticipo: "Anticipo", saldo: "Saldo", total: "Pago total", otro: "Pago" }[input.tipo];
  const tipoDocumento =
    c.documento === "factura" ? "factura" : c.documento === "boleta" ? "boleta" : "sin_documento";

  await db.transaction(async (tx) => {
    await tx.insert(movimientos).values({
      tipo: "ingreso",
      ambito: "negocio",
      fecha: input.fecha,
      concepto: `${etiqueta} ${c.numero}`,
      clienteProveedor: clienteNombre ?? null,
      clienteId: c.clienteId,
      categoriaMovimientoId: input.categoriaMovimientoId,
      documento: input.documentoRef?.trim() || null,
      tipoDocumento,
      valor: String(valorAnotadoDeCobro(c.documento, input.montoConIva, Number(c.ivaPct))),
      tipoPago: input.tipoPago,
      cuentaPersonalId: input.cuentaPersonalId || null,
      origen: "cotizacion",
      origenId: c.id,
      cotizacionId: c.id,
      createdBy: session.userId,
    });
    // Cobrar es la señal de que el cliente acepto: pasa a aceptada y
    // entra a "Compras por trabajo".
    if (c.estado === "enviada") {
      const ahora = new Date();
      await tx
        .update(cotizaciones)
        .set({ estado: "aceptada", updatedAt: ahora, ...cambiosDeEtapa("aceptada", fechasDe(c), ahora) })
        .where(eq(cotizaciones.id, c.id));
    }
  });

  await registrarAuditoria({
    profileId: session.userId,
    accion: "cobro_cotizacion",
    entidad: "cotizaciones",
    entidadId: cotizacionId,
    detalle: { tipo: input.tipo, montoConIva: input.montoConIva },
  });
}

export async function quitarCobro(cotizacionId: string, movimientoId: string) {
  const session = await requireRol("oficina");
  await db
    .delete(movimientos)
    .where(
      and(
        eq(movimientos.id, movimientoId),
        eq(movimientos.cotizacionId, cotizacionId),
        eq(movimientos.origen, "cotizacion"),
      ),
    );
  await registrarAuditoria({
    profileId: session.userId,
    accion: "quitar_cobro_cotizacion",
    entidad: "cotizaciones",
    entidadId: cotizacionId,
    detalle: { movimientoId },
  });
}
