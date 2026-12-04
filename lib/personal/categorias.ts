// Las categorias no tienen una marca de "personal": se reconocen por el
// nombre con que se sembraron ("Personal: supermercado", "Retiro del negocio
// (personal)"). Una sola funcion para que todo el codigo use la misma regla.
export function esCategoriaPersonal(nombre: string) {
  return /^personal:/i.test(nombre) || /\(personal\)\s*$/i.test(nombre) || /^retiro del negocio/i.test(nombre);
}
