// Datos del negocio en un solo lugar: nombre, dueño, asistente y prefijo de las
// cotizaciones. Cambiar aquí cambia la app, el PDF y el asistente.
export const MARCA = {
  negocio: "Mi Negocio Eléctrico",
  nombreCorto: "Mi Negocio",
  tagline: "INSTALACIONES ELÉCTRICAS · ENERGÍA SOLAR",
  rubro: "instalaciones eléctricas y sistemas fotovoltaicos",
  ciudad: "Chile",
  dueno: "el dueño",
  asistente: "Volta",
  // Las cotizaciones se numeran PREFIJO-AAAA-NNN.
  prefijoCotizacion: "COT",
} as const;
