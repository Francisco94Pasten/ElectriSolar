"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { solicitarRecuperacion } from "@/lib/auth/actions";

export function RecuperarForm() {
  const [state, formAction, pending] = useActionState(
    solicitarRecuperacion,
    undefined,
  );
  const searchParams = useSearchParams();
  const linkInvalido = searchParams.get("error") === "link_invalido";

  return (
    <div className="rounded-lg border border-border bg-surface p-6 shadow-sm">
      {state?.ok ? (
        <p className="text-sm text-foreground">
          Si el email esta registrado, te enviamos un link para definir una
          nueva contrasena. Revisa tu correo (y la carpeta de spam).
        </p>
      ) : (
        <form action={formAction} className="space-y-4">
          <p className="text-sm text-muted">
            Ingresa tu email y te enviaremos un link para definir una nueva
            contrasena.
          </p>

          <div>
            <label
              htmlFor="email"
              className="mb-1 block text-sm font-medium text-foreground"
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
            />
          </div>

          {linkInvalido && (
            <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
              El link ya no es valido o expiro. Pide uno nuevo.
            </p>
          )}
          {state?.error && (
            <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
              {state.error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            {pending ? "Enviando..." : "Enviar link de recuperacion"}
          </button>
        </form>
      )}

      <Link
        href="/login"
        className="mt-4 block text-center text-sm text-muted hover:text-accent hover:underline"
      >
        &larr; Volver al inicio de sesion
      </Link>
    </div>
  );
}
