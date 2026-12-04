// Logo provisorio (rayo + nombre). Para cambiarlo: reemplaza public/logo.svg y
// public/icono.svg por los del negocio y corre: node scripts/generar-logos.mjs
import sharp from "sharp";
import fs from "node:fs";

const NOMBRE = process.argv[2] ?? "Mi Negocio";
const AMARILLO = "#f5b301";
const FONDO = "#101217";
const rayo = (x, y, k, color) =>
  `<path transform="translate(${x} ${y}) scale(${k})" d="M60 0 L10 90 H48 L36 160 L100 56 H60 L80 0 Z" fill="${color}"/>`;

const icono = (fondo, margen = 0) => {
  const k = (512 - margen * 2) / 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${fondo ? `<rect width="512" height="512" fill="${FONDO}"/>` : ""}
  <circle cx="256" cy="256" r="${200 * k}" fill="none" stroke="${AMARILLO}" stroke-width="${22 * k}"/>
  ${rayo(256 - 55 * 1.9 * k, 256 - 80 * 1.9 * k, 1.9 * k, AMARILLO)}
</svg>`;
};
const ANCHO = 250 + Math.round(NOMBRE.length * 41);
const logo = (colorTexto) => `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="220" viewBox="0 0 ${ANCHO} 220">
  <circle cx="110" cy="110" r="88" fill="none" stroke="${AMARILLO}" stroke-width="12"/>
  ${rayo(62, 40, 0.88, AMARILLO)}
  <text x="225" y="135" font-family="Arial, Helvetica, sans-serif" font-size="78" font-weight="700" fill="${colorTexto}">${NOMBRE}</text>
</svg>`;

fs.writeFileSync("public/icono.svg", icono(false));
fs.writeFileSync("public/logo.svg", logo("#101217"));
const png = (svg, archivo, ancho) => sharp(Buffer.from(svg)).resize({ width: ancho }).png().toFile(archivo);
await png(logo("#ffffff"), "public/logo-blanco.png", ANCHO);
await png(logo("#101217"), "public/logo-color.png", ANCHO);
await png(logo("#101217"), "lib/pdf/logo.png", ANCHO);
await png(icono(false), "public/logo-icono.png", 512);
await png(icono(false), "public/logo-color-compacto.png", 512);
await png(icono(true), "public/app-icono-192.png", 192);
await png(icono(true), "public/app-inicio-512.png", 512);
await png(icono(true, 70), "public/app-icono-maskable-512.png", 512);
await png(icono(true), "app/icon.png", 256);
console.log("logos listos");
