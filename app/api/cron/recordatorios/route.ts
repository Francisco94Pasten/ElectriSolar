import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { enviarRecordatoriosVencidos } from "@/lib/asistente/recordatorios";

// Lo llama un programador externo cada minuto (Vercel Hobby solo permite un cron
// al día). No usa sesión: se protege con RECORDATORIOS_SECRET (o CRON_SECRET), que
// puede llegar en la cabecera «Authorization: Bearer <clave>» o en la dirección
// como «?clave=<clave>» (más fácil de configurar en cron-job.org). La ruta está
// en PUBLIC_PATHS.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function iguales(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function claveValida(request: Request) {
  // RECORDATORIOs_SECRET (con «s» minúscula) es una variable que se creó por error con ese nombre: se acepta también.
  const claves = [process.env.RECORDATORIOS_SECRET, process.env.RECORDATORIOs_SECRET, process.env.CRON_SECRET].map((c) => c?.trim()).filter((c): c is string => !!c);
  const cabecera = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const enUrl = (new URL(request.url).searchParams.get("clave") ?? "").trim();
  // Las cabeceras llegan como bytes: una letra con tilde o ñ en la clave aparece como dos letras raras.
  // Se prueba también la lectura corregida.
  const corregida = Buffer.from(cabecera, "latin1").toString("utf8");
  return claves.some(
    (c) => (cabecera !== "" && (iguales(cabecera, c) || iguales(corregida, c))) || (enUrl !== "" && iguales(enUrl, c)),
  );
}

export async function GET(request: Request) {
  if (!process.env.RECORDATORIOS_SECRET && !process.env.CRON_SECRET) {
    return NextResponse.json({ ok: false, error: "Falta RECORDATORIOS_SECRET en el entorno." }, { status: 500 });
  }
  if (!claveValida(request)) {
    // Diagnóstico sin revelar claves: solo largos y si venía la cabecera.
    const cab = request.headers.get("authorization");
    console.log(
      "recordatorios 401:",
      JSON.stringify({
        cabecera: cab === null ? "no llegó" : `llegó (${cab.length} letras, empieza con ${cab.slice(0, 7).replace(/\S$/, (c) => c)}…)`,
        claveEnUrl: new URL(request.url).searchParams.has("clave"),
        largoRecibido: (cab ?? "").replace(/^Bearer\s+/i, "").trim().length,
        largoRECORDATORIOS: process.env.RECORDATORIOS_SECRET?.trim().length ?? null,
        largoCRON: process.env.CRON_SECRET?.trim().length ?? null,
        largoConS: process.env.RECORDATORIOs_SECRET?.trim().length ?? null,
        // Cuántas letras coinciden desde el principio y desde el final (sin mostrar la clave).
        prefijoComun: (() => { const x = (cab ?? "").trim(); const y = process.env.RECORDATORIOS_SECRET?.trim() ?? ""; let n = 0; while (n < x.length && n < y.length && x[n] === y[n]) n++; return n; })(),
        sufijoComun: (() => { const x = (cab ?? "").trim(); const y = process.env.RECORDATORIOS_SECRET?.trim() ?? ""; let n = 0; while (n < x.length && n < y.length && x[x.length - 1 - n] === y[y.length - 1 - n]) n++; return n; })(),
        vercelEmpiezaConBearer: /^Bearer/i.test(process.env.RECORDATORIOS_SECRET?.trim() ?? ""),
        mismasMinusculas: (cab ?? "").trim().toLowerCase() === (process.env.RECORDATORIOS_SECRET?.trim() ?? "").toLowerCase(),
        // ¿Sobra una letra al principio o al final de lo que manda cron-job.org?
        sobraAlFinal: (cab ?? "").trim().slice(0, -1) === process.env.RECORDATORIOS_SECRET?.trim(),
        sobraAlPrincipio: (cab ?? "").trim().slice(1) === process.env.RECORDATORIOS_SECRET?.trim(),
        ultimaLetraRecibida: (cab ?? "").trim().slice(-1) === " " ? "espacio" : /[A-Za-z0-9]/.test((cab ?? "").trim().slice(-1)) ? "letra o número" : "símbolo",
      }),
    );
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const r = await enviarRecordatoriosVencidos();
  return NextResponse.json({ ok: true, ...r });
}
