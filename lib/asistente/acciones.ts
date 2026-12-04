import "server-only";
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  asistenteAdjuntos,
  asistenteRecordatorios,
  asistenteTareas,
  bandejaBancaria,
  categoriasMovimiento,
  clientes,
  cotizacionItems,
  cotizaciones,
  cuentasPersonales,
  listaCompras,
  compras,
  cotizacionExtras,
  inventarioItems,
  movimientos,
  proveedores,
} from "@/lib/db/schema";
import { chileAUtc, fechaEnChile, hoyEnChile } from "@/lib/fechas";
import { requireRol } from "@/lib/auth/dal";
import {
  actualizarCotizacion,
  cambiarEstadoCotizacion,
  crearCotizacion,
  editarFechasEtapas,
  fechasDe,
  guardarImagenCotizacion,
  obtenerCotizacion,
  registrarCobro,
  reglasPorDefecto,
  type CotizacionInput,
  type ItemInput,
} from "@/lib/services/cotizaciones";
import { actualizarCliente, crearCliente, obtenerCliente } from "@/lib/services/clientes";
import { resolverAviso, type Resolucion } from "@/lib/services/bandeja";
import { registrarPagoF29 } from "@/lib/services/f29";
import { adjuntoComoFile } from "./adjuntos";
import { cambiarEstadoItem, crearItem } from "@/lib/services/lista-compras";
import { crearMovimiento } from "@/lib/services/movimientos";
import {
  anularCompra,
  descartarInventario,
  editarCompra,
  formatoCantidad,
  registrarCompra,
  usarInventario,
} from "@/lib/services/compras";
import { sincronizarEgresosCompras } from "@/lib/cotizaciones/egresos-compras";
import { crearMovimientoPersonal, crearTransferenciaPersonal } from "@/lib/services/personal";
import { ETAPAS } from "@/lib/cotizaciones/etapas";

// Las acciones que el asistente puede proponer. Cada una se valida aquí, se
// describe con datos reales de la base (no con lo que diga la IA) y recién se
// ejecuta cuando la persona confirma.

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha tiene que ser AAAA-MM-DD.");
const uuid = z.string().uuid("Falta un identificador válido (búscalo con las herramientas).");
const texto = z.string().trim();
const pesosN = z.number().min(0, "Un valor no puede ser negativo.");
const tipoPago = z.enum(["efectivo", "transferencia", "tarjeta", "cheque"]);

const ItemNuevo = z.object({
  material: texto.min(1, "Falta el nombre del material."),
  mueble: texto.optional(),
  detalle: texto.optional(),
  proveedorId: uuid.optional(),
  unidad: texto.optional(),
  cantidad: pesosN,
  valorUnitario: pesosN,
  esFlete: z.boolean().optional(),
  // true = otro ítem cobrado tal cual (instalación, diseño...), sin margen.
  esOtro: z.boolean().optional(),
});

const ItemCambio = z.object({
  itemId: uuid,
  material: texto.min(1).optional(),
  mueble: texto.optional(),
  detalle: texto.optional(),
  proveedorId: uuid.nullable().optional(),
  unidad: texto.optional(),
  cantidad: pesosN.optional(),
  valorUnitario: pesosN.optional(),
  // Compra real
  comprado: z.boolean().optional(),
  precioPagado: pesosN.optional(),
  precioEsNeto: z.boolean().optional(),
  proveedorCompraId: uuid.nullable().optional(),
  fechaCompra: fecha.optional(),
  tipoPago: tipoPago.optional(),
  compraConFactura: z.boolean().nullable().optional(),
  nota: texto.optional(),
});

