import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { CotizacionPdf, type DatosPdfCotizacion } from "@/lib/pdf/cotizacion-pdf";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import { descargarImagenCotizacion } from "@/lib/services/cotizaciones";
import { obtenerVersion } from "@/lib/services/cotizacion-versiones";

// El PDF de una versión guardada: se arma con los datos de ese momento (no con los de hoy).
// requireRol("oficina") va dentro de las lecturas: sin sesión redirige al login.
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await ctx.params;
  const v = await obtenerVersion(id, versionId);
  if (!v) return NextResponse.json({ error: "No existe esa versión." }, { status: 404 });
  const d = v.datos;

  const [config, logo] = await Promise.all([obtenerConfiguracion(), readFile(path.join(process.cwd(), "lib/pdf/logo.png"))]);
  const imagenes: DatosPdfCotizacion["imagenes"] = [];
  for (const im of d.imagenes) {
    const data = await descargarImagenCotizacion(im.ruta);
    if (data) imagenes.push({ tipo: im.tipo, data, format: im.ruta.toLowerCase().endsWith(".png") ? "png" : "jpg", pie: im.pie });
  }

  const datos: DatosPdfCotizacion = {
    numero: d.cotizacion.numero,
    fecha: d.cotizacion.fecha,
    validezDias: d.cotizacion.validezDias,
    descripcion: d.cotizacion.descripcion,
    documento: d.cotizacion.documento,
    ivaPct: d.cotizacion.ivaPct,
    anticipoPct: d.cotizacion.anticipoPct,
    incluyeMateriales: d.cotizacion.incluyeMateriales,
    incluyeManoDeObra: d.cotizacion.incluyeManoDeObra,
    melamina: d.cotizacion.melamina,
    espesorMelaminaMm: d.cotizacion.espesorMelaminaMm,
    plazo: d.cotizacion.plazo,
    cliente: d.cliente
      ? {
          nombre: d.cliente.nombre,
          razonSocial: d.cliente.razonSocial,
          rut: d.cliente.rut,
          giro: d.cliente.giro,
          direccion: d.cliente.direccion,
          telefono: d.cliente.telefono,
          email: d.cliente.email,
        }
      : null,
    resultado: d.resultado,
    otros: d.items
      .filter((i) => i.esOtro)
      .map((i) => ({ detalle: i.material, cantidad: i.cantidad, unidad: i.unidad, valorUnitario: i.valorUnitario })),
    negocio: {
      nombre: config.negocioNombre,
      rut: config.negocioRut,
      fono: config.negocioFono,
      correo: config.negocioCorreo,
      transferenciaTitular: config.transferenciaTitular,
      transferenciaRut: config.transferenciaRut,
      transferenciaBanco: config.transferenciaBanco,
      transferenciaTipoCuenta: config.transferenciaTipoCuenta,
      transferenciaNumero: config.transferenciaNumero,
    },
    logo,
    imagenes,
  };

  const pdf = await renderToBuffer(createElement(CotizacionPdf, { d: datos }) as never);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${d.cotizacion.numero} - versión ${v.numero}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
