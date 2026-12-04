// Bootstrap de la primera cuenta administradora. Se usa una sola vez: no
// hay auto-registro en el sistema, asi que sin esto no habria forma de
// entrar a /configuracion/usuarios para crear el resto de las cuentas.
//
// Uso: npm run seed:admin -- <email> <password> "<nombre completo>"
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

const [, , email, password, nombre] = process.argv;

if (!email || !password || !nombre) {
  console.error(
    'Uso: npm run seed:admin -- <email> <password> "<nombre completo>"',
  );
  process.exit(1);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = process.env.DATABASE_URL;

if (!supabaseUrl || !serviceRoleKey || !databaseUrl) {
  console.error(
    "Faltan variables de entorno (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL) en .env.local.",
  );
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data, error } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
});

if (error || !data.user) {
  console.error("Error creando el usuario en Supabase Auth:", error?.message);
  process.exit(1);
}

const sql = postgres(databaseUrl, { prepare: false });

await sql`
  insert into profiles (id, nombre, email, rol)
  values (${data.user.id}, ${nombre}, ${email}, 'administrador')
`;

await sql.end();

console.log(`Administrador creado: ${email} (id ${data.user.id})`);
