# Contexto del proyecto

App web (instalable en el celular) para un negocio de **instalaciones eléctricas
y sistemas fotovoltaicos** en Chile. Nombre, dueño, asistente y prefijo de las
cotizaciones están en **`lib/marca.ts`** (hoy con valores provisorios: cámbialos
ahí). El nombre y RUT que salen en el PDF se editan en Configuración (tabla
`configuracion_general`).

Nació como copia de otra app ya probada en uso real (de una mueblería): se le
quitó todo lo de muebles (despiece, planos de corte, tapacantos, melamina). Es
un proyecto **independiente**: su propio GitHub, Vercel, Supabase y claves.

## Quién la usa

El dueño, que no es programador. Textos de pantalla y errores en **español de
Chile, sin tecnicismos**. Montos en CLP con punto de miles (`$1.046.843`).

## Stack y despliegue

- Next.js 16 (App Router) + Drizzle ORM + Supabase (Postgres, Auth, Storage) +
  Vercel. Usa `proxy.ts`, **no** `middleware.ts`. Ver `CLAUDE.md`: esta versión
  de Next trae cambios; leer `node_modules/next/dist/docs/` antes de escribir código.
- Despliegue: Vercel conectado al repositorio de GitHub; cada push a `main` se
  publica solo.
- Claves en `.env.local` y en Vercel (nunca en git ni en el chat).
  `.env.ejemplo` lista todas y de dónde salen.
- Base nueva: `npx drizzle-kit migrate` (una sola migración inicial, con RLS
  activado), después `node --env-file=.env.local scripts/seed-inicial.mjs`,
  los `scripts/crear-bucket-*.mjs` y `npm run seed:admin -- <correo> <clave> "<nombre>"`.
- Logo oficial en `marca/logo-original.jpg`. Para regenerar los logos e iconos
  (`public/`, `app/icon.png`, `lib/pdf/logo.png`):
  `python3 scripts/generar-logos.py marca/logo-original.jpg .`

## Qué hace la app

- **Cotizaciones** (`/cotizaciones`): costeo por ítem (material, partida,
  cantidad, valor con IVA), flete aparte, «otros ítems» que se cobran tal cual
  (ej. trámite SEC, visita técnica), reglas de precio (margen, mano de obra,
  anticipo, IVA, documento factura/boleta/no aplica), imágenes del proyecto con
  pie de foto, PDF, versiones enviadas, cobros (anticipo/saldo → ventas) y
  costo real (lo que de verdad se compró y gastos no cotizados).
  Pestañas: Cotización, Costeo, Cobros.
- **Contabilidad del negocio**: ventas, compras y gastos, gastos fijos,
  reportes con IVA, F29 (IVA, crédito, remanente, PPM). Regla de IVA única en
  `lib/contabilidad/iva.ts`. Lo personal nunca entra aquí (`movimientos.ambito`).
- **Compras completas e inventario** (`/compras/facturas`, `/inventario`): una
  factura entera se reparte entre trabajos, inventario (remanente) y taller.
- **Finanzas personales** (`/personal`): presupuesto, cuentas, tarjetas con
  cuotas, líneas de crédito, traspasos entre cuentas, gastos fijos en pesos o UF.
- **Bandeja de bancos** (`/bandeja`): avisos de notificaciones del celular
  (MacroDroid → `POST /api/bandeja?fuente=…`) que se confirman a mano. Lectores
  por banco en `lib/bandeja/parsers.ts` (Falabella, BancoEstado, Mercado Pago).
- **Asistente** (`/asistente` y Telegram): chat con Claude que consulta y anota
  (`lib/asistente/`). Las anotaciones simples las hace altiro; lo demás pide Sí/No.
  Asistente de cotizaciones aparte en `/cotizaciones/asistente`.
- Lista de compras, clientes, proveedores, calendario de redes sociales,
  respaldos en Excel, usuarios y roles.

