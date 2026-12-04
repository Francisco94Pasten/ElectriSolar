// Base de datos de el negocio.
//
// Nace de la intranet de Sym Electromecanica (misma base tecnica, meses
// de uso real encima) pero con solo lo que este negocio necesita: sin
// catalogo con stock, sin ordenes de trabajo, sin embobinados. Las tablas
// de cotizaciones, costeo y compras por trabajo se agregan en la etapa
// siguiente.

import { sql } from "drizzle-orm";
import {
  pgSchema,
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  timestamp,
  jsonb,
  integer,
  numeric,
  primaryKey,
  date,
  serial,
  index,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Supabase Auth ya crea y administra auth.users — solo declaramos un stub
// para poder referenciarla desde profiles con una FK real (cascade on delete).
const authSchema = pgSchema("auth");
export const authUsers = authSchema.table("users", {
  id: uuid("id").primaryKey(),
});

// "administrador" > "oficina" > "taller" (jerarquia, ver lib/auth/dal.ts).
// Oficina es un nivel intermedio: ve casi todo lo que ve Administrador
// excepto reportes financieros, edicion/eliminacion de historicos, gastos
// fijos/creditos y gestion de usuarios. Taller es muy restringido: nunca
// ve precios (se filtra en el servicio, no solo en la UI), solo stock y
// el buscador/base de datos de equipos recepcionados.
export const rolEnum = pgEnum("rol", ["administrador", "oficina", "taller"]);

export const profiles = pgTable("profiles", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  nombre: text("nombre").notNull(),
  email: text("email").notNull(),
  rol: rolEnum("rol").notNull().default("oficina"),
  activo: boolean("activo").notNull().default(true),
  ultimoAcceso: timestamp("ultimo_acceso", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Registro de intentos de login (exitosos y fallidos) — usado para el
// bloqueo tras intentos fallidos requerido en el prompt.
export const intentosLogin = pgTable("intentos_login", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  ip: text("ip"),
  exitoso: boolean("exitoso").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Auditoria: quien hizo que, sobre que registro y cuando. "accion" y
// "entidad" son texto libre (no enum) porque cada fase agrega sus propias
// acciones (crear_ot, editar_precio, eliminar_producto, etc.) y no queremos
// una migracion de schema cada vez que se agrega un modulo nuevo.
export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").references(() => profiles.id, {
    onDelete: "set null",
  }),
  accion: text("accion").notNull(),
  entidad: text("entidad").notNull(),
  entidadId: text("entidad_id"),
  detalle: jsonb("detalle"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Fila unica de configuracion (id siempre = 1): las reglas de negocio que
// el brief pide poder editar sin tocar codigo. Los valores por defecto son
// los que el dueño usa hoy en la plantilla de Excel.
export const configuracionGeneral = pgTable("configuracion_general", {
  id: integer("id").primaryKey().default(1),
  // Margen sobre el costo de materiales CON IVA. 10% sobre bruto equivale
  // a ~31% sobre neto, porque el IVA de las compras con factura se
  // recupera como credito fiscal.
  margenMaterialesPct: numeric("margen_materiales_pct", { precision: 5, scale: 2 })
    .notNull()
    .default("10.00"),
  // Mano de obra como % del costo de materiales (100% = la misma cifra).
  manoDeObraPct: numeric("mano_de_obra_pct", { precision: 5, scale: 2 })
    .notNull()
    .default("100.00"),
  anticipoPct: numeric("anticipo_pct", { precision: 5, scale: 2 }).notNull().default("50.00"),
  validezDias: integer("validez_dias").notNull().default(15),
  ivaPct: numeric("iva_pct", { precision: 5, scale: 2 }).notNull().default("19.00"),
  // Pago provisional mensual del regimen Pro Pyme.
  ppmPct: numeric("ppm_pct", { precision: 5, scale: 3 }).notNull().default("0.125"),
  // Dia del mes en que vence el F29.
  diaVencimientoF29: integer("dia_vencimiento_f29").notNull().default(20),
  // Numero con que arranca la primera cotizacion cargada en la app (las
  // anteriores viven en los Excel). Despues manda el maximo ya guardado.
  cotizacionCorrelativoInicial: integer("cotizacion_correlativo_inicial")
    .notNull()
    .default(27),
  // Agentes con IA: el gasto en la API de Claude se cobra en dolares. Aca se
  // guarda el valor del dolar para mostrarlo en pesos y el tope mensual con
  // que los agentes se detienen solos (en dolares).
  usdClp: integer("usd_clp").notNull().default(950),
  agenteTopeMensualUsd: numeric("agente_tope_mensual_usd", { precision: 8, scale: 2 })
    .notNull()
    .default("20.00"),
  // Datos del emisor que salen impresos en la cotizacion. Los llena
  // el dueño desde Configuracion, no van escritos en el codigo.
  negocioNombre: text("negocio_nombre").notNull().default("Mi Negocio Eléctrico"),
  negocioRut: text("negocio_rut"),
  negocioGiro: text("negocio_giro"),
  negocioDireccion: text("negocio_direccion"),
  negocioFono: text("negocio_fono"),
  negocioCorreo: text("negocio_correo"),
  // Para el pie de la cotizacion.
  transferenciaBanco: text("transferencia_banco"),
  transferenciaTipoCuenta: text("transferencia_tipo_cuenta"),
  transferenciaNumero: text("transferencia_numero"),
  transferenciaTitular: text("transferencia_titular"),
  transferenciaRut: text("transferencia_rut"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Proveedores: solo lo minimo para poder referenciarlo desde productos.
// El CRUD completo (contacto, etc.) se construye en la Fase 2 junto con
// Compras/Entradas, pero la tabla existe desde ya.
export const proveedores = pgTable("proveedores", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  descuentoPct: numeric("descuento_pct", { precision: 5, scale: 2 }),
  contacto: text("contacto"),
  telefono: text("telefono"),
  direccion: text("direccion"),
  // RUT y correo: entran solos con la primera factura en XML que manda el
  // proveedor (el DTE los trae en el Encabezado). El RUT es ademas la
  // llave con la que se reconoce de quien es cada factura que llega.
  rut: text("rut"),
  correo: text("correo"),
  // Datos de transferencia: se muestran para corroborar antes de pagar
  // una factura (evitar transferir a una cuenta equivocada).
  banco: text("banco"),
  tipoCuenta: text("tipo_cuenta"),
  numeroCuenta: text("numero_cuenta"),
  titular: text("titular"),
  rutTitular: text("rut_titular"),
  activo: boolean("activo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const tipoMovimientoEnum = pgEnum("tipo_movimiento", [
  "ingreso",
  "egreso",
]);

// De donde nacio el movimiento. "cotizacion" es el cobro de un trabajo y
// "compra_trabajo" el material comprado para uno: los dos se generan solos
// desde su cotizacion, y el origen es lo que evita volver a anotarlos a
// mano (mismo principio que "gasto_fijo").
export const origenMovimientoEnum = pgEnum("origen_movimiento", [
  "manual",
  "gasto_fijo",
  "cotizacion",
  "compra_trabajo",
  // Factura o boleta completa repartida entre trabajos, inventario y taller.
  "compra",
]);

// Separa la plata del negocio de la personal. Es la linea que el brief
// pide no cruzar.
export const ambitoMovimientoEnum = pgEnum("ambito_movimiento", [
  "negocio",
  "personal",
]);

export const tipoPagoEnum = pgEnum("tipo_pago", [
  "efectivo",
  "transferencia",
  "tarjeta",
  "cheque",
]);

// Convencion de la contabilidad: con factura se anota el NETO (el IVA se
// recupera o se declara aparte); con boleta o sin documento se anota el
// total pagado. "nota_credito" resta, y hay que vigilarla: el formulario
// del SII no descuenta solas las notas de credito recibidas.
export const tipoDocumentoEnum = pgEnum("tipo_documento", [
  "factura",
  "boleta",
  "nota_credito",
  "sin_documento",
]);

// "pausado" = temporal, se puede reactivar. "finalizado" = permanente
// (tipico de un gasto indefinido que termino, ej. se dejo de arrendar).
// Ambos dejan de generar egresos; se distinguen solo para que el
// historial/reportes cuenten la razon real, no todo como "pausado".
export const duracionGastoFijoEnum = pgEnum("duracion_tipo", [
  "meses",
  "indefinido",
]);

export const estadoGastoFijoEnum = pgEnum("estado_gasto_fijo", [
  "activo",
  "pausado",
  "finalizado",
]);

export const categoriasMovimiento = pgTable("categorias_movimiento", {
  id: uuid("id").primaryKey().defaultRandom(),
  tipo: tipoMovimientoEnum("tipo").notNull(),
  nombre: text("nombre").notNull(),
  orden: integer("orden").notNull().default(0),
  activo: boolean("activo").notNull().default(true),
});

// Reemplaza las hojas INGRESOS/EGRESOS. El campo "origen" es lo que evita
// el doble registro cuando un movimiento nace de una factura de compra o
// de un gasto fijo — nunca se vuelve a anotar a mano.
export const movimientos = pgTable("movimientos", {
  id: uuid("id").primaryKey().defaultRandom(),
  tipo: tipoMovimientoEnum("tipo").notNull(),
  // Lo del negocio y lo personal viven en la misma tabla pero NUNCA se
  // mezclan: la contabilidad, el F29 y los reportes del negocio filtran
  // por ambito = "negocio". Un gasto personal no entra a la contabilidad
  // salvo que el dueño lo diga y sea compra con factura.
  ambito: ambitoMovimientoEnum("ambito").notNull().default("negocio"),
  fecha: date("fecha").notNull(),
  concepto: text("concepto").notNull(),
  // Texto libre para el proveedor o para una contraparte sin ficha.
  clienteProveedor: text("cliente_proveedor"),
  // El cliente de verdad, cuando lo hay: es lo que permite facturar y
  // saber cuanto se le ha vendido a cada uno.
  clienteId: uuid("cliente_id").references(() => clientes.id, { onDelete: "set null" }),
  categoriaMovimientoId: uuid("categoria_movimiento_id")
    .notNull()
    .references(() => categoriasMovimiento.id, { onDelete: "restrict" }),
  documento: text("documento"),
  tipoDocumento: tipoDocumentoEnum("tipo_documento").notNull().default("sin_documento"),
  valor: numeric("valor", { precision: 12, scale: 2 }).notNull(),
  tipoPago: tipoPagoEnum("tipo_pago").notNull(),
  origen: origenMovimientoEnum("origen").notNull().default("manual"),
  origenId: uuid("origen_id"),
  // Todo gasto del negocio va con un trabajo (cotizacion) o, si es del
  // taller (herramientas, instrumentos, mejoras), marcado como tal. Los
  // gastos fijos y los personales quedan fuera de esta regla.
  cotizacionId: uuid("cotizacion_id").references((): AnyPgColumn => cotizaciones.id, {
    onDelete: "set null",
  }),
  esTaller: boolean("es_taller").notNull().default(false),
  // Solo lo personal: de que cuenta propia salio o entro la plata (para los
  // saldos). Nulo = sin asignar.
  cuentaPersonalId: uuid("cuenta_personal_id").references((): AnyPgColumn => cuentasPersonales.id, {
    onDelete: "set null",
  }),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Detalle de cheques de un movimiento pagado/cobrado con tipoPago =
// "cheque" — monto y fecha por cheque (flexible, no se valida que la suma
// calce con el total del movimiento, a pedido del usuario). Reemplazo
// completo al editar, mismo patron que movimientoProductos.
export const movimientoCheques = pgTable("movimiento_cheques", {
  id: uuid("id").primaryKey().defaultRandom(),
  movimientoId: uuid("movimiento_id")
    .notNull()
    .references(() => movimientos.id, { onDelete: "cascade" }),
  fecha: date("fecha").notNull(),
  monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
  numeroCheque: text("numero_cheque"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Finanzas personales: cuentas propias (banco, efectivo...) y transferencias
// entre ellas. Una transferencia NO es ingreso ni gasto: vive aparte de
// "movimientos" para no tocar totales, presupuesto, reportes ni F29.
export const cuentasPersonales = pgTable("cuentas_personales", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  // Saldo con que arranca la cuenta en "saldoInicialFecha": el saldo actual
  // suma solo los movimientos desde esa fecha (sin fecha, todos).
  saldoInicial: numeric("saldo_inicial", { precision: 12, scale: 2 }).notNull().default("0"),
  saldoInicialFecha: date("saldo_inicial_fecha"),
  // "cuenta" (corriente, ahorro, efectivo), "tarjeta" (credito, su saldo es
  // deuda y se mueve por cuotas) o "linea" (linea de credito: saldo negativo
  // = lo usado). Corte, pago y cupo se editan desde la pantalla.
  tipo: text("tipo").notNull().default("cuenta"),
  diaCorte: integer("dia_corte"),
  diaPago: integer("dia_pago"),
  cupo: numeric("cupo", { precision: 12, scale: 2 }),
  // "personal" o "negocio" (MercadoPago se usa solo para el negocio): sus
  // movimientos nuevos nacen con ese ambito.
  ambito: text("ambito").notNull().default("personal"),
  // Ultimos digitos o numero con que el banco nombra la cuenta o tarjeta en
  // sus avisos; varios separados por coma. Sirve para reconocerla en la bandeja.
  identificador: text("identificador"),
  orden: integer("orden").notNull().default(0),
  activo: boolean("activo").notNull().default(true),
});

// Avisos del banco (notificaciones del celular y correos) que esperan que
// el dueño los confirme. Nada entra a la contabilidad sin confirmar.
export const bandejaBancaria = pgTable(
  "bandeja_bancaria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // De donde llego: falabella_push, bancoestado_correo, falabella_correo, mercadopago_push...
    fuente: text("fuente").notNull(),
    // Evita registrar dos veces el mismo aviso (id del correo o hash del texto).
    claveUnica: text("clave_unica").notNull(),
    // compra | transferencia_enviada | abono | desconocido
    tipo: text("tipo").notNull(),
    fecha: date("fecha").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }),
    // Comercio (compras) o destinatario/remitente.
    descripcion: text("descripcion"),
    cuentaRef: text("cuenta_ref"),
    destinoRef: text("destino_ref"),
    destinoNombre: text("destino_nombre"),
    destinoRut: text("destino_rut"),
    destinoBanco: text("destino_banco"),
    comentario: text("comentario"),
    // Solo el fragmento del aviso, nunca el correo completo.
    extracto: text("extracto").notNull(),
    // pendiente | confirmado | descartado | no_entendido
    estado: text("estado").notNull().default("pendiente"),
    nota: text("nota"),
    resueltoEn: timestamp("resuelto_en", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("bandeja_bancaria_clave_uq").on(t.claveUnica), index("bandeja_bancaria_estado_idx").on(t.estado)],
);

export const categoriasTransferencia = pgTable("categorias_transferencia", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  orden: integer("orden").notNull().default(0),
  activo: boolean("activo").notNull().default(true),
});

export const transferenciasPersonales = pgTable("transferencias_personales", {
  id: uuid("id").primaryKey().defaultRandom(),
  fecha: date("fecha").notNull(),
  concepto: text("concepto"),
  cuentaOrigenId: uuid("cuenta_origen_id")
    .notNull()
    .references(() => cuentasPersonales.id, { onDelete: "restrict" }),
  cuentaDestinoId: uuid("cuenta_destino_id")
    .notNull()
    .references(() => cuentasPersonales.id, { onDelete: "restrict" }),
  categoriaId: uuid("categoria_id").references(() => categoriasTransferencia.id, {
    onDelete: "set null",
  }),
  monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Cuotas de una compra con tarjeta de credito. Se guardan con su fecha de
// pago ya calculada: cambiar el corte o el pago de la tarjeta solo afecta a
// las compras nuevas.
export const cuotasTarjeta = pgTable(
  "cuotas_tarjeta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    movimientoId: uuid("movimiento_id")
      .notNull()
      .references(() => movimientos.id, { onDelete: "cascade" }),
    cuentaId: uuid("cuenta_id")
      .notNull()
      .references(() => cuentasPersonales.id, { onDelete: "restrict" }),
    numero: integer("numero").notNull(),
    totalCuotas: integer("total_cuotas").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    fechaPago: date("fecha_pago").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("cuotas_tarjeta_movimiento_idx").on(t.movimientoId), index("cuotas_tarjeta_cuenta_idx").on(t.cuentaId, t.fechaPago)],
);

// El admin puede editar/pausar/eliminar en cualquier momento; el
// historial de movimientos ya generados no se altera retroactivamente.
export const gastosFijos = pgTable("gastos_fijos", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  categoriaMovimientoId: uuid("categoria_movimiento_id")
    .notNull()
    .references(() => categoriasMovimiento.id, { onDelete: "restrict" }),
  montoMensual: numeric("monto_mensual", { precision: 12, scale: 2 }).notNull(),
  fechaInicio: date("fecha_inicio").notNull(),
  duracionTipo: duracionGastoFijoEnum("duracion_tipo")
    .notNull()
    .default("indefinido"),
  duracionMeses: integer("duracion_meses"),
  estado: estadoGastoFijoEnum("estado").notNull().default("activo"),
  // Los gastos fijos personales (arriendo, cuentas) viven aparte de los del
  // negocio: el egreso que generan nace con este mismo ambito.
  ambito: ambitoMovimientoEnum("ambito").notNull().default("negocio"),
  // Solo personales: cuenta con que se suele pagar y si se anota solo cada
  // mes (tarjetas) o hay que pagarlo a mano eligiendo cuenta (creditos).
  cuentaPersonalId: uuid("cuenta_personal_id").references(() => cuentasPersonales.id, {
    onDelete: "set null",
  }),
  automatico: boolean("automatico").notNull().default(false),
  // "CLP" o "UF". En UF la cuota esta en montoUf y montoMensual guarda solo
  // una estimacion en pesos; el monto real se calcula al pagar con la UF del dia.
  // Dia del mes en que vence o se paga (1-31). Solo personales.
  diaVencimiento: integer("dia_vencimiento"),
  moneda: text("moneda").notNull().default("CLP"),
  montoUf: numeric("monto_uf", { precision: 12, scale: 4 }),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// "nombre" sirve para persona natural o empresa por igual; "razonSocial"
// y "giro" solo aplican cuando el cliente es una empresa (quedan vacios
// para personas naturales). "contacto" es la persona puntual con la que
// nos comunicamos dentro de esa empresa — distinta de razonSocial, igual
// que "contacto" ya distingue eso en proveedores.
export const clientes = pgTable("clientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  razonSocial: text("razon_social"),
  giro: text("giro"),
  contacto: text("contacto"),
  rut: text("rut"),
  telefono: text("telefono"),
  direccion: text("direccion"),
  // Obligatorias para emitir una factura electronica en Chile.
  comuna: text("comuna"),
  ciudad: text("ciudad"),
  email: text("email"),
  // Para clientes grandes que tienen varias sedes o programas (la
  // Corporacion Opcion factura por programa, no por institucion).
  programa: text("programa"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Notificaciones dentro de la plataforma (la campanita del encabezado).
// Se guarda una fila POR DESTINATARIO — asi cada uno marca como leida su
// propia copia sin pisar la del resto, y el conteo de no leidas es una
// sola consulta por usuario.
//
// El ruteo por rol vive en lib/services/notificaciones.ts, no aca:
// Administrador recibe todas; Oficina recibe lo que emite Taller
// (diagnosticado/listo); Taller recibe lo que emite Oficina (nueva
// recepcion/aprobado). Decidido con el usuario el 2026-09-30.
export const tipoNotificacionEnum = pgEnum("tipo_notificacion", [
  // Recordatorio de un pago que vence (arriendo, internet, una cuota).
  // No se marca leido al abrir la campanita: queda hasta que se confirma
  // el pago.
  "pago",
  // Se acerca el vencimiento del F29 (dia 20 por defecto).
  "f29",
  // Una cotizacion esta por vencer sin respuesta del cliente.
  "cotizacion_por_vencer",
  // Falta comprar material de un trabajo ya aceptado.
  "compra_pendiente",
]);

export const notificaciones = pgTable("notificaciones", {
  id: uuid("id").primaryKey().defaultRandom(),
  // A quien le llega.
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  tipo: tipoNotificacionEnum("tipo").notNull(),
  titulo: text("titulo").notNull(),
  detalle: text("detalle"),
  // A donde lleva el click (ruta interna, ej. /cotizaciones/<id>).
  url: text("url"),
  leidaEn: timestamp("leida_en", { withTimezone: true }),
  // Los avisos de pago se quedan hasta que se marcan uno por uno; el
  // resto se da por leido con solo abrir la campanita.
  requiereConfirmacion: boolean("requiere_confirmacion").notNull().default(false),
  // Identifica el hecho que origina el aviso ("cheque:<id>",
  // "gasto-fijo:<id>:2026-10") para no repetirlo cada vez que corre el
  // cron.
  clave: text("clave"),
  // Quien la provoco (para no notificarle su propia accion).
  emitidaPor: uuid("emitida_por").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Documento tributario de la cotizacion. "no_aplica" es para quien no pide
// ni factura ni boleta: se cobra sin IVA. "boleta" lleva el IVA incluido en
// el precio; queda igual que factura en los montos hasta que el contador
// confirme otra regla (ver CONTEXTO.md).
export const documentoCotizacionEnum = pgEnum("documento_cotizacion", [
  "factura",
  "boleta",
  "no_aplica",
]);

export const estadoCotizacionEnum = pgEnum("estado_cotizacion", [
  "borrador",
  "enviada",
  "aceptada",
  "rechazada",
  // Despues de aceptada: el trabajo esta listo / ya se le entrego al cliente.
  "terminada",
  "entregada",
]);

// Una cotizacion guarda una COPIA de las reglas con que se calculo (margen,
// mano de obra, IVA, anticipo): cambiar Configuracion despues no mueve el
// precio de una cotizacion ya enviada.
export const cotizaciones = pgTable(
  "cotizaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // AK-AAAA-NNN
    numero: text("numero").notNull(),
    anio: integer("anio").notNull(),
    correlativo: integer("correlativo").notNull(),
    fecha: date("fecha").notNull(),
    validezDias: integer("validez_dias").notNull().default(15),
    clienteId: uuid("cliente_id").references(() => clientes.id, { onDelete: "set null" }),
    // Nombre corto del trabajo ("Cocina Italo"); solo para uso interno y el listado.
    titulo: text("titulo").notNull().default(""),
    descripcion: text("descripcion").notNull().default(""),
    documento: documentoCotizacionEnum("documento").notNull().default("factura"),
    margenPct: numeric("margen_pct", { precision: 5, scale: 2 }).notNull(),
    manoDeObraPct: numeric("mano_de_obra_pct", { precision: 5, scale: 2 }).notNull(),
    // Si tiene valor, reemplaza al porcentaje.
    manoDeObraManual: numeric("mano_de_obra_manual", { precision: 12, scale: 2 }),
    // Hay trabajos sin mano de obra o sin materiales que cobrar (por ejemplo, el cliente
    // pone los materiales): en false esa línea no se cobra ni sale en el PDF.
    incluyeMateriales: boolean("incluye_materiales").notNull().default(true),
    incluyeManoDeObra: boolean("incluye_mano_de_obra").notNull().default(true),
    anticipoPct: numeric("anticipo_pct", { precision: 5, scale: 2 }).notNull(),
    ivaPct: numeric("iva_pct", { precision: 5, scale: 2 }).notNull(),
    // Valor por defecto 15 mm, pero se cambia por cotizacion.
    melamina: text("melamina"),
    espesorMelaminaMm: integer("espesor_melamina_mm").notNull().default(15),
    plazo: text("plazo"),
    // Rutas dentro del bucket privado "cotizacion-imagenes": las dos
    // imagenes de la pagina "Diseño propuesto" del PDF.
    imagenIsometrica: text("imagen_isometrica"),
    imagenAmbientacion: text("imagen_ambientacion"),
    estado: estadoCotizacionEnum("estado").notNull().default("borrador"),
    // Cuando se llego a cada etapa (para medir cuanto se demora cada paso).
    enviadaEn: timestamp("enviada_en", { withTimezone: true }),
    aceptadaEn: timestamp("aceptada_en", { withTimezone: true }),
    terminadaEn: timestamp("terminada_en", { withTimezone: true }),
    entregadaEn: timestamp("entregada_en", { withTimezone: true }),
    // Cambios de construcción durante la obra (internos): lo que se hizo distinto
    // a lo pensado aunque para el cliente sea el mismo producto.
    notasObra: text("notas_obra"),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cotizaciones_numero_uq").on(t.numero),
    uniqueIndex("cotizaciones_anio_correlativo_uq").on(t.anio, t.correlativo),
  ],
);

// Hojas "Costeo" y "Compras" del Excel en una sola tabla: lo presupuestado
// (cantidad x valor unitario) y lo realmente comprado (comprado + precioReal)
// viven en la misma fila.
export const cotizacionItems = pgTable(
  "cotizacion_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cotizacionId: uuid("cotizacion_id")
      .notNull()
      .references(() => cotizaciones.id, { onDelete: "cascade" }),
    orden: integer("orden").notNull().default(0),
    mueble: text("mueble"),
    material: text("material").notNull(),
    detalle: text("detalle"),
    proveedorId: uuid("proveedor_id").references(() => proveedores.id, { onDelete: "set null" }),
    unidad: text("unidad"),
    cantidad: numeric("cantidad", { precision: 12, scale: 3 }).notNull().default("0"),
    valorUnitario: numeric("valor_unitario", { precision: 12, scale: 2 }).notNull().default("0"),
    // El flete se cobra a costo y no entra a la base de la mano de obra.
    esFlete: boolean("es_flete").notNull().default(false),
    // Otro ítem cobrado al cliente tal cual (cantidad × valor unitario): sin margen y
    // fuera de la base de la mano de obra. Sale como línea propia en el PDF.
    esOtro: boolean("es_otro").notNull().default(false),
    comprado: boolean("comprado").notNull().default(false),
    // Cuando se compro y como se pago: es lo que se anota en el egreso.
    fechaCompra: date("fecha_compra"),
    tipoPago: tipoPagoEnum("tipo_pago"),
    precioReal: numeric("precio_real", { precision: 12, scale: 2 }),
    // Siempre se guarda CON IVA; esto solo recuerda si la persona lo anoto neto
    // (para mostrarlo igual que lo escribio).
    precioRealEsNeto: boolean("precio_real_es_neto").notNull().default(false),
    // Donde se compro finalmente (puede ser distinto del proveedor cotizado).
    proveedorCompraId: uuid("proveedor_compra_id").references(() => proveedores.id, { onDelete: "set null" }),
    // Cuenta (mía) con que se pagó: el egreso de la compra nace asignado a ella.
    cuentaPagoId: uuid("cuenta_pago_id").references((): AnyPgColumn => cuentasPersonales.id, { onDelete: "set null" }),
    // Si lo comprado tuvo factura (IVA recuperable) o boleta (no).
    compraConFactura: boolean("compra_con_factura"),
    nota: text("nota"),
    // Lo que de verdad se usó en la obra, si difiere de lo cotizado (el cliente
    // solo ve lo cotizado): otro material, otra cantidad y por qué.
    materialReal: text("material_real"),
    cantidadReal: numeric("cantidad_real", { precision: 12, scale: 3 }),
    notaReal: text("nota_real"),
  },
  (t) => [index("cotizacion_items_cotizacion_idx").on(t.cotizacionId)],
);

// Gastos que aparecieron durante la obra y no estaban cotizados (tornillos,
// una plancha de más, flete...). Cuentan como gasto real y se anotan solos como
// egreso del trabajo, igual que las compras de los materiales.
export const cotizacionExtras = pgTable(
  "cotizacion_extras",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cotizacionId: uuid("cotizacion_id")
      .notNull()
      .references(() => cotizaciones.id, { onDelete: "cascade" }),
    descripcion: text("descripcion").notNull(),
    proveedorCompraId: uuid("proveedor_compra_id").references(() => proveedores.id, { onDelete: "set null" }),
    // Cuenta (mía) con que se pagó: el egreso de la compra nace asignado a ella.
    cuentaPagoId: uuid("cuenta_pago_id").references((): AnyPgColumn => cuentasPersonales.id, { onDelete: "set null" }),
    fechaCompra: date("fecha_compra"),
    tipoPago: tipoPagoEnum("tipo_pago"),
    // Siempre CON IVA, como en los materiales.
    precioReal: numeric("precio_real", { precision: 12, scale: 2 }).notNull(),
    precioRealEsNeto: boolean("precio_real_es_neto").notNull().default(false),
    compraConFactura: boolean("compra_con_factura"),
    nota: text("nota"),
    // Si viene de una compra completa ("compra") o del inventario ("inventario"),
    // su egreso ya existe (o se pagó antes): la sincronización no lo vuelve a crear.
    origen: text("origen"),
    origenId: uuid("origen_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cotizacion_extras_cotizacion_idx").on(t.cotizacionId)],
);

// Compra completa: la factura o boleta tal como se pagó. Su plata se anota por
// documento (IVA completo); el costo de cada trabajo sale de lo que se le asigna.
export const compras = pgTable(
  "compras",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fecha: date("fecha").notNull(),
    proveedorId: uuid("proveedor_id").references(() => proveedores.id, { onDelete: "set null" }),
    proveedorNombre: text("proveedor_nombre"),
    documento: text("documento").notNull().default("sin_documento"),
    numeroDocumento: text("numero_documento"),
    totalConIva: numeric("total_con_iva", { precision: 12, scale: 2 }).notNull(),
    tipoPago: tipoPagoEnum("tipo_pago").notNull().default("transferencia"),
    cuentaPagoId: uuid("cuenta_pago_id").references((): AnyPgColumn => cuentasPersonales.id, { onDelete: "set null" }),
    nota: text("nota"),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("compras_fecha_idx").on(t.fecha)],
);

export const compraLineas = pgTable(
  "compra_lineas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    compraId: uuid("compra_id")
      .notNull()
      .references(() => compras.id, { onDelete: "cascade" }),
    orden: integer("orden").notNull().default(0),
    descripcion: text("descripcion").notNull(),
    unidad: text("unidad"),
    cantidad: numeric("cantidad", { precision: 12, scale: 3 }).notNull(),
    // Lo que costó la línea completa, con IVA.
    totalConIva: numeric("total_con_iva", { precision: 12, scale: 2 }).notNull(),
  },
  (t) => [index("compra_lineas_compra_idx").on(t.compraId)],
);

// A dónde fue cada parte de una línea: un trabajo, el inventario (remanente) o el taller.
export const compraAsignaciones = pgTable(
  "compra_asignaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lineaId: uuid("linea_id")
      .notNull()
      .references(() => compraLineas.id, { onDelete: "cascade" }),
    destino: text("destino").notNull(), // cotizacion | inventario | taller
    cotizacionId: uuid("cotizacion_id").references(() => cotizaciones.id, { onDelete: "set null" }),
    cantidad: numeric("cantidad", { precision: 12, scale: 3 }).notNull(),
    // Parte proporcional del costo de la línea, con IVA.
    costoConIva: numeric("costo_con_iva", { precision: 12, scale: 2 }).notNull(),
  },
  (t) => [index("compra_asignaciones_linea_idx").on(t.lineaId)],
);

// Lo que sobró de una compra y sirve para próximos proyectos.
export const inventarioItems = pgTable("inventario_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  descripcion: text("descripcion").notNull(),
  unidad: text("unidad"),
  cantidadInicial: numeric("cantidad_inicial", { precision: 12, scale: 3 }).notNull(),
  cantidad: numeric("cantidad", { precision: 12, scale: 3 }).notNull(),
  // Costo por unidad, con IVA (lo que costó cuando se compró).
  costoUnitarioConIva: numeric("costo_unitario_con_iva", { precision: 14, scale: 4 }).notNull(),
  compraId: uuid("compra_id").references(() => compras.id, { onDelete: "set null" }),
  nota: text("nota"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Pago del F29 de un mes ya declarado y pagado. Sin esto el F29 de la app
// siempre se veria "por pagar": aca queda cuando se pago y cuanto fue de
// verdad (puede diferir del calculo de referencia).
export const f29Pagos = pgTable(
  "f29_pagos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anio: integer("anio").notNull(),
    mes: integer("mes").notNull(),
    fechaPago: date("fecha_pago").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    nota: text("nota"),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("f29_pagos_anio_mes_uq").on(t.anio, t.mes)],
);

// Presupuesto mensual de una categoria personal. Cada fila vale desde el
// mes indicado hasta que otra fila mas nueva de la misma categoria la
// reemplace: cambiar el presupuesto de hoy no reescribe los meses pasados.
export const presupuestoPersonal = pgTable(
  "presupuesto_personal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoriaMovimientoId: uuid("categoria_movimiento_id")
      .notNull()
      .references(() => categoriasMovimiento.id, { onDelete: "cascade" }),
    // Primer dia del mes desde el que rige.
    desde: date("desde").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("presupuesto_personal_categoria_desde_uq").on(t.categoriaMovimientoId, t.desde)],
);

// Calendario de publicaciones de redes sociales (Instagram, Facebook, etc.).
// Cada publicacion puede venir de un trabajo terminado (cotizacion). Las
// imagenes viven en el bucket privado "publicaciones-imagenes" y aca solo
// se guarda su ruta.
export const estadoPublicacionEnum = pgEnum("estado_publicacion", [
  "idea",
  "borrador",
  "programada",
  "publicada",
]);

export const publicaciones = pgTable("publicaciones", {
  id: uuid("id").primaryKey().defaultRandom(),
  titulo: text("titulo").notNull(),
  texto: text("texto").notNull().default(""),
  hashtags: text("hashtags"),
  redes: text("redes").array().notNull().default(sql`'{}'::text[]`),
  estado: estadoPublicacionEnum("estado").notNull().default("borrador"),
  // Fecha y hora en que se quiere publicar (hora de Chile, sin zona horaria:
  // "HH:MM"). Se guardan separadas para no mezclar zonas.
  fecha: date("fecha"),
  hora: text("hora"),
  cotizacionId: uuid("cotizacion_id").references(() => cotizaciones.id, { onDelete: "set null" }),
  imagenes: text("imagenes").array().notNull().default(sql`'{}'::text[]`),
  urlPublicacion: text("url_publicacion"),
  alcance: integer("alcance"),
  interacciones: integer("interacciones"),
  notas: text("notas"),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Lista de compras por categoria, del negocio o personal. Primero se anota la
// necesidad, despues se investiga y se van sumando opciones (proveedor y
// precio) de a poco. "espera_hasta" es el freno contra la compra por impulso:
// hasta esa fecha la app avisa antes de dejar marcarlo como comprado.
export const estadoListaCompraEnum = pgEnum("estado_lista_compra", [
  "necesidad",
  "investigando",
  "decidido",
  "comprado",
  "descartado",
]);

export const listaCompras = pgTable(
  "lista_compras",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ambito: text("ambito").notNull().default("negocio"), // negocio | personal
    nombre: text("nombre").notNull(),
    categoria: text("categoria").notNull().default("Sin categoría"),
    // ¿Para qué lo necesito? Si no se puede responder, probablemente no hace falta.
    necesidad: text("necesidad"),
    estado: estadoListaCompraEnum("estado").notNull().default("necesidad"),
    esperaHasta: date("espera_hasta"),
    opcionElegidaId: uuid("opcion_elegida_id"),
    precioPagado: integer("precio_pagado"),
    fechaCompra: date("fecha_compra"),
    // Egreso que se anoto en la contabilidad al comprarlo (si se pidio).
    movimientoId: uuid("movimiento_id").references(() => movimientos.id, { onDelete: "set null" }),
    notas: text("notas"),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lista_compras_ambito_idx").on(t.ambito, t.estado)],
);

export const listaComprasOpciones = pgTable("lista_compras_opciones", {
  id: uuid("id").primaryKey().defaultRandom(),
  itemId: uuid("item_id")
    .notNull()
    .references(() => listaCompras.id, { onDelete: "cascade" }),
  proveedor: text("proveedor").notNull(),
  precio: integer("precio"),
  enlace: text("enlace"),
  nota: text("nota"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Conversaciones con los agentes de IA (hoy solo el de cotizaciones). Se
// guarda la lista de mensajes tal como la entiende la API de Claude, porque
// la API no recuerda nada entre llamadas: cada turno reenvia todo. Los
// archivos adjuntos no van aca, sino en el bucket privado "agente-archivos"
// (el mensaje guarda solo su ruta).
export const agenteConversaciones = pgTable("agente_conversaciones", {
  id: uuid("id").primaryKey().defaultRandom(),
  agente: text("agente").notNull().default("cotizaciones"),
  titulo: text("titulo").notNull().default("Conversación nueva"),
  mensajes: jsonb("mensajes").notNull().default(sql`'[]'::jsonb`),
  // Ultimo borrador de cotizacion que entrego el agente (aun no es una
  // cotizacion: se crea recien cuando alguien aprieta el boton).
  borrador: jsonb("borrador"),
  cotizacionId: uuid("cotizacion_id").references(() => cotizaciones.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Una fila por llamada a la API: de aca sale cuanto cuesta cada agente.
export const agenteUsos = pgTable(
  "agente_usos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversacionId: uuid("conversacion_id").references(() => agenteConversaciones.id, {
      onDelete: "set null",
    }),
    agente: text("agente").notNull(),
    modelo: text("modelo").notNull(),
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensEscrituraCache: integer("tokens_escritura_cache").notNull().default(0),
    tokensLecturaCache: integer("tokens_lectura_cache").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    // Costo de la llamada en dolares (con 6 decimales: una llamada barata cuesta centavos).
    costoUsd: numeric("costo_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("agente_usos_fecha_idx").on(t.createdAt)],
);

// ---- Asistente personal (chat de la app y Telegram) -------------------------

// Cosas por hacer que se anotan hablando con el asistente.
export const asistenteTareas = pgTable("asistente_tareas", {
  id: uuid("id").primaryKey().defaultRandom(),
  texto: text("texto").notNull(),
  fechaLimite: date("fecha_limite"),
  // pendiente | en_proceso | hecha | cancelada
  estado: text("estado").notNull().default("pendiente"),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Lo que el asistente propuso hacer y espera que se confirme con un "si".
// Nada se ejecuta sin pasar por aca.
export const asistentePendientes = pgTable("asistente_pendientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversacionId: uuid("conversacion_id")
    .notNull()
    .references(() => agenteConversaciones.id, { onDelete: "cascade" }),
  tipo: text("tipo").notNull(),
  datos: jsonb("datos").notNull(),
  resumen: text("resumen").notNull(),
  // pendiente | ejecutada | cancelada
  estado: text("estado").notNull().default("pendiente"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Por canal (telegram): el ultimo mensaje atendido, para no repetir uno que Telegram reenvia.
export const asistenteCanales = pgTable("asistente_canales", {
  canal: text("canal").primaryKey(),
  ultimoUpdateId: integer("ultimo_update_id").notNull().default(0),
});

// Archivos y fotos que se mandan al asistente (Telegram o chat de la app): el
// asistente los usa despues (subirlos a una cotizacion, leer la hoja del meson).
export const asistenteAdjuntos = pgTable("asistente_adjuntos", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversacionId: uuid("conversacion_id")
    .notNull()
    .references(() => agenteConversaciones.id, { onDelete: "cascade" }),
  nombre: text("nombre").notNull(),
  mime: text("mime").notNull(),
  // Ruta en el bucket privado "agente-archivos".
  ruta: text("ruta").notNull(),
  // Resultado de leer la hoja del meson (foto), si ya se leyo.
  lectura: jsonb("lectura"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Imagenes del "Diseño propuesto" del PDF: varias por cotizacion, cada una con
// su pie de foto escrito a mano. tipo: vista (isometrica con medidas) | ambientacion.
export const cotizacionImagenes = pgTable(
  "cotizacion_imagenes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cotizacionId: uuid("cotizacion_id")
      .notNull()
      .references(() => cotizaciones.id, { onDelete: "cascade" }),
    tipo: text("tipo").notNull(),
    // Ruta en el bucket privado "cotizacion-imagenes".
    ruta: text("ruta").notNull(),
    pie: text("pie").notNull().default(""),
    orden: integer("orden").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cotizacion_imagenes_cotizacion_idx").on(t.cotizacionId)],
);

// Foto de la cotizacion tal como estaba cuando se envio al cliente (o cuando se
// guardo a mano): datos, valores, costeo y lo que ve el cliente. Sirve de respaldo
// para saber que se le mando y compararlo con lo que hay hoy.
export const cotizacionVersiones = pgTable(
  "cotizacion_versiones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cotizacionId: uuid("cotizacion_id")
      .notNull()
      .references(() => cotizaciones.id, { onDelete: "cascade" }),
    numero: integer("numero").notNull(),
    // envio (al marcarla como enviada) | manual (guardada a mano)
    motivo: text("motivo").notNull().default("envio"),
    datos: jsonb("datos").notNull(),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cotizacion_versiones_uq").on(t.cotizacionId, t.numero)],
);

// Avisos a una hora exacta ("avisame mañana a las 15:00 que llame al proveedor").
// Los manda el endpoint /api/cron/recordatorios por Telegram.
export const asistenteRecordatorios = pgTable(
  "asistente_recordatorios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    texto: text("texto").notNull(),
    // Momento exacto del aviso (la zona horaria de Chile ya viene resuelta).
    cuando: timestamp("cuando", { withTimezone: true }).notNull(),
    // pendiente | enviado | cancelado
    estado: text("estado").notNull().default("pendiente"),
    enviadoEn: timestamp("enviado_en", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("asistente_recordatorios_estado_idx").on(t.estado, t.cuando)],
);
