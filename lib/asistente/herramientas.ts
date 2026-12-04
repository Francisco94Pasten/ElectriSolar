import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { asistentePendientes, asistenteRecordatorios, asistenteTareas, clientes, cotizaciones, movimientos, proveedores } from "@/lib/db/schema";
import {
  fechasDe,
  itemsParaCalculo,
  listarCategoriasDeCobro,
  listarCobros,
  listarCotizaciones,
  obtenerCotizacion,
  reglasDe,
} from "@/lib/services/cotizaciones";
import { listarBandeja } from "@/lib/services/bandeja";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { ivaPorMes, obtenerPagoF29, vencimientoF29 } from "@/lib/services/f29";
import { adjuntoComoFile } from "./adjuntos";
import { leerXlsxPlano } from "./xlsx-plano";
import { getDocumentProxy } from "unpdf";
import { listarItems } from "@/lib/services/lista-compras";
import { calcularCotizacion } from "@/lib/cotizaciones/calculo";
import { fechaEnChile } from "@/lib/fechas";
import { listarCategoriasMovimiento } from "@/lib/services/movimientos";
import { listarCategoriasPersonales, listarCuentasPersonales } from "@/lib/services/personal";
import { comprasPendientes } from "@/lib/services/cotizaciones";
import { listarCompras, listarInventario, obtenerCompra } from "@/lib/services/compras";
import { describirAccion, ejecutarAccion, TIPOS_ACCION, validarAccion } from "./acciones";

// Se ejecutan sin preguntar: anotaciones simples que se corrigen fácil después.
const ACCIONES_DIRECTAS = new Set<string>([
  "gasto_o_ingreso_personal",
  "gasto_o_ingreso_negocio",
  "transferencia_entre_cuentas",
  "resolver_aviso",
  "lista_compras",
  "lista_compras_estado",
  "tarea_nueva",
  "tarea_estado",
  "recordatorio_nuevo",
]);

const lista = (n = 8) => n;

