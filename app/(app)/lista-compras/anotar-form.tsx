"use client";

import { useActionState, useEffect, useRef } from "react";
import { crearItemAction } from "./actions";
import type { Ambito } from "@/lib/services/lista-compras";

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

export function AnotarForm({
  ambito,
  categorias,
  diasEspera,
}: {
  ambito: Ambito;
  categorias: string[];
  diasEspera: number;
}) {
  const [state, formAction, pending] = useActionState(crearItemAction.bind(null, ambito), undefined);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} action={formAction} className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold text-foreground">Anotar una necesidad</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <input name="nombre" required placeholder="¿Qué necesitas? (ej: sierra circular)" className={inputClass} />
        </div>
        <div>
          <input name="categoria" list="categorias-lista" placeholder="Categoría" className={inputClass} />
          <datalist id="categorias-lista">
            {categorias.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="sm:col-span-3">
          <input
            name="necesidad"
            placeholder="¿Para qué la necesitas? (qué problema resuelve)"
            className={inputClass}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Anotando..." : "Anotar"}
        </button>
        {diasEspera > 0 && (
          <p className="text-xs text-muted">
            Queda en espera {diasEspera} días antes de poder comprarlo. Mientras, investigas proveedor y precio con calma.
          </p>
        )}
      </div>
      {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
    </form>
  );
}
