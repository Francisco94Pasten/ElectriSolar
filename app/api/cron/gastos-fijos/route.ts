import { NextResponse } from "next/server";
import { generarAutomaticosPersonalesInterno } from "@/lib/services/gastosFijos";

// Anota cada dia los gastos fijos personales "automaticos" cuyo dia de
// cobro ya llego (tarjetas de credito, suscripciones). Mismo esquema que
// keep-alive: no hay sesion, se protege con CRON_SECRET y la ruta esta en
// PUBLIC_PATHS de lib/supabase/proxy.ts.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) {
    return NextResponse.json({ ok: false, error: "Falta CRON_SECRET en el entorno." }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const resumen = await generarAutomaticosPersonalesInterno(null);
  return NextResponse.json({ ok: true, ...resumen });
}
