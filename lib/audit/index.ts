import "server-only";
import { db } from "@/lib/db";
import { auditLog } from "@/lib/db/schema";

// Wrapper unico para escribir auditoria — nunca insertar en audit_log a
// mano desde otros modulos, siempre pasar por aca.
export async function registrarAuditoria(params: {
  profileId: string | null;
  accion: string;
  entidad: string;
  entidadId?: string | null;
  detalle?: Record<string, unknown>;
}) {
  await db.insert(auditLog).values({
    profileId: params.profileId,
    accion: params.accion,
    entidad: params.entidad,
    entidadId: params.entidadId ?? null,
    detalle: params.detalle ?? null,
  });
}
