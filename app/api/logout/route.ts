import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { registrarAuditoria } from "@/lib/audit";

// Route Handler tradicional (no Server Action) a proposito: cuando este
// formulario de logout convivia con otras Server Actions en la misma
// pagina (ej. crear producto), Next.js 16 + Turbopack en dev a veces
// resolvia mal el ID de accion y ejecutaba logout() en vez de la accion
// real del formulario que se estaba enviando. Un POST/redirect clasico
// no tiene ese problema.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    await registrarAuditoria({
      profileId: user.id,
      accion: "logout",
      entidad: "sesion",
      entidadId: user.id,
    });
  }

  await supabase.auth.signOut();

  return NextResponse.redirect(new URL("/login", request.url), 303);
}
