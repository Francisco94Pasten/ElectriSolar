"use server";

import {
  previsualizarRestauracion,
  restaurarBackup,
  type ResumenRestauracion,
} from "@/lib/services/respaldos";

export type RestauracionState =
  | { etapa: "error"; error: string }
  | { etapa: "preview"; resumen: ResumenRestauracion }
  | { etapa: "confirmado"; filasInsertadas: number }
  | undefined;

// Un solo Server Action para las dos etapas (previsualizar/confirmar) —
// el mismo <form> se reenvia dos veces con el mismo archivo, cambiando
// solo el campo oculto "etapa". Evita depender de dos useActionState
// distintos con formAction por boton dentro del mismo form, que en la
// practica no disparaba el segundo envio de forma confiable.
export async function restauracionAction(
  _prevState: RestauracionState,
  formData: FormData,
): Promise<RestauracionState> {
  // El archivo llega como base64 en un campo oculto (leido del lado del
  // cliente al elegirlo), no como <input type="file"> directo: el
  // navegador vacia ese input despues de cada submit, lo que bloqueaba
  // en silencio (validacion nativa) el segundo envio de "Confirmar".
  const base64 = formData.get("archivoBase64");
  if (typeof base64 !== "string" || !base64) {
    return { etapa: "error", error: "Selecciona un archivo Excel." };
  }
  const buffer = Buffer.from(base64, "base64");

  if (formData.get("etapa") === "confirmar") {
    if (formData.get("confirmacion") !== "RESTAURAR") {
      return { etapa: "error", error: 'Escribe "RESTAURAR" para confirmar.' };
    }
    try {
      const resultado = await restaurarBackup(buffer);
      return { etapa: "confirmado", filasInsertadas: resultado.filasInsertadas };
    } catch (e) {
      return { etapa: "error", error: e instanceof Error ? e.message : "No se pudo restaurar el respaldo." };
    }
  }

  try {
    const resumen = await previsualizarRestauracion(buffer);
    return { etapa: "preview", resumen };
  } catch (e) {
    return { etapa: "error", error: e instanceof Error ? e.message : "No se pudo leer el archivo." };
  }
}
