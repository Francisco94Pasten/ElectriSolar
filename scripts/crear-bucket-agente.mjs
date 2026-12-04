// Crea el bucket de Supabase Storage donde viven los archivos que se adjuntan al asistente de cotizaciones.
//
// Privado a proposito: los planos y fotos de un trabajo son del cliente. Se leen solo
// desde el servidor (lib/agentes/cotizaciones/agente.ts), que antes comprueba la
// sesion y el rol; nunca por URL publica.
//
// Idempotente: si ya existe, no hace nada.
//
// Uso: node --env-file=.env.local scripts/crear-bucket-agente.mjs
import { createClient } from "@supabase/supabase-js";

const BUCKET = "agente-archivos";
// 8 MB: una foto de celular ronda 2-4 MB y el limite da aire sin permitir
// que alguien suba un video por equivocacion.
const LIMITE_BYTES = 8 * 1024 * 1024;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const { data: buckets, error: errorLista } = await supabase.storage.listBuckets();
if (errorLista) {
  console.error("No se pudieron listar los buckets:", errorLista.message);
  process.exit(1);
}

const existente = buckets.find((b) => b.name === BUCKET);
if (existente) {
  console.log(`El bucket "${BUCKET}" ya existe (publico: ${existente.public}).`);
  process.exit(0);
}

const { error } = await supabase.storage.createBucket(BUCKET, {
  public: false,
  fileSizeLimit: LIMITE_BYTES,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/xml", "application/xml", "text/plain", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel"],
});

if (error) {
  console.error("No se pudo crear el bucket:", error.message);
  process.exit(1);
}

console.log(`Bucket "${BUCKET}" creado (privado, maximo 8 MB por imagen).`);
