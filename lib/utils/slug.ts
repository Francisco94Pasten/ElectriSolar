// Usado para generar la "clave" de un atributo dinamico a partir de su
// nombre visible (ej. "Diametro Pinon" -> "diametro_pinon").
export function slugify(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "") // quita tildes
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}