export const HERRAMIENTAS: Anthropic.Tool[] = [
  {
    name: "buscar_cotizaciones",
    description:
      "Busca cotizaciones por número (COT-2026-023 o solo 23), título, cliente, ciudad o texto de la descripción. Devuelve hasta 8 con su estado.",
    input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] },
  },
  {
    name: "listar_cotizaciones",
    description: "Lista las cotizaciones (las más nuevas primero), opcionalmente de un estado, con cliente, ciudad y total con IVA.",
    input_schema: {
      type: "object",
      properties: { estado: { type: "string", enum: ["borrador", "enviada", "aceptada", "rechazada", "terminada", "entregada"] } },
    },
  },
  {
    name: "buscar_clientes",
    description: "Busca clientes por nombre, razón social, RUT, comuna o ciudad. Hay clientes con el mismo nombre en distintas ciudades: fíjate en la ciudad y el RUT.",
    input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] },
  },
  {
    name: "listar_categorias",
    description: "Categorías disponibles para anotar un gasto o ingreso. Úsala siempre antes de proponer uno: no inventes categorías.",
    input_schema: {
      type: "object",
      properties: { ambito: { type: "string", enum: ["personal", "negocio"] }, tipo: { type: "string", enum: ["ingreso", "egreso"] } },
      required: ["ambito", "tipo"],
    },
  },
  {
    name: "listar_cuentas",
    description: "Cuentas, tarjetas y efectivo del dueño (para saber con cuál se pagó).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "listar_recordatorios",
    description: "Recordatorios a hora exacta que están pendientes de enviar (con su id, texto y cuándo se envían, en hora de Chile).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "listar_tareas",
    description: "Tareas anotadas que no están hechas ni canceladas, con su fecha límite.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "ver_cotizacion",
    description:
      "Detalle completo de una cotización: datos, reglas de precio, totales, materiales (con su id, costo cotizado y lo comprado de verdad), cobros y fechas del historial. Úsala antes de editar una cotización.",
    input_schema: { type: "object", properties: { cotizacionId: { type: "string" } }, required: ["cotizacionId"] },
  },
  {
    name: "materiales_por_comprar",
    description:
      "Materiales de las cotizaciones aceptadas que aún no están marcados como comprados (cotización, material, cantidad y unidad). Úsala para saber a qué cotización va cada línea de una factura o boleta antes de proponer compra_registrar.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "ver_compras",
    description: "Últimas compras completas registradas (factura o boleta entera). Con compraId trae el detalle: líneas y a dónde fue cada parte.",
    input_schema: { type: "object", properties: { compraId: { type: "string" } } },
  },
  {
    name: "ver_inventario",
    description:
      "Remanentes en el inventario (lo que sobró de compras): id, material, cantidad disponible y costo por unidad. Úsala antes de comprar algo para ver si ya existe, o para sacar algo hacia una cotización.",
    input_schema: { type: "object", properties: { texto: { type: "string" } } },
  },
  {
    name: "listar_proveedores",
    description: "Proveedores registrados (id y nombre), para asignarlos a materiales de una cotización.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "leer_adjunto",
    description:
      "Lee el contenido de un Excel (.xlsx), CSV o PDF adjunto y lo devuelve como texto (hojas visibles, fila por fila con « | » entre celdas). Úsala para tomar materiales, cantidades y precios de un Excel de costeo. Ojo: una celda de precio vacía puede ser una fórmula sin resultado guardado: búscalo en otra hoja del mismo archivo (ej. una lista de precios) o pregunta.",
    input_schema: { type: "object", properties: { adjuntoId: { type: "string" } }, required: ["adjuntoId"] },
  },
  {
    name: "ver_imagen",
    description:
      "Te muestra una foto o imagen adjunta para que la veas: úsala cuando el dueño mande una foto (una boleta, una instalación, una captura, un dibujo) y quieras entender qué es, leer su texto o proponer algo a partir de ella.",
    input_schema: { type: "object", properties: { adjuntoId: { type: "string" } }, required: ["adjuntoId"] },
  },
  {
    name: "ver_bandeja",
    description: "Avisos de los bancos que esperan que el dueño los confirme (compras, transferencias, abonos), con monto, fecha, cuenta y qué gastos ya anotados podrían coincidir.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "ver_f29",
    description: "IVA y F29 de un año: por mes ventas netas, compras netas, IVA a pagar, PPM, total, vencimiento y si ya está pagado. Opcional: mes.",
    input_schema: {
      type: "object",
      properties: { anio: { type: "number" }, mes: { type: "number" } },
      required: ["anio"],
    },
  },
  {
    name: "listar_categorias_cobro",
    description: "Categorías de ingreso para registrar un cobro de cliente en una cotización.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "ver_lista_compras",
    description: "Ítems de la lista de compras (negocio o personal) con su estado y precio de referencia. Opcional: texto para filtrar.",
    input_schema: {
      type: "object",
      properties: { ambito: { type: "string", enum: ["negocio", "personal"] }, texto: { type: "string" } },
      required: ["ambito"],
    },
  },
  {
    name: "buscar_movimientos",
    description: "Últimos ingresos y egresos anotados (negocio o personales), filtrando por texto del concepto. Hasta 15.",
    input_schema: {
      type: "object",
      properties: { texto: { type: "string" }, ambito: { type: "string", enum: ["negocio", "personal"] } },
    },
  },
  {
    name: "proponer_accion",
    description:
      "Propone una acción para que el dueño la confirme con un «sí». NO la ejecuta. Un nuevo propuesta reemplaza a la anterior. Después de llamarla, muestra el resumen que devuelve y pregunta si confirma.",
    input_schema: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: TIPOS_ACCION },
        datos: {
          type: "object",
          description:
            "estado_cotizacion {cotizacionId, estado}; " +
            "editar_cotizacion {cotizacionId, cabecera?: {titulo, descripcion, clienteId (o null), documento, plazo, validezDias, fecha, margenPct, manoDeObraPct, manoDeObraManual, anticipoPct, ivaPct}, itemsAgregar?: [{material, cantidad, valorUnitario, mueble?, detalle?, proveedorId?, unidad?, esFlete?}], itemsModificar?: [{itemId, material?, mueble?, detalle?, unidad?, cantidad?, valorUnitario?, proveedorId?, comprado?, precioPagado? (con IVA salvo precioEsNeto true), precioEsNeto?, proveedorCompraId? (dónde se compró), fechaCompra?, tipoPago?, compraConFactura? (true factura / false boleta), nota?}], itemsQuitar?: [itemId]} — incluye solo lo que cambia; " +
            "fechas_etapas {cotizacionId, enviada?, aceptada?, terminada?, entregada? (AAAA-MM-DD)}; " +
            "registrar_cobro {cotizacionId, tipo: anticipo|saldo|total|otro, montoConIva, fecha, tipoPago, categoriaId (de listar_categorias_cobro), cuentaId?, documentoRef?}; " +
            "cliente_guardar {clienteId? (si ya existe), nombre, razonSocial, giro, contacto, rut, telefono, direccion, comuna, ciudad, email — solo lo que cambia}; " +
            "lista_compras_estado {itemId, estado: necesidad|investigando|decidido|descartado}; " +
            "gasto_o_ingreso_negocio {tipo, fecha, concepto, montoPagado (con IVA), documento: factura|boleta|sin_documento, categoriaId (de negocio), tipoPago, proveedorOCliente?, cotizacionId o esTaller: true (los egresos necesitan uno), cuentaId?}; " +
            "adjunto_a_cotizacion {adjuntoId, cotizacionId, destino: imagen_isometrica|imagen_ambientacion, pie? (pie de foto de las imágenes)}; " +
            "resolver_aviso {avisoId, accion: descartar | personal {fecha, concepto, categoriaId, cuentaId, cuotas?, valorCuota?} | negocio {fecha, concepto, categoriaId, cuentaId, documento, cotizacionId o esTaller} | ya_anotado {movimientoId, cuentaId} | entre_cuentas {fecha, origenId, destinoId, categoriaId?} | cobro {fecha, cotizacionId, tipo, categoriaId, cuentaId}}; " +
            "compra_registrar {fecha, proveedorId? (de listar_proveedores) o proveedorNombre?, documento: factura|boleta|sin_documento, numeroDocumento?, tipoPago, cuentaId? (con qué cuenta se pagó), nota?, lineas: [{descripcion, unidad?, cantidad, totalConIva (lo que costó ESA línea completa, con IVA), destinos: [{tipo: cotizacion|inventario|taller, cotizacionId?, cantidad}]}]} — registra la factura o boleta ENTERA; cada línea se reparte por cantidad entre trabajos, inventario (lo que sobra) o taller; las cantidades de los destinos deben sumar la de la línea; " +
            "compra_editar {compraId, fecha?, cuentaId? (o null)}; compra_anular {compraId}; " +
            "inventario_usar {itemId (de ver_inventario), cotizacionId, cantidad}; inventario_descartar {itemId}; " +
            "movimiento_editar {movimientoId (de buscar_movimientos), fecha?, concepto?, valorPagado? (con IVA; si es factura del negocio la app guarda el neto), categoriaId?, cuentaId? (o null para quitarla), cotizacionId? o esTaller?, documento?: factura|boleta|sin_documento, tipoPago?}; movimiento_eliminar {movimientoId}; " +
            "varias {acciones: [{tipo, datos}, ...]} — úsala SIEMPRE que el dueño pida varias cosas a la vez: una sola propuesta, una sola confirmación, y se ejecutan todas; " +
            "pagar_f29 {anio, mes, fechaPago, monto, nota?}; " +
            "lista_compras {nombre, ambito: negocio|personal, categoria?, necesidad?}; " +
            "gasto_o_ingreso_personal {tipo: ingreso|egreso, fecha AAAA-MM-DD, concepto, valor (pesos, número), categoriaId, tipoPago: efectivo|transferencia|tarjeta|cheque, cuentaId?}; " +
            "transferencia_entre_cuentas {fecha, monto, origenId, destinoId, concepto?} (plata entre sus propias cuentas, incluido pagar una tarjeta o línea; ids con listar_cuentas); " +
            "recordatorio_nuevo {texto, fecha AAAA-MM-DD, hora HH:MM en hora de Chile}; recordatorio_cancelar {recordatorioId}; " +
            "borrador_cotizacion {clienteId?, titulo, descripcion}; tarea_nueva {texto, fechaLimite? AAAA-MM-DD}; tarea_estado {tareaId, estado: pendiente|en_proceso|hecha|cancelada}.",
        },
      },
      required: ["tipo", "datos"],
    },
  },
];

