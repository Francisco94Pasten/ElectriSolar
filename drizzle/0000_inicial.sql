CREATE TYPE "public"."ambito_movimiento" AS ENUM('negocio', 'personal');--> statement-breakpoint
CREATE TYPE "public"."documento_cotizacion" AS ENUM('factura', 'boleta', 'no_aplica');--> statement-breakpoint
CREATE TYPE "public"."duracion_tipo" AS ENUM('meses', 'indefinido');--> statement-breakpoint
CREATE TYPE "public"."estado_cotizacion" AS ENUM('borrador', 'enviada', 'aceptada', 'rechazada', 'terminada', 'entregada');--> statement-breakpoint
CREATE TYPE "public"."estado_gasto_fijo" AS ENUM('activo', 'pausado', 'finalizado');--> statement-breakpoint
CREATE TYPE "public"."estado_lista_compra" AS ENUM('necesidad', 'investigando', 'decidido', 'comprado', 'descartado');--> statement-breakpoint
CREATE TYPE "public"."estado_publicacion" AS ENUM('idea', 'borrador', 'programada', 'publicada');--> statement-breakpoint
CREATE TYPE "public"."origen_movimiento" AS ENUM('manual', 'gasto_fijo', 'cotizacion', 'compra_trabajo', 'compra');--> statement-breakpoint
CREATE TYPE "public"."rol" AS ENUM('administrador', 'oficina', 'taller');--> statement-breakpoint
CREATE TYPE "public"."tipo_documento" AS ENUM('factura', 'boleta', 'nota_credito', 'sin_documento');--> statement-breakpoint
CREATE TYPE "public"."tipo_movimiento" AS ENUM('ingreso', 'egreso');--> statement-breakpoint
CREATE TYPE "public"."tipo_notificacion" AS ENUM('pago', 'f29', 'cotizacion_por_vencer', 'compra_pendiente');--> statement-breakpoint
CREATE TYPE "public"."tipo_pago" AS ENUM('efectivo', 'transferencia', 'tarjeta', 'cheque');--> statement-breakpoint
CREATE TABLE "agente_conversaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agente" text DEFAULT 'cotizaciones' NOT NULL,
	"titulo" text DEFAULT 'Conversación nueva' NOT NULL,
	"mensajes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"borrador" jsonb,
	"cotizacion_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agente_usos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversacion_id" uuid,
	"agente" text NOT NULL,
	"modelo" text NOT NULL,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_escritura_cache" integer DEFAULT 0 NOT NULL,
	"tokens_lectura_cache" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"costo_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asistente_adjuntos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"mime" text NOT NULL,
	"ruta" text NOT NULL,
	"lectura" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asistente_canales" (
	"canal" text PRIMARY KEY NOT NULL,
	"ultimo_update_id" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asistente_pendientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"datos" jsonb NOT NULL,
	"resumen" text NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asistente_recordatorios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"texto" text NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"enviado_en" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asistente_tareas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"texto" text NOT NULL,
	"fecha_limite" date,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid,
	"accion" text NOT NULL,
	"entidad" text NOT NULL,
	"entidad_id" text,
	"detalle" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bandeja_bancaria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fuente" text NOT NULL,
	"clave_unica" text NOT NULL,
	"tipo" text NOT NULL,
	"fecha" date NOT NULL,
	"monto" numeric(12, 2),
	"descripcion" text,
	"cuenta_ref" text,
	"destino_ref" text,
	"destino_nombre" text,
	"destino_rut" text,
	"destino_banco" text,
	"comentario" text,
	"extracto" text NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"nota" text,
	"resuelto_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categorias_movimiento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" "tipo_movimiento" NOT NULL,
	"nombre" text NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categorias_transferencia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"razon_social" text,
	"giro" text,
	"contacto" text,
	"rut" text,
	"telefono" text,
	"direccion" text,
	"comuna" text,
	"ciudad" text,
	"email" text,
	"programa" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compra_asignaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"linea_id" uuid NOT NULL,
	"destino" text NOT NULL,
	"cotizacion_id" uuid,
	"cantidad" numeric(12, 3) NOT NULL,
	"costo_con_iva" numeric(12, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compra_lineas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"compra_id" uuid NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"descripcion" text NOT NULL,
	"unidad" text,
	"cantidad" numeric(12, 3) NOT NULL,
	"total_con_iva" numeric(12, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compras" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fecha" date NOT NULL,
	"proveedor_id" uuid,
	"proveedor_nombre" text,
	"documento" text DEFAULT 'sin_documento' NOT NULL,
	"numero_documento" text,
	"total_con_iva" numeric(12, 2) NOT NULL,
	"tipo_pago" "tipo_pago" DEFAULT 'transferencia' NOT NULL,
	"cuenta_pago_id" uuid,
	"nota" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuracion_general" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"margen_materiales_pct" numeric(5, 2) DEFAULT '10.00' NOT NULL,
	"mano_de_obra_pct" numeric(5, 2) DEFAULT '100.00' NOT NULL,
	"anticipo_pct" numeric(5, 2) DEFAULT '50.00' NOT NULL,
	"validez_dias" integer DEFAULT 15 NOT NULL,
	"iva_pct" numeric(5, 2) DEFAULT '19.00' NOT NULL,
	"ppm_pct" numeric(5, 3) DEFAULT '0.125' NOT NULL,
	"dia_vencimiento_f29" integer DEFAULT 20 NOT NULL,
	"cotizacion_correlativo_inicial" integer DEFAULT 27 NOT NULL,
	"usd_clp" integer DEFAULT 950 NOT NULL,
	"agente_tope_mensual_usd" numeric(8, 2) DEFAULT '20.00' NOT NULL,
	"negocio_nombre" text DEFAULT 'Mi Negocio Eléctrico' NOT NULL,
	"negocio_rut" text,
	"negocio_giro" text,
	"negocio_direccion" text,
	"negocio_fono" text,
	"negocio_correo" text,
	"transferencia_banco" text,
	"transferencia_tipo_cuenta" text,
	"transferencia_numero" text,
	"transferencia_titular" text,
	"transferencia_rut" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cotizacion_extras" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cotizacion_id" uuid NOT NULL,
	"descripcion" text NOT NULL,
	"proveedor_compra_id" uuid,
	"cuenta_pago_id" uuid,
	"fecha_compra" date,
	"tipo_pago" "tipo_pago",
	"precio_real" numeric(12, 2) NOT NULL,
	"precio_real_es_neto" boolean DEFAULT false NOT NULL,
	"compra_con_factura" boolean,
	"nota" text,
	"origen" text,
	"origen_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cotizacion_imagenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cotizacion_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"ruta" text NOT NULL,
	"pie" text DEFAULT '' NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cotizacion_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cotizacion_id" uuid NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"mueble" text,
	"material" text NOT NULL,
	"detalle" text,
	"proveedor_id" uuid,
	"unidad" text,
	"cantidad" numeric(12, 3) DEFAULT '0' NOT NULL,
	"valor_unitario" numeric(12, 2) DEFAULT '0' NOT NULL,
	"es_flete" boolean DEFAULT false NOT NULL,
	"es_otro" boolean DEFAULT false NOT NULL,
	"comprado" boolean DEFAULT false NOT NULL,
	"fecha_compra" date,
	"tipo_pago" "tipo_pago",
	"precio_real" numeric(12, 2),
	"precio_real_es_neto" boolean DEFAULT false NOT NULL,
	"proveedor_compra_id" uuid,
	"cuenta_pago_id" uuid,
	"compra_con_factura" boolean,
	"nota" text,
	"material_real" text,
	"cantidad_real" numeric(12, 3),
	"nota_real" text
);
--> statement-breakpoint
CREATE TABLE "cotizacion_versiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cotizacion_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"motivo" text DEFAULT 'envio' NOT NULL,
	"datos" jsonb NOT NULL,
	"total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cotizaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" text NOT NULL,
	"anio" integer NOT NULL,
	"correlativo" integer NOT NULL,
	"fecha" date NOT NULL,
	"validez_dias" integer DEFAULT 15 NOT NULL,
	"cliente_id" uuid,
	"titulo" text DEFAULT '' NOT NULL,
	"descripcion" text DEFAULT '' NOT NULL,
	"documento" "documento_cotizacion" DEFAULT 'factura' NOT NULL,
	"margen_pct" numeric(5, 2) NOT NULL,
	"mano_de_obra_pct" numeric(5, 2) NOT NULL,
	"mano_de_obra_manual" numeric(12, 2),
	"incluye_materiales" boolean DEFAULT true NOT NULL,
	"incluye_mano_de_obra" boolean DEFAULT true NOT NULL,
	"anticipo_pct" numeric(5, 2) NOT NULL,
	"iva_pct" numeric(5, 2) NOT NULL,
	"melamina" text,
	"espesor_melamina_mm" integer DEFAULT 15 NOT NULL,
	"plazo" text,
	"imagen_isometrica" text,
	"imagen_ambientacion" text,
	"estado" "estado_cotizacion" DEFAULT 'borrador' NOT NULL,
	"enviada_en" timestamp with time zone,
	"aceptada_en" timestamp with time zone,
	"terminada_en" timestamp with time zone,
	"entregada_en" timestamp with time zone,
	"notas_obra" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cuentas_personales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"saldo_inicial" numeric(12, 2) DEFAULT '0' NOT NULL,
	"saldo_inicial_fecha" date,
	"tipo" text DEFAULT 'cuenta' NOT NULL,
	"dia_corte" integer,
	"dia_pago" integer,
	"cupo" numeric(12, 2),
	"ambito" text DEFAULT 'personal' NOT NULL,
	"identificador" text,
	"orden" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cuotas_tarjeta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movimiento_id" uuid NOT NULL,
	"cuenta_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"total_cuotas" integer NOT NULL,
	"monto" numeric(12, 2) NOT NULL,
	"fecha_pago" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "f29_pagos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anio" integer NOT NULL,
	"mes" integer NOT NULL,
	"fecha_pago" date NOT NULL,
	"monto" numeric(12, 2) NOT NULL,
	"nota" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gastos_fijos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"categoria_movimiento_id" uuid NOT NULL,
	"monto_mensual" numeric(12, 2) NOT NULL,
	"fecha_inicio" date NOT NULL,
	"duracion_tipo" "duracion_tipo" DEFAULT 'indefinido' NOT NULL,
	"duracion_meses" integer,
	"estado" "estado_gasto_fijo" DEFAULT 'activo' NOT NULL,
	"ambito" "ambito_movimiento" DEFAULT 'negocio' NOT NULL,
	"cuenta_personal_id" uuid,
	"automatico" boolean DEFAULT false NOT NULL,
	"dia_vencimiento" integer,
	"moneda" text DEFAULT 'CLP' NOT NULL,
	"monto_uf" numeric(12, 4),
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intentos_login" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"ip" text,
	"exitoso" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventario_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"descripcion" text NOT NULL,
	"unidad" text,
	"cantidad_inicial" numeric(12, 3) NOT NULL,
	"cantidad" numeric(12, 3) NOT NULL,
	"costo_unitario_con_iva" numeric(14, 4) NOT NULL,
	"compra_id" uuid,
	"nota" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lista_compras" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambito" text DEFAULT 'negocio' NOT NULL,
	"nombre" text NOT NULL,
	"categoria" text DEFAULT 'Sin categoría' NOT NULL,
	"necesidad" text,
	"estado" "estado_lista_compra" DEFAULT 'necesidad' NOT NULL,
	"espera_hasta" date,
	"opcion_elegida_id" uuid,
	"precio_pagado" integer,
	"fecha_compra" date,
	"movimiento_id" uuid,
	"notas" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lista_compras_opciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"proveedor" text NOT NULL,
	"precio" integer,
	"enlace" text,
	"nota" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimiento_cheques" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movimiento_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"monto" numeric(12, 2) NOT NULL,
	"numero_cheque" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimientos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" "tipo_movimiento" NOT NULL,
	"ambito" "ambito_movimiento" DEFAULT 'negocio' NOT NULL,
	"fecha" date NOT NULL,
	"concepto" text NOT NULL,
	"cliente_proveedor" text,
	"cliente_id" uuid,
	"categoria_movimiento_id" uuid NOT NULL,
	"documento" text,
	"tipo_documento" "tipo_documento" DEFAULT 'sin_documento' NOT NULL,
	"valor" numeric(12, 2) NOT NULL,
	"tipo_pago" "tipo_pago" NOT NULL,
	"origen" "origen_movimiento" DEFAULT 'manual' NOT NULL,
	"origen_id" uuid,
	"cotizacion_id" uuid,
	"es_taller" boolean DEFAULT false NOT NULL,
	"cuenta_personal_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notificaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"tipo" "tipo_notificacion" NOT NULL,
	"titulo" text NOT NULL,
	"detalle" text,
	"url" text,
	"leida_en" timestamp with time zone,
	"requiere_confirmacion" boolean DEFAULT false NOT NULL,
	"clave" text,
	"emitida_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "presupuesto_personal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"categoria_movimiento_id" uuid NOT NULL,
	"desde" date NOT NULL,
	"monto" numeric(12, 2) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"rol" "rol" DEFAULT 'oficina' NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"ultimo_acceso" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proveedores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"descuento_pct" numeric(5, 2),
	"contacto" text,
	"telefono" text,
	"direccion" text,
	"rut" text,
	"correo" text,
	"banco" text,
	"tipo_cuenta" text,
	"numero_cuenta" text,
	"titular" text,
	"rut_titular" text,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publicaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"titulo" text NOT NULL,
	"texto" text DEFAULT '' NOT NULL,
	"hashtags" text,
	"redes" text[] DEFAULT '{}'::text[] NOT NULL,
	"estado" "estado_publicacion" DEFAULT 'borrador' NOT NULL,
	"fecha" date,
	"hora" text,
	"cotizacion_id" uuid,
	"imagenes" text[] DEFAULT '{}'::text[] NOT NULL,
	"url_publicacion" text,
	"alcance" integer,
	"interacciones" integer,
	"notas" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transferencias_personales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fecha" date NOT NULL,
	"concepto" text,
	"cuenta_origen_id" uuid NOT NULL,
	"cuenta_destino_id" uuid NOT NULL,
	"categoria_id" uuid,
	"monto" numeric(12, 2) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agente_conversaciones" ADD CONSTRAINT "agente_conversaciones_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agente_conversaciones" ADD CONSTRAINT "agente_conversaciones_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agente_usos" ADD CONSTRAINT "agente_usos_conversacion_id_agente_conversaciones_id_fk" FOREIGN KEY ("conversacion_id") REFERENCES "public"."agente_conversaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agente_usos" ADD CONSTRAINT "agente_usos_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asistente_adjuntos" ADD CONSTRAINT "asistente_adjuntos_conversacion_id_agente_conversaciones_id_fk" FOREIGN KEY ("conversacion_id") REFERENCES "public"."agente_conversaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asistente_pendientes" ADD CONSTRAINT "asistente_pendientes_conversacion_id_agente_conversaciones_id_fk" FOREIGN KEY ("conversacion_id") REFERENCES "public"."agente_conversaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asistente_recordatorios" ADD CONSTRAINT "asistente_recordatorios_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asistente_tareas" ADD CONSTRAINT "asistente_tareas_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compra_asignaciones" ADD CONSTRAINT "compra_asignaciones_linea_id_compra_lineas_id_fk" FOREIGN KEY ("linea_id") REFERENCES "public"."compra_lineas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compra_asignaciones" ADD CONSTRAINT "compra_asignaciones_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compra_lineas" ADD CONSTRAINT "compra_lineas_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "public"."compras"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compras" ADD CONSTRAINT "compras_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compras" ADD CONSTRAINT "compras_cuenta_pago_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_pago_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compras" ADD CONSTRAINT "compras_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_extras" ADD CONSTRAINT "cotizacion_extras_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_extras" ADD CONSTRAINT "cotizacion_extras_proveedor_compra_id_proveedores_id_fk" FOREIGN KEY ("proveedor_compra_id") REFERENCES "public"."proveedores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_extras" ADD CONSTRAINT "cotizacion_extras_cuenta_pago_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_pago_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_imagenes" ADD CONSTRAINT "cotizacion_imagenes_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_items" ADD CONSTRAINT "cotizacion_items_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_items" ADD CONSTRAINT "cotizacion_items_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_items" ADD CONSTRAINT "cotizacion_items_proveedor_compra_id_proveedores_id_fk" FOREIGN KEY ("proveedor_compra_id") REFERENCES "public"."proveedores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_items" ADD CONSTRAINT "cotizacion_items_cuenta_pago_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_pago_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_versiones" ADD CONSTRAINT "cotizacion_versiones_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_versiones" ADD CONSTRAINT "cotizacion_versiones_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuotas_tarjeta" ADD CONSTRAINT "cuotas_tarjeta_movimiento_id_movimientos_id_fk" FOREIGN KEY ("movimiento_id") REFERENCES "public"."movimientos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuotas_tarjeta" ADD CONSTRAINT "cuotas_tarjeta_cuenta_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "f29_pagos" ADD CONSTRAINT "f29_pagos_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gastos_fijos" ADD CONSTRAINT "gastos_fijos_categoria_movimiento_id_categorias_movimiento_id_fk" FOREIGN KEY ("categoria_movimiento_id") REFERENCES "public"."categorias_movimiento"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gastos_fijos" ADD CONSTRAINT "gastos_fijos_cuenta_personal_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_personal_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gastos_fijos" ADD CONSTRAINT "gastos_fijos_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventario_items" ADD CONSTRAINT "inventario_items_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "public"."compras"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lista_compras" ADD CONSTRAINT "lista_compras_movimiento_id_movimientos_id_fk" FOREIGN KEY ("movimiento_id") REFERENCES "public"."movimientos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lista_compras" ADD CONSTRAINT "lista_compras_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lista_compras_opciones" ADD CONSTRAINT "lista_compras_opciones_item_id_lista_compras_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."lista_compras"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento_cheques" ADD CONSTRAINT "movimiento_cheques_movimiento_id_movimientos_id_fk" FOREIGN KEY ("movimiento_id") REFERENCES "public"."movimientos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_categoria_movimiento_id_categorias_movimiento_id_fk" FOREIGN KEY ("categoria_movimiento_id") REFERENCES "public"."categorias_movimiento"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_cuenta_personal_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_personal_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificaciones" ADD CONSTRAINT "notificaciones_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificaciones" ADD CONSTRAINT "notificaciones_emitida_por_profiles_id_fk" FOREIGN KEY ("emitida_por") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presupuesto_personal" ADD CONSTRAINT "presupuesto_personal_categoria_movimiento_id_categorias_movimiento_id_fk" FOREIGN KEY ("categoria_movimiento_id") REFERENCES "public"."categorias_movimiento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presupuesto_personal" ADD CONSTRAINT "presupuesto_personal_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publicaciones" ADD CONSTRAINT "publicaciones_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publicaciones" ADD CONSTRAINT "publicaciones_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencias_personales" ADD CONSTRAINT "transferencias_personales_cuenta_origen_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_origen_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencias_personales" ADD CONSTRAINT "transferencias_personales_cuenta_destino_id_cuentas_personales_id_fk" FOREIGN KEY ("cuenta_destino_id") REFERENCES "public"."cuentas_personales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencias_personales" ADD CONSTRAINT "transferencias_personales_categoria_id_categorias_transferencia_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias_transferencia"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencias_personales" ADD CONSTRAINT "transferencias_personales_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agente_usos_fecha_idx" ON "agente_usos" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "asistente_recordatorios_estado_idx" ON "asistente_recordatorios" USING btree ("estado","cuando");--> statement-breakpoint
CREATE UNIQUE INDEX "bandeja_bancaria_clave_uq" ON "bandeja_bancaria" USING btree ("clave_unica");--> statement-breakpoint
CREATE INDEX "bandeja_bancaria_estado_idx" ON "bandeja_bancaria" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "compra_asignaciones_linea_idx" ON "compra_asignaciones" USING btree ("linea_id");--> statement-breakpoint
CREATE INDEX "compra_lineas_compra_idx" ON "compra_lineas" USING btree ("compra_id");--> statement-breakpoint
CREATE INDEX "compras_fecha_idx" ON "compras" USING btree ("fecha");--> statement-breakpoint
CREATE INDEX "cotizacion_extras_cotizacion_idx" ON "cotizacion_extras" USING btree ("cotizacion_id");--> statement-breakpoint
CREATE INDEX "cotizacion_imagenes_cotizacion_idx" ON "cotizacion_imagenes" USING btree ("cotizacion_id");--> statement-breakpoint
CREATE INDEX "cotizacion_items_cotizacion_idx" ON "cotizacion_items" USING btree ("cotizacion_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cotizacion_versiones_uq" ON "cotizacion_versiones" USING btree ("cotizacion_id","numero");--> statement-breakpoint
CREATE UNIQUE INDEX "cotizaciones_numero_uq" ON "cotizaciones" USING btree ("numero");--> statement-breakpoint
CREATE UNIQUE INDEX "cotizaciones_anio_correlativo_uq" ON "cotizaciones" USING btree ("anio","correlativo");--> statement-breakpoint
CREATE INDEX "cuotas_tarjeta_movimiento_idx" ON "cuotas_tarjeta" USING btree ("movimiento_id");--> statement-breakpoint
CREATE INDEX "cuotas_tarjeta_cuenta_idx" ON "cuotas_tarjeta" USING btree ("cuenta_id","fecha_pago");--> statement-breakpoint
CREATE UNIQUE INDEX "f29_pagos_anio_mes_uq" ON "f29_pagos" USING btree ("anio","mes");--> statement-breakpoint
CREATE INDEX "lista_compras_ambito_idx" ON "lista_compras" USING btree ("ambito","estado");--> statement-breakpoint
CREATE UNIQUE INDEX "presupuesto_personal_categoria_desde_uq" ON "presupuesto_personal" USING btree ("categoria_movimiento_id","desde");--> statement-breakpoint
-- Cierra la API publica de Supabase (2026-11-26). La app lee y escribe con
-- el usuario postgres por DATABASE_URL, que no pasa por RLS; la clave anon
-- solo sirve para iniciar sesion. Sin politicas, RLS activado deja a anon y
-- authenticated sin ver ni tocar ninguna fila por /rest/v1.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t.tablename);
  END LOOP;
END $$;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;--> statement-breakpoint
-- Las tablas que se creen despues nacen igual de cerradas.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.rls_en_tablas_nuevas() RETURNS event_trigger
LANGUAGE plpgsql AS $$
DECLARE obj record;
BEGIN
  FOR obj IN SELECT * FROM pg_event_trigger_ddl_commands()
    WHERE command_tag = 'CREATE TABLE' AND schema_name = 'public' LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', obj.object_identity);
  END LOOP;
END $$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.rls_en_tablas_nuevas() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
DROP EVENT TRIGGER IF EXISTS rls_en_tablas_nuevas;--> statement-breakpoint
CREATE EVENT TRIGGER rls_en_tablas_nuevas ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION public.rls_en_tablas_nuevas();
