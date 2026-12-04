import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import { resumenPorCategoria, flujoMensual } from "@/lib/services/reportes";

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

// Route Handler (no Server Action) para poder devolver el binario del
// Excel con Content-Disposition, igual que la plantilla de importacion.
export async function GET(request: NextRequest) {
  const desde = request.nextUrl.searchParams.get("desde");
  const hasta = request.nextUrl.searchParams.get("hasta");
  const anio = Number(request.nextUrl.searchParams.get("anio")) || new Date().getFullYear();

  if (!desde || !hasta) {
    return NextResponse.json({ error: "Faltan desde/hasta" }, { status: 400 });
  }

  const [resumen, mensual] = await Promise.all([
    resumenPorCategoria(desde, hasta),
    flujoMensual(anio),
  ]);

  const wb = new ExcelJS.Workbook();

  const wsResumen = wb.addWorksheet("Resumen por categoria");
  wsResumen.addRow(["Tipo", "Categoria", "Total"]).font = { bold: true };
  resumen.ingresos.forEach((r) => wsResumen.addRow(["Ingreso", r.categoria, r.total]));
  resumen.egresos.forEach((r) => wsResumen.addRow(["Egreso", r.categoria, r.total]));
  wsResumen.addRow([]);
  wsResumen.addRow(["", "Total ingresos", resumen.totalIngresos]);
  wsResumen.addRow(["", "Total egresos", resumen.totalEgresos]);
  wsResumen.addRow(["", "Resultado", resumen.totalIngresos - resumen.totalEgresos]);
  wsResumen.columns.forEach((c) => (c.width = 24));

  const wsMensual = wb.addWorksheet(`Flujo anual ${anio}`);
  wsMensual.addRow(["Mes", "Ingresos", "Egresos", "Resultado"]).font = { bold: true };
  mensual.forEach((m) =>
    wsMensual.addRow([MESES[m.mes - 1], m.ingresos, m.egresos, m.ingresos - m.egresos]),
  );
  wsMensual.columns.forEach((c) => (c.width = 16));

  const buffer = await wb.xlsx.writeBuffer();

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="reporte_${desde}_a_${hasta}.xlsx"`,
    },
  });
}
