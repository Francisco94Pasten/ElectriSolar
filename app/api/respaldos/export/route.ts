import { NextResponse } from "next/server";
import { generarRespaldoCompleto } from "@/lib/services/respaldos";
import { hoyEnChile } from "@/lib/fechas";

// Route Handler (no Server Action) para devolver el binario del Excel
// con Content-Disposition, mismo patron que reportes/export/route.ts.
// requireRol("administrador") corre dentro de generarRespaldoCompleto.
export async function GET() {
  const buffer = await generarRespaldoCompleto();
  const fecha = hoyEnChile();

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="respaldo-${fecha}.xlsx"`,
    },
  });
}
