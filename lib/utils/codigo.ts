// El codigo propio debe quedar "limpio, sin espacios/guiones" (regla del
// prompt original) para que el buscador y la importacion masiva no fallen
// por variaciones de formato (ej. "GA-027" vs "GA 027" vs "GA027").
export function normalizarCodigoPropio(codigo: string) {
  return codigo.trim().toUpperCase().replace(/[\s-]+/g, "");
}
