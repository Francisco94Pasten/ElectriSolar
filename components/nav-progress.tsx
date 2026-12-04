"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useLinkStatus } from "next/link";

const NavProgressContext = createContext<(pending: boolean) => void>(() => {});

// Barra delgada amarilla (color de marca) arriba de toda la pantalla
// mientras una navegacion del sidebar esta en curso — pedido explicito
// del usuario para que quede claro que la pagina esta cargando en vez de
// quedarse "pegada" en silencio. Usa useLinkStatus (Next 15.3+) por cada
// <Link> real via NavProgressReporter, ya que el App Router no expone un
// evento global de "cambio de ruta en curso" directo.
export function NavProgressProvider({ children }: { children: ReactNode }) {
  const [pendientes, setPendientes] = useState(0);
  const reportar = useCallback((pending: boolean) => {
    setPendientes((n) => Math.max(0, n + (pending ? 1 : -1)));
  }, []);

  return (
    <NavProgressContext.Provider value={reportar}>
      <div
        className={`pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 bg-[#FFC60A] transition-opacity duration-150 ${
          pendientes > 0 ? "animate-pulse opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      />
      {children}
    </NavProgressContext.Provider>
  );
}

// Se renderiza como hijo de un <Link> real — useLinkStatus solo funciona
// dentro de un descendiente de Link.
export function NavProgressReporter() {
  const { pending } = useLinkStatus();
  const reportar = useContext(NavProgressContext);

  useEffect(() => {
    if (!pending) return;
    reportar(true);
    return () => reportar(false);
  }, [pending, reportar]);

  return null;
}
