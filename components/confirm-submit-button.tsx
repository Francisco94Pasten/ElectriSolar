"use client";

import type { ReactNode } from "react";

// Boton de submit que pide confirmacion antes de disparar el Server
// Action del <form> que lo envuelve — pensado para acciones de Eliminar,
// irreversibles. Se puede dejar caer dentro de cualquier <form
// action={...}> ya existente (server o client component), sin convertir
// el resto de la pantalla a client component.
export function ConfirmSubmitButton({
  children,
  confirmMessage = "¿Confirmas que quieres eliminar esto? Esta accion no se puede deshacer.",
  className,
}: {
  children: ReactNode;
  confirmMessage?: string;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!confirm(confirmMessage)) {
          e.preventDefault();
        }
      }}
    >
      {children}
    </button>
  );
}
