import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { recibirAviso } from "@/lib/services/bandeja";

// Recibe los avisos de los bancos desde el celular (MacroDroid) y desde el
// script de Gmail. No hay sesion: se autentica con una clave secreta
// (BANDEJA_SECRET en Vercel) que va en la cabecera Authorization: Bearer ...
// Solo deja avisos "por confirmar": nada entra a la contabilidad sin que
// el dueño lo confirme en la pantalla.

function claveValida(recibida: string, esperada: string) {
  const a = Buffer.from(recibida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const secreto = process.env.BANDEJA_SECRET;
  if (!secreto) return NextResponse.json({ error: "Falta configurar BANDEJA_SECRET." }, { status: 503 });

  const recibida = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!recibida || !claveValida(recibida, secreto)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  // Dos formas de mandar el aviso:
  //  1. JSON {fuente, titulo?, texto, recibido?, idExterno?} (script de Gmail).
  //  2. Texto plano (lo más fácil en MacroDroid, sin comillas ni escapes): la fuente va
  //     en la dirección (?fuente=falabella_push) y el cuerpo es el texto de la notificación.
  const crudo = await request.text();
  let cuerpo: Record<string, unknown> | null = null;
  if (crudo.trimStart().startsWith("{")) {
    try {
      const j = JSON.parse(crudo);
      if (j && typeof j === "object") cuerpo = j as Record<string, unknown>;
    } catch {
      cuerpo = null;
    }
  }
  if (!cuerpo) {
    // Sin hora del aviso: se usa la de llegada (al minuto) para no confundir dos compras iguales del mismo día.
    cuerpo = {
      fuente: request.nextUrl.searchParams.get("fuente") ?? "",
      // "Probar acción" en MacroDroid manda el cuerpo vacío (no hay notificación):
      // se guarda igual para que la prueba de conexión se vea en la bandeja.
      texto: crudo.trim() ? crudo.slice(0, 2000) : "Prueba de conexión desde el celular (sin texto de notificación).",
      recibido: new Date().toISOString(),
    };
  }

  const texto = [cuerpo.titulo, cuerpo.texto].filter((v) => typeof v === "string" && v).join(" ");
  if (typeof cuerpo.fuente !== "string" || !texto) {
    return NextResponse.json({ error: "Faltan fuente y texto." }, { status: 400 });
  }

  try {
    const resultado = await recibirAviso({
      fuente: cuerpo.fuente,
      texto,
      recibido: typeof cuerpo.recibido === "string" ? cuerpo.recibido : undefined,
      idExterno: typeof cuerpo.idExterno === "string" ? cuerpo.idExterno : undefined,
    });
    return NextResponse.json({ ok: true, resultado });
  } catch {
    return NextResponse.json({ error: "No se pudo registrar el aviso." }, { status: 500 });
  }
}
