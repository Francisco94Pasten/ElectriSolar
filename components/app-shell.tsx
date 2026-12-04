"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import type { Rol } from "@/lib/auth/dal";
import { Sidebar } from "./sidebar";
import { NavProgressProvider } from "./nav-progress";

export function AppShell({
  rol,
  nombre,
  logoutSlot,
  notificacionesSlot,
  children,
}: {
  rol: Rol;
  nombre: string;
  logoutSlot: ReactNode;
  notificacionesSlot?: ReactNode;
  children: ReactNode;
}) {
  const [menuAbierto, setMenuAbierto] = useState(false);

  return (
    <NavProgressProvider>
    <div className="flex min-h-screen bg-background">
      <Sidebar
        rol={rol}
        nombre={nombre}
        abierto={menuAbierto}
        onCerrar={() => setMenuAbierto(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-3 sm:justify-end sm:px-6">
          <button
            type="button"
            onClick={() => setMenuAbierto(true)}
            aria-label="Abrir menu"
            className="rounded-md border border-border p-1.5 text-foreground sm:hidden"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3 5h14M3 10h14M3 15h14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <div className="flex items-center gap-3">
            {notificacionesSlot}
            <Link
              href="/mi-cuenta"
              className="text-sm text-muted hover:text-accent hover:underline"
            >
              Mi cuenta
            </Link>
            {logoutSlot}
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
    </NavProgressProvider>
  );
}
