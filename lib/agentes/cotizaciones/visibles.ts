// Convierte los mensajes guardados (formato de la API, con llamadas a
// herramientas y bloques de razonamiento) en lo que se muestra en el chat:
// lo que dijo el dueño, lo que respondio el asistente y, en chico, lo que fue
// a buscar. Sin "server-only": es solo darle forma a datos.

export type Visible = {
  rol: "usuario" | "asistente";
  texto: string;
  archivos: string[];
  acciones: string[];
};

type Bloque = Record<string, unknown>;

function accion(nombre: string, entrada: Record<string, unknown>): string | null {
  switch (nombre) {
    case "buscar_precios":
      return `Buscó precios: «${String(entrada.consulta ?? "")}»`;
    case "buscar_cotizaciones_parecidas":
      return `Buscó trabajos parecidos: «${String(entrada.consulta ?? "")}»`;
    case "ver_cotizacion":
      return `Revisó la cotización ${String(entrada.numero ?? "")}`;
    case "listar_proveedores":
      return "Revisó los proveedores";
    case "reglas_del_negocio":
      return "Consultó las reglas del negocio";
    case "entregar_borrador":
      return "Armó el borrador";
    default:
      return null;
  }
}

export function aVisibles(mensajes: { role: string; content: string | Bloque[] }[]): Visible[] {
  const salida: Visible[] = [];
  for (const m of mensajes) {
    if (m.role === "user") {
      if (typeof m.content === "string") {
        salida.push({ rol: "usuario", texto: m.content, archivos: [], acciones: [] });
        continue;
      }
      // Los mensajes que solo traen resultados de herramientas no se muestran.
      if (m.content.every((b) => b.type === "tool_result")) continue;
      salida.push({
        rol: "usuario",
        texto: m.content.filter((b) => b.type === "text").map((b) => String(b.text)).join("\n"),
        archivos: m.content.filter((b) => b.type === "archivo_ref").map((b) => String(b.nombre)),
        acciones: [],
      });
      continue;
    }

    // Respuesta del asistente: varios pasos seguidos (busca, responde, busca...)
    // se juntan en una sola burbuja.
    const previo = salida[salida.length - 1];
    const burbuja: Visible =
      previo && previo.rol === "asistente" ? previo : { rol: "asistente", texto: "", archivos: [], acciones: [] };
    if (burbuja !== previo) salida.push(burbuja);
    const bloques = typeof m.content === "string" ? [{ type: "text", text: m.content } as Bloque] : m.content;
    for (const b of bloques) {
      if (b.type === "text" && String(b.text).trim()) {
        burbuja.texto += (burbuja.texto ? "\n\n" : "") + String(b.text).trim();
      } else if (b.type === "tool_use") {
        const a = accion(String(b.name), (b.input ?? {}) as Record<string, unknown>);
        if (a) burbuja.acciones.push(a);
      }
    }
  }
  return salida;
}
