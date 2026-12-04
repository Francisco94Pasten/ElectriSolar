"use client";

import { MARCA } from "@/lib/marca";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { Rol } from "@/lib/auth/dal";
import { NAV, NIVEL_ROL } from "@/lib/nav";
import { NavProgressReporter } from "./nav-progress";

const LABEL_ROL: Record<Rol, string> = {
  administrador: "Administrador",
  oficina: "Oficina",
  taller: "Taller",
};

export function Sidebar({
  rol,
  nombre,
  abierto = false,
  onCerrar,
}: {
  rol: Rol;
  nombre: string;
  // Controla el drawer en pantallas chicas. En sm: y superior el sidebar
  // siempre esta visible y estos props no importan.
  abierto?: boolean;
  onCerrar?: () => void;
}) {
  const pathname = usePathname();
  const puedeVer = (minRol?: Rol) => !minRol || NIVEL_ROL[rol] >= NIVEL_ROL[minRol];

  return (
    <>
      {abierto && (
        <div
          className="fixed inset-0 z-30 bg-black/50 sm:hidden"
          onClick={onCerrar}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-full w-64 shrink-0 flex-col border-r border-border bg-surface transition-transform duration-200 sm:static sm:translate-x-0 ${
          abierto ? "translate-x-0" : "-translate-x-full"
        }`}
      >
      <div className="flex flex-col items-center border-b border-border px-4 py-4">
        <Image
          src="/logo-blanco.png"
          alt={MARCA.negocio}
          width={220}
          height={143}
          className="h-16 w-auto"
          priority
        />
        <p className="mt-2 text-xs text-muted">
          {nombre} · {LABEL_ROL[rol]}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {NAV.map((group) => ({
          ...group,
          items: group.items.filter((item) => puedeVer(item.minRol)),
        }))
          .filter((group) => group.items.length > 0)
          .map((group) => (
          <div key={group.label ?? "root"} className="mb-4">
            {group.label && (
              <p className="mb-1 px-2 text-xs font-bold uppercase tracking-wider text-accent">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items
                .map((item) => {
                  const activo = pathname === item.href;

                  if (!item.implemented) {
                    return (
                      <li key={item.href}>
                        <span className="flex cursor-not-allowed items-center justify-between rounded-md px-2 py-1.5 text-sm text-muted/70">
                          {item.label}
                          <span className="text-[10px] uppercase tracking-wide">
                            Proximamente
                          </span>
                        </span>
                      </li>
                    );
                  }

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onCerrar}
                        className={`block rounded-md px-2 py-1.5 text-sm transition-colors ${
                          activo
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-surface-hover"
                        }`}
                      >
                        {item.label}
                        <NavProgressReporter />
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>
      </aside>
    </>
  );
}
