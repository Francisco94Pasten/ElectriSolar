"use client";

import { useActionState, useRef, useEffect } from "react";
import { cambiarMiPassword } from "@/lib/auth/actions";

export function CambiarPasswordForm() {
  const [state, formAction, pending] = useActionState(
    cambiarMiPassword,
    undefined,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  const inputClass =
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
  const labelClass = "mb-1 block text-sm font-medium text-foreground";

  return (
    <form
      ref={formRef}
      action={formAction}
      className="max-w-sm space-y-4 rounded-lg border border-border bg-surface p-4"
    >
      <div>
        <label className={labelClass}>Contrasena actual</label>
        <input
          name="passwordActual"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Contrasena nueva</label>
        <input
          name="passwordNueva"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Confirmar contrasena nueva</label>
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={inputClass}
        />
      </div>

      {state?.error && (
        <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          Contrasena actualizada.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Guardando..." : "Cambiar contrasena"}
      </button>
    </form>
  );
}
