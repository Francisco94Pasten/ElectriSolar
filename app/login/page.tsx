"use client";

import { MARCA } from "@/lib/marca";
import Image from "next/image";
import Link from "next/link";
import { useActionState } from "react";
import { login } from "@/lib/auth/actions";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, undefined);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/logo-blanco.png"
            alt={MARCA.negocio}
            width={220}
            height={143}
            className="h-16 w-auto"
            priority
          />
          <p className="mt-2 text-sm text-muted">{MARCA.tagline}</p>
        </div>

        <form
          action={formAction}
          className="rounded-lg border border-border bg-surface p-6 shadow-sm"
        >
          <div className="space-y-4">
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

            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-sm font-medium text-foreground"
              >
                Contrasena
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
              />
            </div>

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
              {pending ? "Entrando..." : "Entrar"}
            </button>

            <Link
              href="/recuperar"
              className="block text-center text-sm text-muted hover:text-accent hover:underline"
            >
              ¿Olvidaste tu contrasena?
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
