import { requireRol } from "@/lib/auth/dal";
import { RespaldosClient } from "./respaldos-client";

export default async function RespaldosPage() {
  await requireRol("administrador");

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Respaldos</h1>
        <p className="mt-1 text-sm text-muted">
          Exportar toda la información del sistema a un Excel, o restaurar desde uno
          descargado antes. Solo el administrador puede hacer esto.
        </p>
      </div>

      <RespaldosClient />
    </div>
  );
}
