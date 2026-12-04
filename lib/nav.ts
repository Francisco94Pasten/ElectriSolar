import { MARCA } from "@/lib/marca";
import type { Rol } from "@/lib/auth/dal";

// Fuente unica de la navegacion — el Sidebar y los accesos de Inicio
// (app/(app)/dashboard/page.tsx) leen de aca, asi un modulo nuevo se
// agrega en un solo lugar y aparece en los dos.
//
// Sin "implemented: true" el item se ve apagado, con el cartel de
// "proximamente": deja a la vista el mapa completo de lo que viene
// mientras se construye por partes.
export const NIVEL_ROL: Record<Rol, number> = { taller: 0, oficina: 1, administrador: 2 };

export type NavItem = {
  label: string;
  href: string;
  // Rol minimo para ver el item — sin definir = lo ve cualquiera.
  minRol?: Rol;
  implemented?: boolean;
};

export type NavGroup = {
  label: string | null;
  items: NavItem[];
};

export const NAV: NavGroup[] = [
  {
    label: null,
    items: [
      { label: "Inicio", href: "/dashboard", implemented: true },
      { label: `${MARCA.asistente} (asistente)`, href: "/asistente", minRol: "administrador", implemented: true },
    ],
  },
  {
    label: "Trabajos",
    items: [
      { label: "Cotizaciones", href: "/cotizaciones", implemented: true },
      { label: "Asistente de cotizaciones", href: "/cotizaciones/asistente", implemented: true },
      { label: "Compras por trabajo", href: "/compras", implemented: true },
      { label: "Clientes", href: "/clientes", implemented: true },
      { label: "Catalogo de precios", href: "/materiales" },
      { label: "Proveedores", href: "/proveedores", implemented: true },
    ],
  },
  {
    label: "Contabilidad",
    items: [
      { label: "Ventas", href: "/flujos/ingresos", implemented: true },
      { label: "Compras y gastos", href: "/flujos/egresos", implemented: true },
      { label: "Gastos fijos", href: "/flujos/gastos-fijos", implemented: true },
      { label: "Reportes", href: "/flujos/reportes", implemented: true },
      { label: "F29 del mes", href: "/f29", implemented: true },
    ],
  },
  {
    label: "Personal",
    items: [
      { label: "Mis gastos", href: "/personal", minRol: "administrador", implemented: true },
      { label: "Gastos fijos personales", href: "/personal/fijos", minRol: "administrador", implemented: true },
      { label: "Por confirmar (bancos)", href: "/bandeja", minRol: "administrador", implemented: true },
    ],
  },
  {
    label: "Compras e inventario",
    items: [
      { label: "Compras (facturas y boletas)", href: "/compras/facturas", minRol: "administrador", implemented: true },
      { label: "Inventario de remanentes", href: "/inventario", minRol: "administrador", implemented: true },
    ],
  },
  {
    label: "Lista de compras",
    items: [{ label: "Por comprar", href: "/lista-compras", implemented: true }],
  },
  {
    label: "Redes sociales",
    items: [{ label: "Publicaciones", href: "/redes", implemented: true }],
  },
  {
    label: "Configuracion",
    items: [
      { label: "Datos y reglas", href: "/configuracion/negocio", implemented: true },
      {
        label: "Usuarios",
        href: "/configuracion/usuarios",
        minRol: "administrador",
        implemented: true,
      },
      {
        label: "Respaldos",
        href: "/configuracion/respaldos",
        minRol: "administrador",
        implemented: true,
      },
    ],
  },
];

export function puedeVerNav(rol: Rol, minRol?: Rol) {
  return !minRol || NIVEL_ROL[rol] >= NIVEL_ROL[minRol];
}
