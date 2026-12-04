import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Route Handler (no Server Action): recibe el link de recuperacion de
// contrasena que Supabase manda por correo (?code=...), canjea el codigo
// por una sesion real, y redirige a la pantalla para definir la nueva
// contrasena. Publico en proxy.ts (PUBLIC_PATHS) porque todavia no hay
// sesion cuando llega esta request.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(
        new URL("/restablecer-password", request.url),
      );
    }
  }

  const url = new URL("/recuperar", request.url);
  url.searchParams.set("error", "link_invalido");
  return NextResponse.redirect(url);
}
