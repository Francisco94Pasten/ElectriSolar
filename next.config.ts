import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El logo del PDF se lee con fs en tiempo de ejecucion: sin esto Vercel no
  // lo incluye en la funcion y el PDF fallaria solo en produccion.
  outputFileTracingIncludes: {
    "/api/cotizaciones/[id]/pdf": ["./lib/pdf/logo.png"],
  },
  experimental: {
    // Default de Next.js es 1MB — la restauracion de un respaldo
    // completo (28 tablas) sube un archivo que facilmente lo supera.
    serverActions: {
      bodySizeLimit: "25mb",
    },
  },

  // Rutas viejas de recepcion (2026-10-08). Al unificar las dos pantallas
  // en /recepcion/nueva y las dos fichas en /recepcion/ot/[id], estas
  // direcciones quedaron sin archivos. Siguen respondiendo porque hay
  // enlaces guardados apuntando ahi: las notificaciones de la campanita
  // (la url queda escrita en la tabla), el historial del navegador de
  // el dueño y de la oficina, y los informes ya emitidos.
  //
  // El orden importa: /nuevo tiene que ir ANTES de la regla con :id, o
  // "nuevo" se interpreta como el id de una OT.
  async redirects() {
    return [
      { source: "/recepcion/bombas-motores/nuevo", destination: "/recepcion/nueva", permanent: false },
      {
        source: "/recepcion/arranques-alternadores/nuevo",
        destination: "/recepcion/nueva",
        permanent: false,
      },
      { source: "/recepcion/bombas-motores", destination: "/recepcion/ots", permanent: false },
      {
        source: "/recepcion/arranques-alternadores",
        destination: "/recepcion/ots",
        permanent: false,
      },
      // :rest* calza tambien con cero segmentos, asi que esta regla cubre
      // la ficha (/[id]) y todo lo que cuelga de ella (/pdf, /cotizacion,
      // /cotizacion/generar, /informe-diagnostico, /informe-post-reparacion).
      {
        source: "/recepcion/bombas-motores/:id/:rest*",
        destination: "/recepcion/ot/:id/:rest*",
        permanent: false,
      },
      {
        source: "/recepcion/arranques-alternadores/:id/:rest*",
        destination: "/recepcion/ot/:id/:rest*",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
