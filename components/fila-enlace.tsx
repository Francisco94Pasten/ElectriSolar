"use client";

import type { MouseEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";

// Lo que ya hace otra cosa dentro de la fila: ahi el clic no abre la ficha.
const INTERACTIVO = "a, button, input, select, textarea, label, summary, [data-sin-enlace]";

// Fila de lista que se abre con un clic en cualquier parte (2026-10-06):
// antes en unas listas habia que apuntar al N° de OT, en otras al nombre
// o al codigo. Los botones, enlaces y casillas de la fila siguen haciendo
// lo suyo. Ctrl/Cmd + clic o el boton del medio abren en otra pestaña,
// igual que un enlace normal. Si se esta seleccionando texto para
// copiarlo, no navega.
export function FilaEnlace({
  href,
  className,
  children,
  como = "tr",
}: {
  href: string;
  className?: string;
  children: ReactNode;
  como?: "tr" | "li" | "div";
}) {
  const router = useRouter();

  function alClic(e: MouseEvent<HTMLElement>) {
    if (e.defaultPrevented) return;
    if ((e.target as HTMLElement).closest(INTERACTIVO)) return;
    if (window.getSelection()?.toString()) return;
    if (e.ctrlKey || e.metaKey || e.button === 1) {
      window.open(href, "_blank", "noopener");
      return;
    }
    if (e.button === 0) router.push(href);
  }

  const props = {
    onClick: alClic,
    onAuxClick: alClic,
    className: `cursor-pointer transition-colors hover:bg-surface-hover ${className ?? ""}`,
  };
  if (como === "li") return <li {...props}>{children}</li>;
  if (como === "div") return <div {...props}>{children}</div>;
  return <tr {...props}>{children}</tr>;
}