const ESQUEMAS = {
  estado_cotizacion: z.object({
    cotizacionId: uuid,
    estado: z.enum(["borrador", "enviada", "aceptada", "rechazada", "terminada", "entregada"]),
  }),
  editar_cotizacion: z.object({
    cotizacionId: uuid,
    cabecera: z
      .object({
        titulo: texto.min(1).max(120).optional(),
        descripcion: texto.min(1).optional(),
        clienteId: uuid.nullable().optional(),
        documento: z.enum(["factura", "boleta", "no_aplica"]).optional(),
        melamina: texto.optional(),
        espesorMelaminaMm: z.number().int().min(1).max(60).optional(),
        plazo: texto.optional(),
        validezDias: z.number().int().min(1).optional(),
        fecha: fecha.optional(),
        margenPct: z.number().min(0).max(500).optional(),
        manoDeObraPct: z.number().min(0).max(1000).optional(),
        manoDeObraManual: z.number().min(0).nullable().optional(),
        anticipoPct: z.number().min(0).max(100).optional(),
        ivaPct: z.number().min(0).max(100).optional(),
        incluyeMateriales: z.boolean().optional(),
        incluyeManoDeObra: z.boolean().optional(),
      })
      .optional(),
    itemsAgregar: z.array(ItemNuevo).max(50).optional(),
    itemsModificar: z.array(ItemCambio).max(50).optional(),
    itemsQuitar: z.array(uuid).max(50).optional(),
  }),
  fechas_etapas: z.object({
    cotizacionId: uuid,
    enviada: fecha.optional(),
    aceptada: fecha.optional(),
    terminada: fecha.optional(),
    entregada: fecha.optional(),
  }),
  registrar_cobro: z.object({
    cotizacionId: uuid,
    tipo: z.enum(["anticipo", "saldo", "total", "otro"]),
    montoConIva: z.number().positive("El monto debe ser mayor que cero."),
    fecha,
    tipoPago,
    categoriaId: uuid,
    cuentaId: uuid.optional(),
    documentoRef: texto.optional(),
  }),
  borrador_cotizacion: z.object({
    clienteId: uuid.optional(),
    titulo: texto.min(1, "Falta el título.").max(120),
    descripcion: texto.min(1, "Falta la descripción del trabajo."),
  }),
  cliente_guardar: z.object({
    clienteId: uuid.optional(),
    nombre: texto.optional(),
    razonSocial: texto.optional(),
    giro: texto.optional(),
    contacto: texto.optional(),
    rut: texto.optional(),
    telefono: texto.optional(),
    direccion: texto.optional(),
    comuna: texto.optional(),
    ciudad: texto.optional(),
    email: texto.optional(),
  }),
  lista_compras: z.object({
    nombre: texto.min(1, "Falta qué hay que comprar."),
    ambito: z.enum(["negocio", "personal"]),
    categoria: texto.optional(),
    necesidad: texto.optional(),
  }),
  lista_compras_estado: z.object({
    itemId: uuid,
    estado: z.enum(["necesidad", "investigando", "decidido", "descartado"]),
  }),
  gasto_o_ingreso_personal: z.object({
    tipo: z.enum(["ingreso", "egreso"]),
    fecha,
    concepto: texto.min(1, "Falta el concepto."),
    valor: z.number().positive("El valor debe ser mayor que cero."),
    categoriaId: uuid,
    tipoPago,
    cuentaId: uuid.optional(),
  }),
  gasto_o_ingreso_negocio: z.object({
    tipo: z.enum(["ingreso", "egreso"]),
    fecha,
    concepto: texto.min(1, "Falta el concepto."),
    // Lo que se pagó o cobró, con IVA. Con factura la app anota el neto.
    montoPagado: z.number().positive("El monto debe ser mayor que cero."),
    documento: z.enum(["factura", "boleta", "sin_documento"]),
    categoriaId: uuid,
    tipoPago,
    proveedorOCliente: texto.optional(),
    cotizacionId: uuid.optional(),
    esTaller: z.boolean().optional(),
    cuentaId: uuid.optional(),
  }),
  // Plata que pasa de una cuenta propia a otra (no es gasto ni ingreso).
  transferencia_entre_cuentas: z.object({
    fecha,
    concepto: texto.optional(),
    monto: z.number().positive("El monto debe ser mayor que cero."),
    origenId: uuid,
    destinoId: uuid,
  }),
  adjunto_a_cotizacion: z.object({
    adjuntoId: uuid,
    cotizacionId: uuid,
    destino: z.enum(["imagen_isometrica", "imagen_ambientacion"]),
    // Pie de foto, solo para imágenes del diseño.
    pie: texto.max(300).optional(),
  }),
  resolver_aviso: z.discriminatedUnion("accion", [
    z.object({ avisoId: uuid, accion: z.literal("descartar") }),
    z.object({
      avisoId: uuid,
      accion: z.literal("personal"),
      fecha,
      concepto: texto.min(1),
      categoriaId: uuid,
      cuentaId: uuid,
      cuotas: z.number().int().min(1).optional(),
      valorCuota: z.number().positive().optional(),
    }),
    z.object({
      avisoId: uuid,
      accion: z.literal("negocio"),
      fecha,
      concepto: texto.min(1),
      categoriaId: uuid,
      cuentaId: uuid,
      documento: z.enum(["factura", "boleta", "sin_documento"]),
      cotizacionId: uuid.optional(),
      esTaller: z.boolean().optional(),
    }),
    z.object({ avisoId: uuid, accion: z.literal("ya_anotado"), movimientoId: uuid, cuentaId: uuid }),
    z.object({
      avisoId: uuid,
      accion: z.literal("entre_cuentas"),
      fecha,
      concepto: texto.optional(),
      origenId: uuid,
      destinoId: uuid,
      categoriaId: uuid.optional(),
    }),
    z.object({
      avisoId: uuid,
      accion: z.literal("cobro"),
      fecha,
      cotizacionId: uuid,
      tipo: z.enum(["anticipo", "saldo", "total", "otro"]),
      categoriaId: uuid,
      cuentaId: uuid,
    }),
  ]),
  compra_registrar: z.object({
    fecha,
    proveedorId: uuid.optional(),
    proveedorNombre: texto.optional(),
    documento: z.enum(["factura", "boleta", "sin_documento"]),
    numeroDocumento: texto.optional(),
    tipoPago,
    cuentaId: uuid.optional(),
    nota: texto.optional(),
    lineas: z
      .array(
        z.object({
          descripcion: texto.min(1, "Falta la descripción de una línea."),
          unidad: texto.optional(),
          cantidad: z.number().positive("La cantidad debe ser mayor que cero."),
          totalConIva: z.number().positive("El total de la línea debe ser mayor que cero."),
          destinos: z
            .array(
              z.object({
                tipo: z.enum(["cotizacion", "inventario", "taller"]),
                cotizacionId: uuid.optional(),
                cantidad: z.number().positive().optional(),
              }),
            )
            .min(1, "Cada línea necesita al menos un destino."),
        }),
      )
      .min(1, "La compra no tiene líneas.")
      .max(60),
  }),
  compra_editar: z.object({ compraId: uuid, fecha: fecha.optional(), cuentaId: uuid.nullable().optional() }),
  compra_anular: z.object({ compraId: uuid }),
  inventario_usar: z.object({ itemId: uuid, cotizacionId: uuid, cantidad: z.number().positive("La cantidad debe ser mayor que cero.") }),
  inventario_descartar: z.object({ itemId: uuid }),
  movimiento_editar: z.object({
    movimientoId: uuid,
    fecha: fecha.optional(),
    concepto: texto.min(1).optional(),
    valorPagado: z.number().positive().optional(),
    categoriaId: uuid.optional(),
    cuentaId: uuid.nullable().optional(),
    cotizacionId: uuid.optional(),
    esTaller: z.boolean().optional(),
    documento: z.enum(["factura", "boleta", "sin_documento"]).optional(),
    tipoPago: tipoPago.optional(),
  }),
  movimiento_eliminar: z.object({ movimientoId: uuid }),
  // Varias acciones con UNA sola confirmación (se valida cada una por su lado).
  varias: z.object({
    acciones: z
      .array(z.object({ tipo: z.string(), datos: z.unknown() }))
      .min(2, "Para una sola acción usa su propio tipo.")
      .max(15, "Son demasiadas acciones juntas: divídelas."),
  }),
  pagar_f29: z.object({
    anio: z.number().int().min(2020).max(2100),
    mes: z.number().int().min(1).max(12),
    fechaPago: fecha,
    monto: z.number().min(0),
    nota: texto.optional(),
  }),
  recordatorio_nuevo: z.object({
    texto: texto.min(1, "Falta de qué te tengo que acordar."),
    fecha,
    hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora tiene que ser HH:MM (24 horas)."),
  }),
  recordatorio_cancelar: z.object({ recordatorioId: uuid }),
  tarea_nueva: z.object({
    texto: texto.min(1, "Falta qué hay que hacer."),
    fechaLimite: fecha.optional(),
  }),
  tarea_estado: z.object({
    tareaId: uuid,
    estado: z.enum(["pendiente", "en_proceso", "hecha", "cancelada"]),
  }),
} as const;

export type TipoAccion = keyof typeof ESQUEMAS;
export const TIPOS_ACCION = Object.keys(ESQUEMAS) as TipoAccion[];

