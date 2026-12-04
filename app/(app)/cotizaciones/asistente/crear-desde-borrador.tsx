"use client";

import { useActionState } from "react";
import { crearDesdeBorradorAction } from "./actions";

export function CrearDesdeBorrador({
  conversacionId,
  clientes,
  sinPrecio,
}: {
  conversacionId: string;
  clientes: { id: string; nombre: string }[];
  sinPrecio: number;
}) {
  const [state, formAction, pending] = useActionState(crearDesdeBorradorAction.bind(null, conversacionId), undefined);
  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-foreground">Cliente</label>
        <select
          name="clienteId"
          defaultValue=""
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        >
          <option value="">— Elegir después —</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      {sinPrecio > 0 && (
        <p className="text-xs text-warning">
          {sinPrecio} material{sinPrecio === 1 ? "" : "es"} sin precio: quedará{sinPrecio === 1 ? "" : "n"} en $0 para que lo completes en la cotización.
        </p>
      )}
      {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Creando..." : "Crear cotización con este borrador"}
      </button>
      <p className="text-xs text-muted">Se crea en estado borrador: la revisas y la ajustas antes de enviarla.</p>
    </form>
  );
}
