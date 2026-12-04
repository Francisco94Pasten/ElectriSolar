// Datos iniciales del negocio: las categorias de plata y la fila unica
// de configuracion con las reglas del negocio.
//
// Es idempotente: se puede correr de nuevo sin duplicar nada.
//
// Uso: node --env-file=.env.local scripts/seed-inicial.mjs
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { prepare: false });

// Las del negocio primero, las personales despues. El dueño puede agregar,
// renombrar o desactivar las que quiera desde la pantalla.
const CATEGORIAS = [
  // --- Lo que entra ---
  ["ingreso", "Instalaciones electricas", 10],
  ["ingreso", "Sistemas fotovoltaicos", 20],
  ["ingreso", "Mantencion y reparaciones", 30],
  ["ingreso", "Tramites SEC y certificaciones", 40],
  ["ingreso", "Otros ingresos", 90],
  // Lo que saca del negocio para el: no es gasto del negocio, es un
  // traspaso. Va aparte para que no ensucie el resultado.
  ["ingreso", "Retiro del negocio (personal)", 95],

  // --- Lo que sale, del negocio ---
  ["egreso", "Material electrico", 10],
  ["egreso", "Equipos fotovoltaicos", 20],
  ["egreso", "Fijaciones y estructura", 30],
  ["egreso", "Acero y perfiles", 40],
  ["egreso", "Subcontratos y ayudantes", 50],
  ["egreso", "Tramites y certificaciones", 60],
  ["egreso", "Fletes y despachos", 70],
  ["egreso", "Herramientas", 80],
  ["egreso", "Combustible y traslados", 90],
  ["egreso", "Servicios y suscripciones", 100],
  ["egreso", "Impuestos (F29, PPM)", 110],
  ["egreso", "Otros gastos del negocio", 120],

  // --- Lo que sale, personal ---
  ["egreso", "Personal: casa y arriendo", 200],
  ["egreso", "Personal: supermercado", 210],
  ["egreso", "Personal: cuentas y servicios", 220],
  ["egreso", "Personal: transporte", 230],
  ["egreso", "Personal: salud", 240],
  ["egreso", "Personal: otros", 290],
];

let nuevas = 0;
for (const [tipo, nombre, orden] of CATEGORIAS) {
  const [existe] = await sql`
    select id from categorias_movimiento where tipo = ${tipo} and nombre = ${nombre} limit 1`;
  if (existe) continue;
  await sql`
    insert into categorias_movimiento (tipo, nombre, orden) values (${tipo}, ${nombre}, ${orden})`;
  nuevas += 1;
}
console.log(`categorias: ${nuevas} nuevas (${CATEGORIAS.length} en total)`);

// Categorias de traspasos entre cuentas propias y la cuenta "Efectivo".
// Las cuentas del banco las crea el dueño desde Mis gastos.
for (const [nombre, orden] of [["Retiro de dinero", 10], ["Ahorro", 20], ["Pago de tarjeta", 30]]) {
  const [e] = await sql`select id from categorias_transferencia where nombre = ${nombre} limit 1`;
  if (!e) await sql`insert into categorias_transferencia (nombre, orden) values (${nombre}, ${orden})`;
}
const [efectivo] = await sql`select id from cuentas_personales where nombre = 'Efectivo' limit 1`;
if (!efectivo) await sql`insert into cuentas_personales (nombre, orden) values ('Efectivo', 10)`;

// Fila unica de configuracion. Los valores por defecto del schema ya son
// los que usa hoy en el Excel; aca solo se completan sus datos.
const [config] = await sql`select id from configuracion_general where id = 1`;
if (!config) {
  await sql`
    insert into configuracion_general (id, negocio_nombre, negocio_rut, negocio_correo)
    values (1, 'Mi Negocio Eléctrico', null, null)`;
  console.log("configuracion: creada");
} else {
  console.log("configuracion: ya existia, no se toca");
}

const [r] = await sql`
  select (select count(*) from categorias_movimiento)::int cats,
         (select count(*) from profiles)::int usuarios,
         (select count(*) from configuracion_general)::int config`;
console.log("estado:", r);
await sql.end();
