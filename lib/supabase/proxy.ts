import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /auth/confirm y /recuperar son publicos porque todavia no hay sesion
// cuando se llega ahi (el link de recuperacion recien crea la sesion).
// /restablecer-password NO es publica a proposito: solo se llega con la
// sesion de recuperacion ya activa (o una sesion normal, autoservicio).
// /api/cron/keep-alive entra aca porque el cron de Vercel llama sin
// cookies: si no, el middleware lo mandaria al login y nunca tocaria la
// base, que es justo lo que ese cron necesita hacer. La ruta se protege
// sola con CRON_SECRET (ver su route.ts).
const PUBLIC_PATHS = [
  "/login",
  "/recuperar",
  "/auth/confirm",
  "/api/cron/keep-alive",
  "/api/cron/gastos-fijos",
  // Avisos de bancos: se autentica con clave secreta, no con sesion.
  "/api/bandeja", "/api/telegram", "/api/cron/recordatorios",
  // Conector de Claude Cowork (MCP): se autentica con COWORK_SECRET.
  "/api/mcp",
  "/api/cron/avisos-pago",
  "/api/cron/facturas-correo",
  // Manifiesto para instalar la intranet como app: Chrome lo pide sin
  // sesion (2026-10-09).
  "/manifest.webmanifest",
];

// Paginas de entrada: si YA hay sesion no tiene sentido quedarse ahi, se
// manda al inicio. Ojo, esto es un subconjunto de PUBLIC_PATHS y no todas
// las rutas publicas: el enlace de la cotizacion tambien es publico, pero
// tiene que abrirse igual estando logueado (si no, al generar la
// cotizacion el propio taller terminaba en el inicio en vez de ver el PDF
// — bug reportado el 2026-09-29).
const PAGINAS_DE_ENTRADA = ["/login", "/recuperar", "/auth/confirm"];

// Chequeo optimista (solo lee la cookie de sesion, sin ir a la base de
// datos) — la verificacion real y con roles pasa siempre por
// lib/auth/dal.ts en cada Server Component/Action/Route Handler.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  // /cotizacion/<token> es el enlace que recibe el cliente por WhatsApp:
  // entra sin cuenta, la llave es el token.
  const isPublicPath =
    PUBLIC_PATHS.includes(path) ||
    path.startsWith("/cotizacion/") ||
    // Comprobante de recepcion que abre el cliente (2026-10-04).
    path.startsWith("/comprobante/") ||
    // Mismo comprobante pero de un ingreso con varios equipos: un solo
    // enlace para todos (2026-10-08).
    path.startsWith("/comprobante-grupo/");

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && PAGINAS_DE_ENTRADA.includes(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
