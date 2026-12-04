// Valor de la UF en pesos para una fecha, desde mindicador.cl (API publica,
// sin clave, con los datos del Banco Central). Devuelve null si no se pudo
// obtener: quien llama debe dejar que la persona lo escriba a mano.
export async function valorUf(fechaIso: string): Promise<number | null> {
  const [anio, mes, dia] = fechaIso.split("-");
  if (!anio || !mes || !dia) return null;
  try {
    const r = await fetch(`https://mindicador.cl/api/uf/${dia}-${mes}-${anio}`, {
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 3600 },
    });
    if (!r.ok) return null;
    const datos = (await r.json()) as { serie?: { valor: number }[] };
    const valor = datos.serie?.[0]?.valor;
    return typeof valor === "number" && valor > 0 ? valor : null;
  } catch {
    return null;
  }
}
