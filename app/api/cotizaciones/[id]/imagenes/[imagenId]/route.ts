import { NextResponse, type NextRequest } from "next/server";
import { descargarImagenCotizacion, obtenerImagenCotizacion } from "@/lib/services/cotizaciones";

// Devuelve una imagen del diseño propuesto de una cotización (para verla en la
// pantalla). La lectura pasa por requireRol("oficina"): sin sesión redirige al login.
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string; imagenId: string }> }) {
  const { id, imagenId } = await ctx.params;
  const im = await obtenerImagenCotizacion(id, imagenId);
  const bytes = im ? await descargarImagenCotizacion(im.ruta) : null;
  if (!im || !bytes) return NextResponse.json({ error: "No existe esa imagen." }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": im.ruta.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
      "Cache-Control": "private, max-age=300",
    },
  });
}
