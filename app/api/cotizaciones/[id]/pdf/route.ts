import { MARCA } from "@/lib/marca";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { calcularCotizacion } from "@/lib/cotizaciones/calculo";
import { CotizacionPdf, type DatosPdfCotizacion } from "@/lib/pdf/cotizacion-pdf";
import { obtenerConfiguracion } from "@/lib/services/configuracion";
import {
  descargarImagenCotizacion,
  itemsParaCalculo,
  listarImagenesCotizacion,
  obtenerCotizacion,
  reglasDe,
} from "@/lib/services/cotizaciones";

// Route Handler (no Server Action) para devolver el PDF binario. Las dos
// lecturas de abajo pasan por requireRol("oficina"): sin sesion redirigen
// al login, igual que el resto de la app.
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const cot = await obtenerCotizacion(id);
  if (!cot) return NextResponse.json({ error: "No existe esa cotización." }, { status: 404 });

  const formato = (ruta: string | null) => (ruta?.toLowerCase().endsWith(".png") ? "png" : "jpg");

  const [config, logo, imagenesGuardadas] = await Promise.all([
    obtenerConfiguracion(),
    readFile(path.join(process.cwd(), "lib/pdf/logo.png")),
    listarImagenesCotizacion(cot.id),
  ]);
  const imagenes: DatosPdfCotizacion["imagenes"] = [];
  for (const im of imagenesGuardadas) {
    const data = await descargarImagenCotizacion(im.ruta);
    if (data) imagenes.push({ tipo: im.tipo === "ambientacion" ? "ambientacion" : "vista", data, format: formato(im.ruta), pie: im.pie });
  }

  const datos: DatosPdfCotizacion = {
    numero: cot.numero,
    fecha: cot.fecha,
    validezDias: cot.validezDias,
    descripcion: cot.descripcion,
    documento: cot.documento,
    ivaPct: Number(cot.ivaPct),
    anticipoPct: Number(cot.anticipoPct),
    incluyeMateriales: cot.incluyeMateriales,
    incluyeManoDeObra: cot.incluyeManoDeObra,
    melamina: cot.melamina,
    espesorMelaminaMm: cot.espesorMelaminaMm,
    plazo: cot.plazo,
    cliente: cot.cliente,
    resultado: calcularCotizacion(itemsParaCalculo(cot.items), reglasDe(cot)),
    otros: cot.items
      .filter((i) => i.esOtro)
      .map((i) => ({ detalle: i.material, cantidad: Number(i.cantidad), unidad: i.unidad, valorUnitario: Number(i.valorUnitario) })),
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
      "Content-Disposition": `inline; filename="${cot.numero} - ${MARCA.nombreCorto}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
