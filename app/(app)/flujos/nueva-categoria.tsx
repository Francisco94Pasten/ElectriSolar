"use client";

import { useActionState, useRef } from "react";
import { crearCategoriaNegocioAction } from "./actions";

// Crear una categoría nueva sin salir de Ingresos o Egresos.
export function NuevaCategoria({ tipo }: { tipo: "ingreso" | "egreso" }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(async (prev: { error?: string; ok?: boolean } | undefined, fd: FormData) => {
    const r = await crearCategoriaNegocioAction(tipo, prev, fd);
    if (r.ok) formRef.current?.reset();
    return r;
  }, undefined);

  return (
    <details className="rounded-lg border border-border bg-surface px-4 py-3">
      <summary className="cursor-pointer text-sm text-accent">+ Crear una categoría de {tipo === "ingreso" ? "ingreso" : "egreso"}</summary>
      <form ref={formRef} action={formAction} className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <label className="mb-1 block text-xs text-muted">Nombre de la categoría</label>
          <input
            name="nombre"
            placeholder={tipo === "ingreso" ? "Ej: Arriendo de herramientas" : "Ej: Combustible"}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Creando..." : "Crear"}
        </button>
        {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        {state?.ok && <span className="text-sm text-success">Creada: ya aparece en el formulario de abajo.</span>}
      </form>
    </details>
  );
}
