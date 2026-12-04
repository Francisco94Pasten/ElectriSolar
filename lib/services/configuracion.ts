import { MARCA } from "@/lib/marca";
import "server-only";
import { eq } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { configuracionGeneral } from "@/lib/db/schema";
import { registrarAuditoria } from "@/lib/audit";

export type ConfiguracionInput = {
  margenMaterialesPct: number;
  manoDeObraPct: number;
  anticipoPct: number;
  validezDias: number;
  ivaPct: number;
  ppmPct: number;
  diaVencimientoF29: number;
  usdClp: number;
  agenteTopeMensualUsd: number;
  negocioNombre: string;
  negocioRut?: string | null;
  negocioGiro?: string | null;
  negocioDireccion?: string | null;
  negocioFono?: string | null;
  negocioCorreo?: string | null;
  transferenciaBanco?: string | null;
  transferenciaTipoCuenta?: string | null;
  transferenciaNumero?: string | null;
  transferenciaTitular?: string | null;
  transferenciaRut?: string | null;
};

// La fila unica (id = 1). Si por algun motivo no existe, se crea con los
// valores por defecto del schema.
export async function obtenerConfiguracion() {
  await requireRol("oficina");
  const [fila] = await db
    .select()
    .from(configuracionGeneral)
    .where(eq(configuracionGeneral.id, 1))
    .limit(1);
  if (fila) return fila;
  const [creada] = await db.insert(configuracionGeneral).values({ id: 1 }).returning();
  return creada;
}

export async function actualizarConfiguracion(input: ConfiguracionInput) {
  const session = await requireRol("administrador");
  const t = (v?: string | null) => (v && v.trim() ? v.trim() : null);
  await obtenerConfiguracion();
  await db
    .update(configuracionGeneral)
    .set({
      margenMaterialesPct: String(input.margenMaterialesPct),
      manoDeObraPct: String(input.manoDeObraPct),
      anticipoPct: String(input.anticipoPct),
      validezDias: input.validezDias,
      ivaPct: String(input.ivaPct),
      ppmPct: String(input.ppmPct),
      diaVencimientoF29: input.diaVencimientoF29,
      usdClp: input.usdClp,
      agenteTopeMensualUsd: String(input.agenteTopeMensualUsd),
      negocioNombre: input.negocioNombre.trim() || MARCA.negocio,
      negocioRut: t(input.negocioRut),
      negocioGiro: t(input.negocioGiro),
      negocioDireccion: t(input.negocioDireccion),
      negocioFono: t(input.negocioFono),
      negocioCorreo: t(input.negocioCorreo),
      transferenciaBanco: t(input.transferenciaBanco),
      transferenciaTipoCuenta: t(input.transferenciaTipoCuenta),
      transferenciaNumero: t(input.transferenciaNumero),
      transferenciaTitular: t(input.transferenciaTitular),
      transferenciaRut: t(input.transferenciaRut),
      updatedAt: new Date(),
    })
    .where(eq(configuracionGeneral.id, 1));
  await registrarAuditoria({
    profileId: session.userId,
    accion: "editar_configuracion",
    entidad: "configuracion_general",
    entidadId: "1",
  });
}
