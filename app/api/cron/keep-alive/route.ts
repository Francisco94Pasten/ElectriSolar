import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { enviarResumenDiario } from "@/lib/asistente/resumen-diario";
import { enviarRecordatoriosVencidos } from "@/lib/asistente/recordatorios";

// Supabase en plan gratuito pausa el proyecto tras 7 dias de poca
// actividad, y cuando eso pasa la intranet deja de entrar (paso el
// 2026-09-27). Este endpoint lo llama un cron de Vercel una vez al dia
// para que la base nunca llegue a ese limite.
//
// Tiene que tocar la BASE DE DATOS de verdad: pedir una pagina cualquiera
// no sirve, porque Supabase cuenta actividad de su API/Postgres, no del
// hosting. Por eso hace un select real.
//
// No usa la sesion del usuario (el cron no tiene cookies), asi que la ruta
// esta en PUBLIC_PATHS de lib/supabase/proxy.ts y se protege con
// CRON_SECRET, el mecanismo que recomienda Vercel: sus crons mandan ese
// valor en la cabecera Authorization.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;

  // Sin secreto configurado se responde 500 a proposito: preferible que
  // falle visible a dejar la ruta abierta.
  if (!secreto) {
    return NextResponse.json(
      { ok: false, error: "Falta CRON_SECRET en el entorno." },
      { status: 500 },
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const inicio = Date.now();
  const filas = await db.execute(sql`select count(*)::int as n from configuracion_general`);
  const n = (filas as unknown as { n: number }[])[0]?.n ?? 0;

  // El plan de Vercel permite pocos crons: el resumen de la mañana del asistente va aqui.
  const resumen = await enviarResumenDiario().catch((e) => `error: ${e instanceof Error ? e.message : e}`);

  // Red de seguridad: si el programador de recordatorios falla, al menos salen una vez al día.
  const recordatorios = await enviarRecordatoriosVencidos().catch(() => null);

  return NextResponse.json({
    ok: true,
    resumen,
    recordatorios,
    productos: n,
    ms: Date.now() - inicio,
    fecha: new Date().toISOString(),
  });
}