export function validarAccion(tipo: string, datos: unknown): { tipo: TipoAccion; datos: Record<string, unknown> } | { error: string } {
  if (!(tipo in ESQUEMAS)) return { error: `Esa acción no existe. Las posibles son: ${TIPOS_ACCION.join(", ")}.` };
  const r = ESQUEMAS[tipo as TipoAccion].safeParse(datos);
  if (!r.success) return { error: r.error.issues.map((i) => `${i.path.join(".") || "datos"}: ${i.message}`).join("; ") };
  if (tipo === "varias") {
    const hijas: { tipo: string; datos: unknown }[] = [];
    const lista = (r.data as { acciones: { tipo: string; datos: unknown }[] }).acciones;
    for (const [n, a] of lista.entries()) {
      if (a.tipo === "varias") return { error: "No se pueden anidar acciones «varias»." };
      const v = validarAccion(a.tipo, a.datos);
      if ("error" in v) return { error: `Acción ${n + 1} (${a.tipo}): ${v.error}` };
      hijas.push({ tipo: v.tipo, datos: v.datos });
    }
    return { tipo: "varias", datos: { acciones: hijas } };
  }
  return { tipo: tipo as TipoAccion, datos: r.data as Record<string, unknown> };
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const NOMBRE_ESTADO: Record<string, string> = {
  borrador: "borrador",
  enviada: "enviada",
  aceptada: "aceptada",
  rechazada: "rechazada",
  terminada: "terminada",
  entregada: "entregada",
  pendiente: "pendiente",
  en_proceso: "en proceso",
  hecha: "hecha",
  cancelada: "cancelada",
  necesidad: "necesidad",
  investigando: "investigando",
  decidido: "decidido",
  descartado: "descartado",
};

type Dato = Record<string, unknown>;
const s = (v: unknown) => String(v);

async function cotizacionTexto(id: string) {
  const [c] = await db
    .select({ numero: cotizaciones.numero, titulo: cotizaciones.titulo, estado: cotizaciones.estado })
    .from(cotizaciones)
    .where(eq(cotizaciones.id, id))
    .limit(1);
  if (!c) throw new Error("No encontré esa cotización.");
  return { texto: `${c.numero} (${c.titulo || "sin título"})`, estado: c.estado };
}

async function nombreCuenta(id: unknown) {
  if (!id) return "";
  const [c] = await db.select().from(cuentasPersonales).where(eq(cuentasPersonales.id, s(id))).limit(1);
  if (!c) throw new Error("No encontré esa cuenta.");
  return c.nombre;
}

async function nombreCategoria(id: unknown) {
  const [cat] = await db.select().from(categoriasMovimiento).where(eq(categoriasMovimiento.id, s(id))).limit(1);
  if (!cat) throw new Error("No encontré esa categoría.");
  return cat.nombre.replace(/^personal:\s*/i, "");
}

async function nombreCliente(id: unknown) {
  const [c] = await db.select().from(clientes).where(eq(clientes.id, s(id))).limit(1);
  if (!c) throw new Error("No encontré ese cliente.");
  return `${c.nombre}${c.ciudad || c.comuna ? ` (${c.ciudad || c.comuna})` : ""}${c.rut ? `, RUT ${c.rut}` : ""}`;
}

// Cambios de una edición que el cliente puede notar (no solo anotar compras).
function tocaLoVisible(d: Dato) {
  const cab = (d.cabecera ?? {}) as Dato;
  if (Object.keys(cab).some((k) => k !== "titulo")) return true;
  if (((d.itemsAgregar ?? []) as unknown[]).length || ((d.itemsQuitar ?? []) as unknown[]).length) return true;
  return ((d.itemsModificar ?? []) as Dato[]).some((m) => ["material", "mueble", "detalle", "cantidad", "valorUnitario"].some((k) => k in m));
}

const ETIQUETA_CABECERA: Record<string, string> = {
  titulo: "título",
  descripcion: "descripción",
  clienteId: "cliente",
  documento: "documento",
  melamina: "melamina",
  espesorMelaminaMm: "espesor de melamina (mm)",
  plazo: "plazo",
  validezDias: "validez (días)",
  fecha: "fecha",
  margenPct: "margen de materiales (%)",
  manoDeObraPct: "mano de obra (%)",
  manoDeObraManual: "mano de obra ($)",
  anticipoPct: "anticipo (%)",
  ivaPct: "IVA (%)",
  incluyeMateriales: "cobrar materiales e insumos",
  incluyeManoDeObra: "cobrar mano de obra",
};

async function describirEdicion(d: Dato): Promise<string> {
  const c = await cotizacionTexto(s(d.cotizacionId));
  const lineas: string[] = [`Cambios en la cotización ${c.texto}:`];
  for (const [k, v] of Object.entries((d.cabecera ?? {}) as Dato)) {
    const valor = k === "clienteId" ? (v ? await nombreCliente(v) : "sin cliente") : typeof v === "boolean" ? (v ? "sí" : "no") : k === "descripcion" ? `«${s(v).slice(0, 140)}${s(v).length > 140 ? "…" : ""}»` : `«${s(v)}»`;
    lineas.push(`• ${ETIQUETA_CABECERA[k] ?? k}: ${valor}`);
  }
  const idsItems = [...((d.itemsModificar ?? []) as Dato[]).map((m) => s(m.itemId)), ...((d.itemsQuitar ?? []) as string[])];
  const existentes = idsItems.length ? await db.select().from(cotizacionItems).where(inArray(cotizacionItems.id, idsItems)) : [];
  const nombreItem = (id: string) => {
    const it = existentes.find((e) => e.id === id);
    if (!it) throw new Error("No encontré uno de los materiales (revisa la cotización con ver_cotizacion).");
    return `«${it.material}»`;
  };
  for (const a of (d.itemsAgregar ?? []) as Dato[]) {
    lineas.push(`• agregar ${a.esOtro === true ? "ítem (se cobra tal cual, sin margen)" : "material"} «${a.material}»: ${a.cantidad} ${a.unidad ?? ""} × ${pesos(Number(a.valorUnitario))}`.replace(/\s+×/, " ×"));
  }
  for (const m of (d.itemsModificar ?? []) as Dato[]) {
    const partes: string[] = [];
    if ("material" in m) partes.push(`nombre «${m.material}»`);
    if ("mueble" in m) partes.push(`mueble «${m.mueble}»`);
    if ("detalle" in m) partes.push(`detalle «${m.detalle}»`);
    if ("unidad" in m) partes.push(`unidad «${m.unidad}»`);
    if ("cantidad" in m) partes.push(`cantidad ${m.cantidad}`);
    if ("valorUnitario" in m) partes.push(`valor unitario ${pesos(Number(m.valorUnitario))}`);
    if ("proveedorId" in m) partes.push(`proveedor cotizado ${m.proveedorId ? "cambiado" : "quitado"}`);
    if (m.comprado === true) partes.push("marcado como comprado");
    if (m.comprado === false) partes.push("marcado como NO comprado");
    if ("precioPagado" in m) partes.push(`pagado ${pesos(Number(m.precioPagado))} ${m.precioEsNeto ? "neto" : "con IVA"}`);
    if ("compraConFactura" in m) partes.push(m.compraConFactura === true ? "con factura" : m.compraConFactura === false ? "con boleta" : "sin documento");
    if ("fechaCompra" in m) partes.push(`fecha de compra ${m.fechaCompra}`);
    if ("tipoPago" in m) partes.push(`pago en ${m.tipoPago}`);
    if ("proveedorCompraId" in m) partes.push("lugar de compra cambiado");
    if ("nota" in m) partes.push(`nota «${m.nota}»`);
    lineas.push(`• ${nombreItem(s(m.itemId))}: ${partes.join(", ") || "sin cambios"}`);
  }
  for (const id of (d.itemsQuitar ?? []) as string[]) lineas.push(`• quitar ${nombreItem(id)}`);
  if (c.estado !== "borrador" && tocaLoVisible(d)) {
    lineas.push(`⚠️ La cotización ya está «${NOMBRE_ESTADO[c.estado]}»: el cliente puede tener la versión anterior.`);
  }
  return lineas.join("\n");
}

// Lo que se le muestra a la persona para que confirme. Sale de la base, no de la IA.
export async function describirAccion(tipo: TipoAccion, d: Dato): Promise<string> {
  switch (tipo) {
    case "varias": {
      const acciones = d.acciones as { tipo: TipoAccion; datos: Dato }[];
      const lineas: string[] = [];
      for (const [n, a] of acciones.entries()) lineas.push(`${n + 1}. ${await describirAccion(a.tipo, a.datos)}`);
      return `Haré estas ${acciones.length} cosas:\n${lineas.join("\n")}`;
    }
    case "compra_registrar": {
      const lineas = d.lineas as {
        descripcion: string;
        unidad?: string;
        cantidad: number;
        totalConIva: number;
        destinos: { tipo: string; cotizacionId?: string; cantidad?: number }[];
      }[];
      const total = lineas.reduce((a, l) => a + l.totalConIva, 0);
      const prov = d.proveedorId
        ? (await db.select().from(proveedores).where(eq(proveedores.id, s(d.proveedorId))).limit(1))[0]?.nombre
        : d.proveedorNombre;
      const partes: string[] = [];
      for (const l of lineas) {
        const dest: string[] = [];
        for (const x of l.destinos) {
          const cant = x.cantidad ?? l.cantidad;
          const donde =
            x.tipo === "cotizacion" ? (await cotizacionTexto(s(x.cotizacionId))).texto : x.tipo === "inventario" ? "inventario" : "taller";
          dest.push(`${formatoCantidad(cant, l.unidad)} a ${donde}`);
        }
        partes.push(`${l.descripcion} (${formatoCantidad(l.cantidad, l.unidad)}, ${pesos(l.totalConIva)}): ${dest.join(" + ")}`);
      }
      const cuenta = d.cuentaId ? `, pagada con ${await nombreCuenta(d.cuentaId)}` : "";
      const doc = d.documento === "sin_documento" ? "sin documento" : `${d.documento}${d.numeroDocumento ? ` ${d.numeroDocumento}` : ""}`;
      return `Registrar la compra completa${prov ? ` en ${prov}` : ""} (${doc}) del ${d.fecha} por ${pesos(total)} con IVA, pago en ${d.tipoPago}${cuenta}. Reparto: ${partes.join("; ")}.`;
    }
    case "compra_editar": {
      const [c] = await db.select().from(compras).where(eq(compras.id, s(d.compraId))).limit(1);
      if (!c) throw new Error("No encontré esa compra.");
      const cambios = [d.fecha ? `fecha ${d.fecha}` : "", "cuentaId" in d ? `cuenta ${d.cuentaId ? await nombreCuenta(d.cuentaId) : "sin asignar"}` : ""]
        .filter(Boolean)
        .join(", ");
      return `Corregir la compra ${c.proveedorNombre ?? ""} ${c.numeroDocumento ?? ""} del ${c.fecha}: ${cambios || "(sin cambios)"}.`;
    }
    case "compra_anular": {
      const [c] = await db.select().from(compras).where(eq(compras.id, s(d.compraId))).limit(1);
      if (!c) throw new Error("No encontré esa compra.");
      return `Anular la compra ${c.proveedorNombre ?? ""} ${c.numeroDocumento ?? ""} del ${c.fecha} por ${pesos(Number(c.totalConIva))} (se borra su gasto, su costo en los trabajos y su remanente).`;
    }
    case "inventario_usar": {
      const [it] = await db.select().from(inventarioItems).where(eq(inventarioItems.id, s(d.itemId))).limit(1);
      if (!it) throw new Error("No encontré ese material en el inventario.");
      const c = await cotizacionTexto(s(d.cotizacionId));
      const quedan = Math.max(0, Number(it.cantidad) - Number(d.cantidad));
      return `Sacar ${formatoCantidad(Number(d.cantidad), it.unidad)} de «${it.descripcion}» del inventario (quedan ${formatoCantidad(quedan, it.unidad)}) y cargarlos a la cotización ${c.texto} por su costo de compra.`;
    }
    case "inventario_descartar": {
      const [it] = await db.select().from(inventarioItems).where(eq(inventarioItems.id, s(d.itemId))).limit(1);
      if (!it) throw new Error("No encontré ese material en el inventario.");
      return `Sacar «${it.descripcion}» (${formatoCantidad(Number(it.cantidad), it.unidad)}) del inventario.`;
    }
    case "movimiento_editar": {
      const [m] = await db.select().from(movimientos).where(eq(movimientos.id, s(d.movimientoId))).limit(1);
      if (!m) throw new Error("No encontré ese movimiento.");
      const cambios: string[] = [];
      if (d.fecha) cambios.push(`fecha ${d.fecha}`);
      if (d.concepto) cambios.push(`concepto «${d.concepto}»`);
      if (d.valorPagado) cambios.push(`monto pagado ${pesos(Number(d.valorPagado))}`);
      if (d.categoriaId) cambios.push(`categoría «${await nombreCategoria(d.categoriaId)}»`);
      if ("cuentaId" in d) cambios.push(`cuenta ${d.cuentaId ? await nombreCuenta(d.cuentaId) : "sin asignar"}`);
      if (d.cotizacionId) cambios.push(`trabajo ${(await cotizacionTexto(s(d.cotizacionId))).texto}`);
      if (d.esTaller) cambios.push("gasto del taller");
      if (d.documento) cambios.push(`documento ${d.documento}`);
      if (d.tipoPago) cambios.push(`pago en ${d.tipoPago}`);
      return `Corregir «${m.concepto}» (${m.fecha}, ${pesos(Number(m.valor))}): ${cambios.join(", ") || "(sin cambios)"}.`;
    }
    case "movimiento_eliminar": {
      const [m] = await db.select().from(movimientos).where(eq(movimientos.id, s(d.movimientoId))).limit(1);
      if (!m) throw new Error("No encontré ese movimiento.");
      return `Eliminar el ${m.tipo === "ingreso" ? "ingreso" : "gasto"} «${m.concepto}» del ${m.fecha} por ${pesos(Number(m.valor))}.`;
    }
    case "estado_cotizacion": {
      const c = await cotizacionTexto(s(d.cotizacionId));
      return `Cambiar la cotización ${c.texto} de «${NOMBRE_ESTADO[c.estado]}» a «${NOMBRE_ESTADO[s(d.estado)]}».`;
    }
    case "editar_cotizacion":
      return describirEdicion(d);
    case "fechas_etapas": {
      const c = await cotizacionTexto(s(d.cotizacionId));
      const partes = ETAPAS.filter((e) => d[e]).map((e) => `${e}: ${d[e]}`);
      if (partes.length === 0) throw new Error("No indicaste ninguna fecha.");
      return `Corregir las fechas del historial de la cotización ${c.texto}: ${partes.join(", ")}.`;
    }
    case "registrar_cobro": {
      const c = await cotizacionTexto(s(d.cotizacionId));
      const cuenta = d.cuentaId ? `, cayó en ${await nombreCuenta(d.cuentaId)}` : "";
      return `Registrar un cobro (${d.tipo}) de ${pesos(Number(d.montoConIva))} con IVA a la cotización ${c.texto}, categoría «${await nombreCategoria(d.categoriaId)}», pago en ${d.tipoPago}${cuenta}, fecha ${d.fecha}.`;
    }
    case "borrador_cotizacion": {
      const cliente = d.clienteId ? await nombreCliente(d.clienteId) : "sin cliente todavía";
      return `Crear el borrador de cotización «${d.titulo}» para ${cliente}.`;
    }
    case "cliente_guardar": {
      const campos = Object.entries(d)
        .filter(([k]) => k !== "clienteId")
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      if (d.clienteId) return `Actualizar al cliente ${await nombreCliente(d.clienteId)} con: ${campos || "(sin cambios)"}.`;
      if (!d.nombre) throw new Error("Falta el nombre del cliente nuevo.");
      return `Crear el cliente nuevo ${campos}.`;
    }
    case "lista_compras":
      return `Anotar en la lista de compras ${d.ambito === "personal" ? "personal" : "del negocio"}: ${d.nombre}${d.necesidad ? ` (${d.necesidad})` : ""}.`;
    case "lista_compras_estado": {
      const [it] = await db.select().from(listaCompras).where(eq(listaCompras.id, s(d.itemId))).limit(1);
      if (!it) throw new Error("No encontré ese ítem de la lista.");
      return `Cambiar «${it.nombre}» de la lista de compras a «${NOMBRE_ESTADO[s(d.estado)]}».`;
    }
    case "gasto_o_ingreso_personal": {
      const cuenta = d.cuentaId ? `, cuenta ${await nombreCuenta(d.cuentaId)}` : "";
      return `Anotar en tus movimientos personales un ${d.tipo === "ingreso" ? "ingreso" : "gasto"} de ${pesos(Number(d.valor))} (${d.concepto}), categoría «${await nombreCategoria(d.categoriaId)}», pago en ${d.tipoPago}${cuenta}, fecha ${d.fecha}.`;
    }
    case "gasto_o_ingreso_negocio": {
      const cuenta = d.cuentaId ? `, cuenta ${await nombreCuenta(d.cuentaId)}` : "";
      const destino =
        d.tipo === "egreso" ? (d.cotizacionId ? `, para la cotización ${(await cotizacionTexto(s(d.cotizacionId))).texto}` : d.esTaller ? ", gasto del taller" : "") : "";
      return `Anotar en el negocio un ${d.tipo === "ingreso" ? "ingreso" : "gasto"} de ${pesos(Number(d.montoPagado))} (${d.concepto}${d.proveedorOCliente ? `, ${d.proveedorOCliente}` : ""}), con ${d.documento === "sin_documento" ? "sin documento" : d.documento}${d.documento === "factura" ? " (se anota el neto)" : ""}, categoría «${await nombreCategoria(d.categoriaId)}», pago en ${d.tipoPago}${cuenta}${destino}, fecha ${d.fecha}.`;
    }
    case "transferencia_entre_cuentas":
      return `Anotar una transferencia entre tus cuentas de ${pesos(Number(d.monto))}: de ${await nombreCuenta(d.origenId)} a ${await nombreCuenta(d.destinoId)}${d.concepto ? ` (${d.concepto})` : ""}, fecha ${d.fecha}. No cuenta como gasto ni ingreso.`;
    case "adjunto_a_cotizacion": {
      const [a] = await db.select().from(asistenteAdjuntos).where(eq(asistenteAdjuntos.id, s(d.adjuntoId))).limit(1);
      if (!a) throw new Error("No encontré ese archivo adjunto.");
      const c = await cotizacionTexto(s(d.cotizacionId));
      const destino = {
        imagen_isometrica: "como imagen isométrica del diseño",
        imagen_ambientacion: "como imagen de ambientación del diseño",
      }[s(d.destino)];
      return `Guardar «${a.nombre}» en la cotización ${c.texto} ${destino}${d.pie ? `, con el pie de foto «${d.pie}»` : ""}.`;
    }
    case "resolver_aviso": {
      const [a] = await db.select().from(bandejaBancaria).where(eq(bandejaBancaria.id, s(d.avisoId))).limit(1);
      if (!a) throw new Error("No encontré ese aviso del banco.");
      const quien = a.tipo === "abono" ? "dinero recibido" : a.tipo === "compra" ? "compra" : "transferencia";
      const aviso = `aviso del ${a.fecha}: ${quien} de ${a.monto ? pesos(Number(a.monto)) : "monto desconocido"}${a.descripcion ? ` (${a.descripcion})` : ""}`;
      switch (d.accion) {
        case "descartar":
          return `Descartar el ${aviso} (no se anota).`;
        case "personal":
          return `Anotar el ${aviso} como ${a.tipo === "abono" ? "ingreso" : "gasto"} personal «${d.concepto}», categoría «${await nombreCategoria(d.categoriaId)}», cuenta ${await nombreCuenta(d.cuentaId)}.`;
        case "negocio": {
          const destino = d.cotizacionId
            ? `, para la cotización ${(await cotizacionTexto(s(d.cotizacionId))).texto}`
            : d.esTaller
              ? ", gasto del taller"
              : "";
          return `Anotar el ${aviso} en el negocio «${d.concepto}» (${d.documento}), categoría «${await nombreCategoria(d.categoriaId)}», cuenta ${await nombreCuenta(d.cuentaId)}${destino}.`;
        }
        case "ya_anotado":
          return `Marcar el ${aviso} como el pago de un gasto que ya habías anotado, con la cuenta ${await nombreCuenta(d.cuentaId)}.`;
        case "entre_cuentas":
          return `Anotar el ${aviso} como traspaso entre tus cuentas: de ${await nombreCuenta(d.origenId)} a ${await nombreCuenta(d.destinoId)}.`;
        case "cobro": {
          const c = await cotizacionTexto(s(d.cotizacionId));
          return `Anotar el ${aviso} como cobro (${d.tipo}) de la cotización ${c.texto}, cayó en ${await nombreCuenta(d.cuentaId)}.`;
        }
      }
      throw new Error("Acción de aviso desconocida.");
    }
    case "pagar_f29":
      return `Registrar el pago del F29 de ${d.mes}/${d.anio}: ${pesos(Number(d.monto))} pagados el ${d.fechaPago}${d.nota ? ` (${d.nota})` : ""}.`;
    case "recordatorio_nuevo": {
      const cuando = chileAUtc(s(d.fecha), s(d.hora));
      if (cuando.getTime() < Date.now() + 30_000) throw new Error("Esa hora ya pasó: dime una fecha y hora futuras.");
      const dia = new Date(`${d.fecha}T12:00:00Z`).toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
      return `Avisarte por Telegram el ${dia} a las ${d.hora}: «${d.texto}».`;
    }
    case "recordatorio_cancelar": {
      const [r] = await db.select().from(asistenteRecordatorios).where(eq(asistenteRecordatorios.id, s(d.recordatorioId))).limit(1);
      if (!r || r.estado !== "pendiente") throw new Error("Ese recordatorio ya no está pendiente.");
      return `Cancelar el recordatorio «${r.texto}».`;
    }
    case "tarea_nueva":
      return `Anotar la tarea: ${d.texto}${d.fechaLimite ? ` (para el ${d.fechaLimite})` : ""}.`;
    case "tarea_estado": {
      const [t] = await db.select().from(asistenteTareas).where(eq(asistenteTareas.id, s(d.tareaId))).limit(1);
      if (!t) throw new Error("No encontré esa tarea.");
      return `Marcar la tarea «${t.texto}» como ${NOMBRE_ESTADO[s(d.estado)]}.`;
    }
  }
}

const URL_APP = process.env.NEXT_PUBLIC_APP_URL || "";

// Arma la cotización completa con los cambios pedidos y la guarda con las mismas
// reglas que la pantalla (versión, egresos de compras, etc.).
async function editarCotizacion(d: Dato): Promise<string> {
  const id = s(d.cotizacionId);
  const cot = await obtenerCotizacion(id);
  if (!cot) throw new Error("La cotización ya no existe.");
  const cab = (d.cabecera ?? {}) as Dato;
  const iva = Number(cab.ivaPct ?? cot.ivaPct);

  const itemsBase: ItemInput[] = cot.items.map((i) => ({
    id: i.id,
    mueble: i.mueble,
    material: i.material,
    detalle: i.detalle,
    proveedorId: i.proveedorId,
    unidad: i.unidad,
    cantidad: Number(i.cantidad),
    valorUnitario: Number(i.valorUnitario),
    esFlete: i.esFlete,
    esOtro: i.esOtro,
    comprado: i.comprado,
    fechaCompra: i.fechaCompra,
    tipoPago: i.tipoPago,
    precioReal: i.precioReal === null ? null : Number(i.precioReal),
    precioRealEsNeto: i.precioRealEsNeto,
    proveedorCompraId: i.proveedorCompraId,
    cuentaPagoId: i.cuentaPagoId,
    compraConFactura: i.compraConFactura,
    nota: i.nota,
    // Lo real de la obra se conserva tal cual al editar lo cotizado.
    materialReal: i.materialReal,
    cantidadReal: i.cantidadReal === null ? null : Number(i.cantidadReal),
    notaReal: i.notaReal,
  }));

  const quitar = new Set((d.itemsQuitar ?? []) as string[]);
  const cambios = new Map(((d.itemsModificar ?? []) as Dato[]).map((m) => [s(m.itemId), m]));
  for (const id2 of [...quitar, ...cambios.keys()]) {
    if (!itemsBase.some((i) => i.id === id2)) throw new Error("Uno de los materiales ya no está en la cotización.");
  }

  const items: ItemInput[] = itemsBase
    .filter((i) => !quitar.has(i.id!))
    .map((i) => {
      const m = cambios.get(i.id!);
      if (!m) return i;
      const nuevo: ItemInput = { ...i };
      for (const k of ["material", "mueble", "detalle", "unidad", "cantidad", "valorUnitario", "proveedorId", "proveedorCompraId", "fechaCompra", "tipoPago", "compraConFactura", "nota"] as const) {
        if (k in m) (nuevo as Record<string, unknown>)[k] = m[k];
      }
      if ("comprado" in m) nuevo.comprado = m.comprado === true;
      if (nuevo.comprado && !nuevo.fechaCompra) nuevo.fechaCompra = hoyEnChile();
      if ("precioPagado" in m) {
        const esNeto = m.precioEsNeto === true;
        nuevo.precioReal = esNeto ? Math.round(Number(m.precioPagado) * (1 + iva / 100)) : Number(m.precioPagado);
        nuevo.precioRealEsNeto = esNeto;
        nuevo.comprado = true;
        if (!nuevo.fechaCompra) nuevo.fechaCompra = hoyEnChile();
      }
      return nuevo;
    });
  for (const a of (d.itemsAgregar ?? []) as Dato[]) {
    items.push({
      material: s(a.material),
      mueble: a.mueble ? s(a.mueble) : null,
      detalle: a.detalle ? s(a.detalle) : null,
      proveedorId: a.proveedorId ? s(a.proveedorId) : null,
      unidad: a.unidad ? s(a.unidad) : null,
      cantidad: Number(a.cantidad),
      valorUnitario: Number(a.valorUnitario),
      esFlete: a.esFlete === true,
      esOtro: a.esOtro === true && a.esFlete !== true,
      comprado: false,
    });
  }

  const input: CotizacionInput = {
    fecha: cot.fecha,
    validezDias: cot.validezDias,
    clienteId: cot.clienteId,
    titulo: cot.titulo,
    descripcion: cot.descripcion,
    documento: cot.documento,
    margenPct: Number(cot.margenPct),
    manoDeObraPct: Number(cot.manoDeObraPct),
    manoDeObraManual: cot.manoDeObraManual === null ? null : Number(cot.manoDeObraManual),
    anticipoPct: Number(cot.anticipoPct),
    ivaPct: Number(cot.ivaPct),
    incluyeMateriales: cot.incluyeMateriales,
    incluyeManoDeObra: cot.incluyeManoDeObra,
    melamina: cot.melamina,
    espesorMelaminaMm: cot.espesorMelaminaMm,
    plazo: cot.plazo,
    items,
  };
  for (const [k, v] of Object.entries(cab)) (input as unknown as Record<string, unknown>)[k] = v;

  // La persona ya confirmó el cambio (con el aviso de «ya enviada» si correspondía).
  await actualizarCotizacion(id, input, { version: cot.updatedAt.toISOString(), confirmaCambioEnviada: true });
  return `Listo, actualicé la cotización ${cot.numero}. ${URL_APP}/cotizaciones/${id}`;
}

// Ejecuta una acción ya confirmada y devuelve lo que se hizo.
// Corrige un movimiento ya anotado. Los que nacen de otra cosa (compra de una
// cotización, compra completa) se corrigen en su origen para que no queden dos verdades.
async function editarMovimientoAki(d: Dato): Promise<string> {
  const ses = await requireRol("administrador");
  const [m] = await db.select().from(movimientos).where(eq(movimientos.id, s(d.movimientoId))).limit(1);
  if (!m) throw new Error("Ese movimiento ya no existe.");
  const tocaPlata = d.valorPagado !== undefined || d.documento !== undefined;

  if (m.origen === "compra") {
    if (tocaPlata || d.concepto || d.categoriaId || d.cotizacionId || d.esTaller) {
      throw new Error("Ese gasto sale de una compra completa: solo puedo corregir su fecha, su cuenta o su forma de pago. Para el resto anula la compra y regístrala de nuevo.");
    }
    await editarCompra(s(m.origenId), { fecha: d.fecha ? s(d.fecha) : undefined, cuentaPagoId: "cuentaId" in d ? (d.cuentaId ? s(d.cuentaId) : null) : undefined });
    return `Corregí la compra de «${m.concepto}».`;
  }
  if (m.origen === "compra_trabajo") {
    if (tocaPlata || d.concepto || d.categoriaId || d.cotizacionId || d.esTaller) {
      throw new Error("Ese gasto sale del costeo de una cotización: el precio y el documento se cambian con editar_cotizacion.");
    }
    const [item] = await db.select().from(cotizacionItems).where(eq(cotizacionItems.id, s(m.origenId))).limit(1);
    const [extra] = item ? [] : await db.select().from(cotizacionExtras).where(eq(cotizacionExtras.id, s(m.origenId))).limit(1);
    const origen = item ?? extra;
    if (!origen || !m.cotizacionId) throw new Error("No encontré de dónde sale ese gasto.");
    const cambios = {
      ...(d.fecha ? { fechaCompra: s(d.fecha) } : {}),
      ...(d.tipoPago ? { tipoPago: d.tipoPago as "efectivo" } : {}),
      ...("cuentaId" in d ? { cuentaPagoId: d.cuentaId ? s(d.cuentaId) : null } : {}),
    };
    await db.transaction(async (tx) => {
      if (item) await tx.update(cotizacionItems).set(cambios).where(eq(cotizacionItems.id, item.id));
      else await tx.update(cotizacionExtras).set(cambios).where(eq(cotizacionExtras.id, origen.id));
      // La sincronización respeta la cuenta asignada solo si viene del costeo: la fijamos también en el egreso.
      if ("cuentaId" in d) await tx.update(movimientos).set({ cuentaPersonalId: d.cuentaId ? s(d.cuentaId) : null }).where(eq(movimientos.id, m.id));
      await sincronizarEgresosCompras(tx, m.cotizacionId!, ses.userId);
    });
    return `Corregí «${m.concepto}».`;
  }
  if (m.origen === "cotizacion") {
    throw new Error("Ese movimiento es un cobro de una cotización: se corrige desde la pestaña Cobros.");
  }

  // Manual o gasto fijo.
  const cambios: Partial<typeof movimientos.$inferInsert> = {};
  if (d.fecha) cambios.fecha = s(d.fecha);
  if (d.concepto) cambios.concepto = s(d.concepto);
  if (d.categoriaId) cambios.categoriaMovimientoId = s(d.categoriaId);
  if ("cuentaId" in d) cambios.cuentaPersonalId = d.cuentaId ? s(d.cuentaId) : null;
  if (d.tipoPago) cambios.tipoPago = d.tipoPago as "efectivo";
  if (d.documento) cambios.tipoDocumento = d.documento as "factura";
  if (d.cotizacionId && m.ambito === "negocio") {
    cambios.cotizacionId = s(d.cotizacionId);
    cambios.esTaller = false;
  }
  if (d.esTaller === true && m.ambito === "negocio") {
    cambios.esTaller = true;
    cambios.cotizacionId = null;
  }
  if (d.valorPagado !== undefined) {
    const doc = (cambios.tipoDocumento ?? m.tipoDocumento) as string;
    const { ivaPct } = await reglasPorDefecto();
    cambios.valor = String(m.ambito === "negocio" && doc === "factura" ? Math.round(Number(d.valorPagado) / (1 + ivaPct / 100)) : Math.round(Number(d.valorPagado)));
  }
  if (Object.keys(cambios).length === 0) throw new Error("No indicaste nada para cambiar.");
  await db.update(movimientos).set(cambios).where(eq(movimientos.id, m.id));
  return `Corregí «${m.concepto}».`;
}

export async function ejecutarAccion(tipo: TipoAccion, d: Dato): Promise<string> {
  switch (tipo) {
    case "varias": {
      // Cada acción se ejecuta por su lado: si una falla, las demás igual se hacen y se cuenta cuál falló.
      const salidas: string[] = [];
      for (const a of d.acciones as { tipo: TipoAccion; datos: Dato }[]) {
        try {
          salidas.push(`✅ ${await ejecutarAccion(a.tipo, a.datos)}`);
        } catch (e) {
          salidas.push(`⚠️ No pude (${a.tipo}): ${e instanceof Error ? e.message : "error desconocido"}`);
        }
      }
      return salidas.join("\n");
    }
    case "compra_registrar": {
      const r = await registrarCompra({
        fecha: s(d.fecha),
        proveedorId: d.proveedorId ? s(d.proveedorId) : null,
        proveedorNombre: d.proveedorNombre ? s(d.proveedorNombre) : null,
        documento: d.documento as "factura",
        numeroDocumento: d.numeroDocumento ? s(d.numeroDocumento) : null,
        tipoPago: d.tipoPago as "efectivo",
        cuentaPagoId: d.cuentaId ? s(d.cuentaId) : null,
        nota: d.nota ? s(d.nota) : null,
        lineas: d.lineas as never,
      });
      return `Compra registrada${r.proveedor ? ` (${r.proveedor})` : ""} por ${pesos(r.total)}. Ya quedó repartida: lo que sobró está en el inventario y el costo de cada trabajo en su costeo.`;
    }
    case "compra_editar":
      await editarCompra(s(d.compraId), {
        fecha: d.fecha ? s(d.fecha) : undefined,
        cuentaPagoId: "cuentaId" in d ? (d.cuentaId ? s(d.cuentaId) : null) : undefined,
      });
      return "Corregí la compra.";
    case "compra_anular":
      await anularCompra(s(d.compraId));
      return "Compra anulada: se fue su gasto, su costo en los trabajos y su remanente.";
    case "inventario_usar": {
      const r = await usarInventario(s(d.itemId), s(d.cotizacionId), Number(d.cantidad));
      return `Saqué ${formatoCantidad(Number(d.cantidad), r.unidad)} de «${r.descripcion}» del inventario y los cargué a ${r.numero} (${pesos(r.costo)} con IVA; ya estaba pagado).`;
    }
    case "inventario_descartar": {
      const it = await descartarInventario(s(d.itemId));
      return `Saqué «${it.descripcion}» del inventario.`;
    }
    case "movimiento_editar":
      return editarMovimientoAki(d);
    case "movimiento_eliminar": {
      await requireRol("administrador");
      const [m] = await db.select().from(movimientos).where(eq(movimientos.id, s(d.movimientoId))).limit(1);
      if (!m) throw new Error("Ese movimiento ya no existe.");
      if (m.origen !== "manual") throw new Error("Ese movimiento nace de una cotización, un cobro o una compra: se corrige desde ahí, no se borra suelto.");
      await db.delete(movimientos).where(eq(movimientos.id, m.id));
      return `Eliminé «${m.concepto}».`;
    }
    case "estado_cotizacion": {
      await cambiarEstadoCotizacion(s(d.cotizacionId), d.estado as never);
      const c = await cotizacionTexto(s(d.cotizacionId));
      return `La cotización ${c.texto} quedó «${NOMBRE_ESTADO[s(d.estado)]}».`;
    }
    case "editar_cotizacion":
      return editarCotizacion(d);
    case "fechas_etapas": {
      const cot = await obtenerCotizacion(s(d.cotizacionId));
      if (!cot) throw new Error("La cotización ya no existe.");
      const actuales = fechasDe(cot);
      const nuevas: Partial<Record<(typeof ETAPAS)[number], string>> = {};
      for (const e of ETAPAS) {
        const f = d[e] ? s(d[e]) : actuales[e] ? fechaEnChile(actuales[e]!) : undefined;
        if (f) nuevas[e] = f;
      }
      await editarFechasEtapas(cot.id, nuevas);
      return `Corregí las fechas del historial de la cotización ${cot.numero}.`;
    }
    case "registrar_cobro": {
      await registrarCobro(s(d.cotizacionId), {
        tipo: d.tipo as "anticipo",
        montoConIva: Number(d.montoConIva),
        fecha: s(d.fecha),
        tipoPago: d.tipoPago as "efectivo",
        documentoRef: d.documentoRef ? s(d.documentoRef) : null,
        categoriaMovimientoId: s(d.categoriaId),
        cuentaPersonalId: d.cuentaId ? s(d.cuentaId) : null,
      });
      const c = await cotizacionTexto(s(d.cotizacionId));
      return `Registré el cobro de ${pesos(Number(d.montoConIva))} en la cotización ${c.texto}.`;
    }
    case "borrador_cotizacion": {
      const reglas = await reglasPorDefecto();
      const c = await crearCotizacion({
        fecha: hoyEnChile(),
        validezDias: reglas.validezDias,
        clienteId: d.clienteId ? s(d.clienteId) : null,
        titulo: s(d.titulo),
        descripcion: s(d.descripcion),
        documento: "factura",
        margenPct: reglas.margenPct,
        manoDeObraPct: reglas.manoDeObraPct,
        manoDeObraManual: null,
        anticipoPct: reglas.anticipoPct,
        ivaPct: reglas.ivaPct,
        melamina: null,
        espesorMelaminaMm: 15,
        plazo: null,
        items: [],
      });
      return `Creé el borrador ${c.numero} «${d.titulo}». Puedes pedirme que le agregue materiales o abrirlo: ${URL_APP}/cotizaciones/${c.id}`;
    }
    case "cliente_guardar": {
      const { clienteId, ...campos } = d;
      if (clienteId) {
        const actual = await obtenerCliente(s(clienteId));
        if (!actual) throw new Error("Ese cliente ya no existe.");
        await actualizarCliente(actual.id, { ...actual, ...(campos as Record<string, string>) });
        return `Actualicé al cliente ${actual.nombre}.`;
      }
      const c = await crearCliente({ nombre: s(campos.nombre), ...(campos as Record<string, string>) });
      return `Creé el cliente ${c.nombre}.`;
    }
    case "lista_compras": {
      await crearItem(d.ambito as "negocio" | "personal", {
        nombre: s(d.nombre),
        categoria: s(d.categoria ?? "") || "Otros",
        necesidad: d.necesidad ? s(d.necesidad) : null,
      });
      return `Anoté «${d.nombre}» en la lista de compras${d.ambito === "personal" ? " personal" : ""}.`;
    }
    case "lista_compras_estado": {
      await cambiarEstadoItem(s(d.itemId), d.estado as never);
      return `Listo: el ítem quedó «${NOMBRE_ESTADO[s(d.estado)]}».`;
    }
    case "gasto_o_ingreso_personal": {
      await crearMovimientoPersonal({
        tipo: d.tipo as "ingreso" | "egreso",
        fecha: s(d.fecha),
        concepto: s(d.concepto),
        categoriaMovimientoId: s(d.categoriaId),
        valor: Number(d.valor),
        tipoPago: d.tipoPago as "efectivo",
        cuentaPersonalId: d.cuentaId ? s(d.cuentaId) : undefined,
      });
      return `Anotado: ${d.tipo === "ingreso" ? "ingreso" : "gasto"} de ${pesos(Number(d.valor))} (${d.concepto}).`;
    }
    case "transferencia_entre_cuentas": {
      if (d.origenId === d.destinoId) throw new Error("La cuenta de origen y la de destino son la misma.");
      await crearTransferenciaPersonal({
        fecha: s(d.fecha),
        concepto: d.concepto ? s(d.concepto) : "Traspaso entre mis cuentas",
        cuentaOrigenId: s(d.origenId),
        cuentaDestinoId: s(d.destinoId),
        monto: Number(d.monto),
      });
      return `Anotada la transferencia de ${pesos(Number(d.monto))} entre tus cuentas.`;
    }
    case "gasto_o_ingreso_negocio": {
      const { ivaPct } = await reglasPorDefecto();
      const monto = Number(d.montoPagado);
      // Con factura la app guarda el neto (el IVA se recupera).
      const valor = d.documento === "factura" ? Math.round(monto / (1 + ivaPct / 100)) : Math.round(monto);
      await crearMovimiento({
        tipo: d.tipo as "ingreso" | "egreso",
        fecha: s(d.fecha),
        concepto: s(d.concepto),
        clienteProveedor: d.proveedorOCliente ? s(d.proveedorOCliente) : null,
        categoriaMovimientoId: s(d.categoriaId),
        tipoDocumento: d.documento as "factura",
        valor: String(valor),
        tipoPago: d.tipoPago as "efectivo",
        destino: { cotizacionId: d.cotizacionId ? s(d.cotizacionId) : null, esTaller: d.esTaller === true },
        cuentaPersonalId: d.cuentaId ? s(d.cuentaId) : null,
      });
      return `Anotado en el negocio: ${d.tipo === "ingreso" ? "ingreso" : "gasto"} de ${pesos(monto)} (${d.concepto}).`;
    }
    case "adjunto_a_cotizacion": {
      const { fila, file } = await adjuntoComoFile(s(d.adjuntoId));
      const cot = await cotizacionTexto(s(d.cotizacionId));
      await guardarImagenCotizacion(s(d.cotizacionId), d.destino === "imagen_isometrica" ? "isometrica" : "ambientacion", file, d.pie ? s(d.pie) : "");
      return `Guardé la imagen en la cotización ${cot.texto}; saldrá en el diseño propuesto del PDF.`;
    }
    case "resolver_aviso": {
      const { avisoId, ...r } = d;
      await resolverAviso(s(avisoId), { ...r, esTaller: r.esTaller === true, cotizacionId: r.cotizacionId ?? null } as unknown as Resolucion);
      return d.accion === "descartar" ? "Descarté el aviso." : "Listo, resolví el aviso del banco.";
    }
    case "pagar_f29": {
      await registrarPagoF29(Number(d.anio), Number(d.mes), { fechaPago: s(d.fechaPago), monto: Number(d.monto), nota: d.nota ? s(d.nota) : null });
      return `Registré el pago del F29 de ${d.mes}/${d.anio} por ${pesos(Number(d.monto))}.`;
    }
    case "recordatorio_nuevo": {
      const ses = await requireRol("administrador");
      const cuando = chileAUtc(s(d.fecha), s(d.hora));
      if (cuando.getTime() < Date.now()) throw new Error("Esa hora ya pasó.");
      await db.insert(asistenteRecordatorios).values({ texto: s(d.texto), cuando, createdBy: ses.userId });
      return `Listo, te aviso el ${d.fecha} a las ${d.hora}: ${d.texto}.`;
    }
    case "recordatorio_cancelar": {
      await requireRol("administrador");
      await db.update(asistenteRecordatorios).set({ estado: "cancelado" }).where(eq(asistenteRecordatorios.id, s(d.recordatorioId)));
      return "Cancelé el recordatorio.";
    }
    case "tarea_nueva": {
      const ses = await requireRol("administrador");
      await db.insert(asistenteTareas).values({
        texto: s(d.texto),
        fechaLimite: d.fechaLimite ? s(d.fechaLimite) : null,
        createdBy: ses.userId,
      });
      return `Anoté la tarea: ${d.texto}${d.fechaLimite ? ` (para el ${d.fechaLimite})` : ""}.`;
    }
    case "tarea_estado": {
      await requireRol("administrador");
      const [t] = await db
        .update(asistenteTareas)
        .set({ estado: s(d.estado), updatedAt: new Date() })
        .where(eq(asistenteTareas.id, s(d.tareaId)))
        .returning();
      if (!t) throw new Error("Esa tarea ya no existe.");
      return `La tarea «${t.texto}» quedó ${NOMBRE_ESTADO[s(d.estado)]}.`;
    }
  }
}