## Reglas de cotización (ElectriSolar, 2026-12-03)

Cada cotización tiene su propia regla de mano de obra (`mano_de_obra_pct`,
`mano_de_obra_manual`, `incluye_mano_de_obra`; cálculo en
`lib/cotizaciones/calculo.ts`). Hoy se cobra así:

- **Instalaciones eléctricas: por punto eléctrico.** Cada punto (enchufe,
  iluminación, interruptor, etc.) va como «otro ítem» (`es_otro`): cantidad de
  puntos × valor por punto, sin margen. La mano de obra porcentual se apaga
  (casilla «Cobrar mano de obra» o monto manual 0). La instalación del tablero
  eléctrico y otras partidas también van como «otros ítems» con su valor. Hay
  más variables por definir con el dueño.
- **Sistemas fotovoltaicos: mano de obra = 100 % del costo de materiales**
  (la regla por defecto de Configuración).
- Si más adelante conviene, se puede agregar un tipo de cotización
  (eléctrica / fotovoltaica) que ponga estas reglas solo, o un catálogo de
  precios por punto.

## Cómo trabaja el dueño

- Si pide **"revisar"**, solo reportar hallazgos: no cambiar nada.
- No tocar cotizaciones ya enviadas al cliente sin confirmarlo.
- Al armar una cotización nueva, siempre preguntar el plazo de trabajo.

## Convenciones del código

- Lógica de negocio en `lib/services/*.ts` con `import "server-only"` y control
  de rol con `requireRol()` de `lib/auth/dal.ts`. Auditoría con `registrarAuditoria`.
- **Fechas de negocio con `lib/fechas.ts` (`hoyEnChile`), nunca
  `toISOString()`**: eso adelanta el día desde las 21:00 hora de Chile.
- Migraciones Drizzle en `drizzle/`. **Ojo:** al generar, drizzle puede incluir
  `CREATE TABLE "auth"."users"` (Supabase ya la tiene) y eso aborta la migración
  en silencio: hay que borrar esa sentencia del SQL.
- Toda lista se abre con un clic en cualquier parte de la fila (`FilaEnlace`);
  lo interactivo dentro de la fila lleva `data-sin-enlace`.
- Toda ficha necesita su enlace de vuelta (`lib/volver.ts`).
- Toda fila editable manda su valor base y el servidor se niega a guardar si la
  base ya dice otra cosa (una pantalla vieja no pisa cambios).
- Al editar una cotización desde el asistente (`editarCotizacion` en
  `lib/asistente/acciones.ts`) hay que copiar TODOS los campos del ítem
  (`esOtro`, campos reales) y de la cabecera, o se pierden.
- Las columnas `cotizaciones.melamina` y `espesor_melamina_mm` y
  `cotizacion_items.mueble` (mostrada como «Partida») son herencia de la app
  original: no se muestran (salvo «Partida») y se pueden quitar con calma.
- Verificar con `npx tsc --noEmit` y `npx eslint .` antes de publicar.

## Claude Cowork (conector MCP, 2026-12-04)

- Ruta `app/api/mcp/route.ts`, protegida con `COWORK_SECRET` (cabecera Bearer o `?clave=`).
  En claude.ai se agrega como conector personalizado con la URL
  `https://electri-solar.vercel.app/api/mcp?clave=<COWORK_SECRET>` y se usa en el proyecto
  de Cowork «Agente ElectriSolar». Telegram no se usa por ahora.
- Expone todas las consultas del asistente (`lib/asistente/herramientas.ts`) más las propias del conector.
- Los cambios se PROPONEN (`proponer_accion`, `proponer_edicion_cotizacion`) y solo se aplican con
  `confirmar_propuesta` después de que el dueño diga «sí» en el chat
  (`lib/asistente/propuestas-cowork.ts`). Las propuestas de cotización también se pueden aprobar en la
  pantalla de la cotización.
