// Cambia la contraseña de entrada de un usuario (por si se olvidó y el correo
// de recuperación no llega). Corre en el PC, con las claves de .env.local.
//
// Uso: node --env-file=.env.local scripts/cambiar-clave.mjs <correo> <clave nueva>
import { createClient } from "@supabase/supabase-js";

const [, , correo, clave] = process.argv;
if (!correo || !clave || clave.length < 8) {
  console.error("Uso: node --env-file=.env.local scripts/cambiar-clave.mjs <correo> <clave nueva de 8 o más caracteres>");
  process.exit(1);
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
if (error) {
  console.error("No pude leer los usuarios:", error.message);
  process.exit(1);
}
const usuario = data.users.find((u) => u.email?.toLowerCase() === correo.toLowerCase());
if (!usuario) {
  console.error(`No existe un usuario con el correo ${correo}.`);
  process.exit(1);
}
const { error: e2 } = await admin.auth.admin.updateUserById(usuario.id, { password: clave });
if (e2) {
  console.error("No se pudo cambiar la clave:", e2.message);
  process.exit(1);
}
console.log(`Listo: la clave de ${correo} quedó cambiada. Ya puedes entrar con ella.`);
