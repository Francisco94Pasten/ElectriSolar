import { MARCA } from "@/lib/marca";
import type { MetadataRoute } from "next";

// Para poder INSTALAR la intranet como aplicacion en el celular (2026-10-09).
// Sin este archivo Chrome solo ofrece "Crear acceso directo", que abre
// una pestana del navegador; con el, "Instalar" la deja con icono propio y
// a pantalla completa. Tiene que estar en PUBLIC_PATHS del proxy: Chrome lo
// pide sin sesion y si lo redirige al login no lo puede leer.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: MARCA.negocio,
    short_name: MARCA.nombreCorto,
    description: `Cotizaciones, compras y contabilidad de ${MARCA.negocio}`,
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#101217",
    theme_color: "#101217",
    // Dos cosas distintas que se ven distinto (2026-10-13):
    //
    // - El ICONO del escritorio del celular sale del "maskable", que
    //   Android recorta a un circulo. Por eso ahi van solo las rayitas:
    //   las letras no sobreviven al recorte.
    // - La PANTALLA DE INICIO (mientras carga) usa el icono "any" mas
    //   grande sobre background_color, sin recortar. Ahi si cabe el logo
    //   completo con las letras, que es lo que se pidio.
    //
    // app-inicio-512.png lo arma scripts/generar-icono-inicio.mjs a partir
    // del logo blanco, el mismo del menu lateral.
    icons: [
      { src: "/app-icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-inicio-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
