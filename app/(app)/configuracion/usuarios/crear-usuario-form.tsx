"use client";

import { useActionState, useRef, useEffect } from "react";
import { crearUsuarioAction } from "./actions";

export function CrearUsuarioForm() {
  const [state, formAction, pending] = useActionState(
    crearUsuarioAction,
    undefined,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2"
    >
      <div>
        <label className="mb-1 block text-sm font-medium text-foreground">
          Nombre
        </label>
        <input
          name="nombre"
          required
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-foreground">
          Email
        </label>
        <input
          name="email"
          type="email"
          required
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-foreground">
          Contrasena inicial
        </label>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-foreground">
          Rol
        </label>
        <select
          name="rol"
          defaultValue="oficina"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        >
          <option value="taller">Taller</option>
          <option value="oficina">Oficina</option>
          <option value="administrador">Administrador</option>
        </select>
      </div>

      {state?.error && (
        <p className="sm:col-span-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="sm:col-span-2 rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          Usuario creado.
        </p>
      )}

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Creando..." : "Crear usuario"}
        </button>
      </div>
    </form>
  );
}