const sinTildes = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ.]/g, "");
// Todas las palabras de la búsqueda (de 3 letras o más) tienen que aparecer, sin importar tildes ni mayúsculas.
function coincide(texto: string, busqueda: string) {
  const palabras = sinTildes(busqueda).split(/\s+/).filter((p) => p.length >= 3);
  const base = sinTildes(texto);
  return palabras.length > 0 && palabras.every((p) => base.includes(p));
}

export async function ejecutarHerramienta(
  nombre: string,
  input: Record<string, unknown>,
  ctx: { conversacionId: string },
): Promise<unknown> {
  switch (nombre) {
    case "buscar_cotizaciones": {
      const t = String(input.texto ?? "").trim();
      // "23" o "COT-2026-023" también valen como número.
      const numero = /^\d{1,3}$/.test(t) ? `-${t.padStart(3, "0")}` : null;
      const filas = await db
        .select({
          id: cotizaciones.id,
          numero: cotizaciones.numero,
          titulo: cotizaciones.titulo,
          estado: cotizaciones.estado,
          cliente: clientes.nombre,
          ciudad: clientes.ciudad,
          comuna: clientes.comuna,
          descripcion: cotizaciones.descripcion,
        })
        .from(cotizaciones)
        .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
        .orderBy(desc(cotizaciones.anio), desc(cotizaciones.correlativo));
      return filas
        .filter((f) =>
          numero
            ? f.numero.endsWith(numero)
            : coincide(`${f.numero} ${f.titulo} ${f.descripcion} ${f.cliente ?? ""} ${f.ciudad ?? ""} ${f.comuna ?? ""}`, t),
        )
        .slice(0, lista())
        .map((f) => ({ ...f, descripcion: f.descripcion.slice(0, 120), ciudad: f.ciudad || f.comuna }));
    }
    case "listar_cotizaciones": {
      const todas = await listarCotizaciones(input.estado ? { estado: input.estado as never } : undefined);
      return todas.slice(0, 15).map((c) => ({
        id: c.id,
        numero: c.numero,
        titulo: c.titulo,
        estado: c.estado,
        cliente: c.clienteNombre,
        ciudad: c.clienteCiudad || c.clienteComuna,
        totalConIva: Math.round(c.resultado.total),
      }));
    }
    case "buscar_clientes": {
      const t = String(input.texto ?? "");
      const todos = await db
        .select({ id: clientes.id, nombre: clientes.nombre, razonSocial: clientes.razonSocial, rut: clientes.rut, ciudad: clientes.ciudad, comuna: clientes.comuna })
        .from(clientes)
        .orderBy(asc(clientes.nombre));
      return todos
        .filter((c) => coincide(`${c.nombre} ${c.razonSocial ?? ""} ${c.rut ?? ""} ${c.ciudad ?? ""} ${c.comuna ?? ""}`, t))
        .slice(0, lista())
        .map(({ razonSocial: _r, ...c }) => c);
    }
    case "listar_categorias": {
      const tipo = input.tipo === "ingreso" ? "ingreso" : "egreso";
      const cats =
        input.ambito === "personal"
          ? (await listarCategoriasPersonales()).filter((c) => c.tipo === tipo)
          : await listarCategoriasMovimiento(tipo);
      return cats.map((c) => ({ id: c.id, nombre: c.nombre.replace(/^personal:\s*/i, "") }));
    }
    case "listar_cuentas":
      return (await listarCuentasPersonales()).map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo }));
    case "listar_recordatorios": {
      const filas = await db
        .select()
        .from(asistenteRecordatorios)
        .where(eq(asistenteRecordatorios.estado, "pendiente"))
        .orderBy(asc(asistenteRecordatorios.cuando));
      return filas.map((r) => ({
        recordatorioId: r.id,
        texto: r.texto,
        cuando: r.cuando.toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "full", timeStyle: "short" }),
      }));
    }
    case "listar_tareas":
      return db
        .select({ id: asistenteTareas.id, texto: asistenteTareas.texto, estado: asistenteTareas.estado, fechaLimite: asistenteTareas.fechaLimite })
        .from(asistenteTareas)
        .where(inArray(asistenteTareas.estado, ["pendiente", "en_proceso"]))
        .orderBy(asc(asistenteTareas.fechaLimite), asc(asistenteTareas.createdAt));
    case "ver_cotizacion": {
      const cot = await obtenerCotizacion(String(input.cotizacionId));
      if (!cot) return { error: "No encontré esa cotización." };
      const r = calcularCotizacion(itemsParaCalculo(cot.items), reglasDe(cot));
      const cobros = await listarCobros(cot.id);
      const provs = new Map((await db.select().from(proveedores)).map((p) => [p.id, p.nombre]));
      return {
        id: cot.id,
        numero: cot.numero,
        titulo: cot.titulo,
        estado: cot.estado,
        cliente: cot.cliente
          ? { id: cot.cliente.id, nombre: cot.cliente.nombre, ciudad: cot.cliente.ciudad || cot.cliente.comuna, rut: cot.cliente.rut }
          : null,
        descripcion: cot.descripcion,
        documento: cot.documento,
        plazo: cot.plazo,
        reglas: {
          margenPct: Number(cot.margenPct),
          manoDeObraPct: Number(cot.manoDeObraPct),
          manoDeObraManual: cot.manoDeObraManual,
          anticipoPct: Number(cot.anticipoPct),
          ivaPct: Number(cot.ivaPct),
        },
        totales: {
          neto: Math.round(r.neto),
          total: Math.round(r.total),
          anticipo: Math.round(r.anticipo),
          saldo: Math.round(r.saldo),
          costoMateriales: Math.round(r.costoMateriales + r.costoFlete),
          gananciaEstimada: Math.round(r.gananciaEstimada),
          gastadoReal: Math.round(r.gastadoReal),
        },
        cobrado: Math.round(cobros.cobradoTotal),
        fechas: Object.fromEntries(Object.entries(fechasDe(cot)).map(([k, v]) => [k, v ? fechaEnChile(v) : null])),
        materiales: cot.items.map((i) => ({
          itemId: i.id,
          tipo: i.esFlete ? "flete" : i.esOtro ? "otro ítem (cobrado tal cual, sin margen)" : "material",
          material: i.material,
          mueble: i.mueble,
          detalle: i.detalle,
          cantidad: Number(i.cantidad),
          unidad: i.unidad,
          valorUnitario: Number(i.valorUnitario),
          proveedorCotizado: i.proveedorId ? provs.get(i.proveedorId) : null,
          comprado: i.comprado,
          precioPagadoConIva: i.precioReal === null ? null : Number(i.precioReal),
          dondeSeCompro: i.proveedorCompraId ? provs.get(i.proveedorCompraId) : null,
          documentoCompra: i.compraConFactura === null ? null : i.compraConFactura ? "factura" : "boleta",
          materialRealUsado: i.materialReal,
          cantidadReal: i.cantidadReal === null ? null : Number(i.cantidadReal),
          notaReal: i.notaReal,
        })),
        gastosNoCotizados: cot.extras.map((e) => ({
          extraId: e.id,
          descripcion: e.descripcion,
          precioPagadoConIva: Number(e.precioReal),
          dondeSeCompro: e.proveedorCompraId ? provs.get(e.proveedorCompraId) : null,
          fecha: e.fechaCompra,
          nota: e.nota,
        })),
        notasDeConstruccion: cot.notasObra,
      };
    }
    case "listar_proveedores":
      return (await db.select({ id: proveedores.id, nombre: proveedores.nombre }).from(proveedores).orderBy(asc(proveedores.nombre)));
    case "leer_adjunto": {
      const { fila, file } = await adjuntoComoFile(String(input.adjuntoId));
      const bytes = Buffer.from(await file.arrayBuffer());
      const nombre = fila.nombre.toLowerCase();
      const LIMITE = 14000;
      if (nombre.endsWith(".xlsx")) {
        const hojas = await leerXlsxPlano(bytes);
        let texto = "";
        for (const h of hojas.filter((x) => x.visible)) {
          const filas = h.filas.slice(0, 120).map((f) => f.join(" | "));
          texto += ["", `=== Hoja «${h.nombre}» (${h.filas.length} filas)`, ...filas, ""].join("\n");
        }
        return { archivo: fila.nombre, texto: texto.slice(0, LIMITE), cortado: texto.length > LIMITE };
      }
      if (nombre.endsWith(".csv") || fila.mime.startsWith("text/")) {
        const t = bytes.toString("utf8");
        return { archivo: fila.nombre, texto: t.slice(0, LIMITE), cortado: t.length > LIMITE };
      }
      if (nombre.endsWith(".pdf")) {
        const doc = await getDocumentProxy(new Uint8Array(bytes));
        let t = "";
        for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
          const c = await (await doc.getPage(n)).getTextContent();
          t += `\n--- página ${n}\n` + c.items.map((i) => ("str" in i ? i.str : "")).filter((x) => x.trim()).join(" · ");
        }
        return { archivo: fila.nombre, texto: t.slice(0, LIMITE), cortado: t.length > LIMITE };
      }
      return { error: "Solo sé leer Excel (.xlsx), CSV y PDF con texto." };
    }
    case "ver_imagen": {
      const { fila, file } = await adjuntoComoFile(String(input.adjuntoId));
      const tipos = ["image/jpeg", "image/png", "image/webp"];
      if (!tipos.includes(file.type)) return { error: "Ese archivo no es una imagen que pueda ver (JPG, PNG o WebP)." };
      if (file.size > 4.5 * 1024 * 1024) return { error: "La imagen pesa demasiado para verla. Pide una más chica." };
      return {
        __imagen: {
          mime: file.type as "image/jpeg",
          base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
          nota: `Imagen adjunta «${fila.nombre}».`,
        },
      };
    }
    case "ver_bandeja": {
      const { avisos } = await listarBandeja();
      return avisos.slice(0, 15).map((a) => ({
        avisoId: a.id,
        fecha: a.fecha,
        tipo: a.tipo,
        monto: a.monto,
        descripcion: a.descripcion,
        destino: a.destinoNombre,
        cuenta: a.cuentaNombre,
        cuentaId: a.cuentaId,
        destinoCuentaId: a.destinoCuentaId,
        esTraspasoEntreMisCuentas: a.esMio,
        gastosYaAnotadosQuePodrianCoincidir: a.yaAnotados,
        textoOriginal: a.tipo === "desconocido" ? a.extracto : undefined,
      }));
    }
    case "ver_f29": {
      const anio = Number(input.anio);
      const cfg = await obtenerConfiguracion();
      const meses = await ivaPorMes(anio);
      const salida = [];
      for (const m of meses) {
        if (input.mes && Number(input.mes) !== m.mes) continue;
        if (!input.mes && m.ventasNetas === 0 && m.comprasNetas === 0) continue;
        const pago = await obtenerPagoF29(anio, m.mes);
        salida.push({
          mes: m.mes,
          ventasNetas: Math.round(m.ventasNetas),
          comprasNetas: Math.round(m.comprasNetas),
          ivaAPagar: Math.round(m.ivaAPagar),
          remanenteQuePasaAlSiguiente: Math.round(m.remanenteSiguiente),
          ppm: Math.round(m.ppm),
          totalAPagar: Math.round(m.totalAPagar),
          vence: vencimientoF29(anio, m.mes, cfg.diaVencimientoF29),
          pagado: pago ? { fechaPago: pago.fechaPago, monto: Number(pago.monto) } : null,
        });
      }
      return salida;
    }
    case "listar_categorias_cobro":
      return (await listarCategoriasDeCobro()).map((c) => ({ id: c.id, nombre: c.nombre }));
    case "ver_lista_compras": {
      const items = await listarItems(input.ambito === "personal" ? "personal" : "negocio");
      const t = String(input.texto ?? "");
      return items
        .filter((i) => !t || coincide(`${i.nombre} ${i.categoria}`, t))
        .slice(0, 25)
        .map((i) => ({
          itemId: i.id,
          nombre: i.nombre,
          categoria: i.categoria,
          estado: i.estado,
          necesidad: i.necesidad,
          precioReferencia: i.referencia?.precio ?? null,
        }));
    }
    case "buscar_movimientos": {
      const filas = await db
        .select({
          id: movimientos.id,
          fecha: movimientos.fecha,
          tipo: movimientos.tipo,
          concepto: movimientos.concepto,
          valor: movimientos.valor,
          tipoDocumento: movimientos.tipoDocumento,
          ambito: movimientos.ambito,
        })
        .from(movimientos)
        .where(input.ambito ? eq(movimientos.ambito, input.ambito === "personal" ? "personal" : "negocio") : undefined)
        .orderBy(desc(movimientos.fecha), desc(movimientos.createdAt))
        .limit(300);
      const t = String(input.texto ?? "");
      return filas
        .filter((m) => !t || coincide(m.concepto, t))
        .slice(0, 15)
        .map((m) => ({ ...m, valor: Number(m.valor) }));
    }
    case "materiales_por_comprar": {
      const grupos = await comprasPendientes();
      return grupos.flatMap((g) =>
        g.filas.map((f) => ({
          cotizacion: f.numero,
          cotizacionId: f.cotizacionId,
          cliente: f.clienteNombre,
          material: f.item.material,
          detalle: f.item.detalle,
          cantidad: Number(f.item.cantidad),
          unidad: f.item.unidad,
          proveedorCotizado: g.proveedor,
        })),
      );
    }
    case "ver_compras": {
      if (input.compraId) {
        const c = await obtenerCompra(String(input.compraId));
        if (!c) return { error: "No encontré esa compra." };
        return {
          ...c.compra,
          totalConIva: Number(c.compra.totalConIva),
          lineas: c.lineas.map((l) => ({
            descripcion: l.descripcion,
            unidad: l.unidad,
            cantidad: Number(l.cantidad),
            totalConIva: Number(l.totalConIva),
            destinos: l.asignaciones.map((a) => ({ destino: a.destino, cotizacion: a.numero, cantidad: Number(a.cantidad), costoConIva: Number(a.costoConIva) })),
          })),
        };
      }
      return (await listarCompras()).slice(0, 15).map((c) => ({
        id: c.id,
        fecha: c.fecha,
        proveedor: c.proveedorNombre,
        documento: c.documento,
        numero: c.numeroDocumento,
        totalConIva: Number(c.totalConIva),
      }));
    }
    case "ver_inventario": {
      const t = String(input.texto ?? "");
      return (await listarInventario())
        .filter((i) => Number(i.cantidad) > 0 && (!t || coincide(i.descripcion, t)))
        .map((i) => ({
          itemId: i.id,
          material: i.descripcion,
          cantidad: Number(i.cantidad),
          unidad: i.unidad,
          costoUnitarioConIva: Math.round(Number(i.costoUnitarioConIva)),
          nota: i.nota,
        }));
    }
    case "proponer_accion": {
      const v = validarAccion(String(input.tipo), input.datos);
      if ("error" in v) return { error: v.error };
      let resumen: string;
      try {
        resumen = await describirAccion(v.tipo, v.datos);
      } catch (e) {
        return { error: e instanceof Error ? e.message : "No pude armar la propuesta." };
      }
      // Anotaciones simples (un gasto, un ingreso, un traspaso, un aviso del banco, una tarea...):
      // el dueño pidió que se hagan altiro, sin pedir confirmación; si algo quedó mal, se corrige después.
      const datosVarias = (v.datos as { acciones?: { tipo: string }[] }).acciones;
      const directa =
        ACCIONES_DIRECTAS.has(v.tipo) ||
        (v.tipo === "varias" && !!datosVarias?.length && datosVarias.every((a) => ACCIONES_DIRECTAS.has(a.tipo)));
      if (directa) {
        try {
          const resultado = await ejecutarAccion(v.tipo, v.datos);
          return {
            ok: true,
            hecho: true,
            loQueSeHizo: resumen,
            resultado,
            siguiente:
              "YA QUEDÓ HECHO (no hay que confirmar). Responde en una o dos líneas, empezando con «Ok, anoté…», diciendo monto, cuenta, descripción y categoría (o lo que corresponda). Si el dueño después dice que algo está mal, corrígelo con movimiento_editar o bórralo con movimiento_eliminar (búscalo con buscar_movimientos).",
          };
        } catch (e) {
          return { error: `No se pudo anotar: ${e instanceof Error ? e.message : "error desconocido"}. No quedó nada anotado.` };
        }
      }
      // Una propuesta nueva reemplaza a la anterior.
      await db
        .update(asistentePendientes)
        .set({ estado: "cancelada" })
        .where(and(eq(asistentePendientes.conversacionId, ctx.conversacionId), eq(asistentePendientes.estado, "pendiente")));
      await db.insert(asistentePendientes).values({ conversacionId: ctx.conversacionId, tipo: v.tipo, datos: v.datos, resumen });
      return { ok: true, resumenParaMostrar: resumen, siguiente: "Muestra este resumen y pregunta si confirma. No digas que ya está hecho." };
    }
    default:
      return { error: `La herramienta ${nombre} no existe.` };
  }
}
