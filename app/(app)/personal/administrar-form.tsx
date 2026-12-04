"use client";

import { useActionState, useEffect, useRef } from "react";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import {
  crearCategoriaPersonalAction,
  crearCuentaPersonalAction,
  quitarCategoriaPersonalAction,
  quitarCuentaPersonalAction,
} from "./actions";

type Opcion = { id: string; nombre: string };
type Tipo = "egreso" | "ingreso" | "transferencia";

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-xs text-muted";
const botonClass =
  "rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60";

function Lista({
  titulo,
  items,
  quitar,
}: {
  titulo: string;
  items: Opcion[];
  quitar: (id: string) => Promise<void>;
}) {
  return (
    <div>
      <p className="mb-1 text-xs uppercase tracking-wide text-muted">{titulo}</p>
      <ul className="space-y-1">
        {items.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-sm text-foreground">
            <span>{c.nombre}</span>
            <form action={quitar.bind(null, c.id)}>
              <ConfirmSubmitButton
                className="text-xs text-danger hover:underline"
                confirmMessage={`¿Quitar "${c.nombre}" de las opciones? Lo ya anotado se conserva.`}
              >
                Quitar
              </ConfirmSubmitButton>
            </form>
          </li>
        ))}
        {items.length === 0 && <li className="text-sm text-muted">Ninguna.</li>}
      </ul>
    </div>
  );
}

export function AdministrarForm({
  egresos,
  ingresos,
  transferencias,
  cuentas,
}: {
  egresos: Opcion[];
  ingresos: Opcion[];
  transferencias: Opcion[];
  cuentas: Opcion[];
}) {
  const [stateCat, actionCat, pendingCat] = useActionState(crearCategoriaPersonalAction, undefined);
  const [stateCta, actionCta, pendingCta] = useActionState(crearCuentaPersonalAction, undefined);
  const catRef = useRef<HTMLFormElement>(null);
  const ctaRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (stateCat?.ok) catRef.current?.reset();
  }, [stateCat]);
  useEffect(() => {
    if (stateCta?.ok) ctaRef.current?.reset();
  }, [stateCta]);

  return (
    <details className="rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-foreground">
        Categorías y cuentas
      </summary>
      <div className="space-y-5 border-t border-border p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <form ref={catRef} action={actionCat} className="space-y-3">
            <p className="text-sm font-medium text-foreground">Nueva categoría</p>
            <div>
              <label className={labelClass}>Tipo</label>
              <select name="tipo" defaultValue="egreso" className={inputClass}>
                <option value="egreso">Egreso</option>
                <option value="ingreso">Ingreso</option>
                <option value="transferencia">Transferencia entre mis cuentas</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Nombre</label>
              <input name="nombre" required placeholder="Ej: Mascotas" className={inputClass} />
            </div>
            {stateCat?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{stateCat.error}</p>}
            {stateCat?.ok && <p className="text-sm text-success">{stateCat.mensaje}</p>}
            <button type="submit" disabled={pendingCat} className={botonClass}>
              {pendingCat ? "Guardando..." : "Crear categoría"}
            </button>
          </form>

          <form ref={ctaRef} action={actionCta} className="space-y-3">
            <p className="text-sm font-medium text-foreground">Nueva cuenta</p>
            <div>
              <label className={labelClass}>Nombre</label>
              <input name="nombre" required placeholder="Ej: Banco de Chile Cta. Cte." className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Tipo</label>
              <select name="tipo" defaultValue="cuenta" className={inputClass}>
                <option value="cuenta">Cuenta (corriente, ahorro, efectivo)</option>
                <option value="tarjeta">Tarjeta de crédito</option>
                <option value="linea">Línea de crédito</option>
              </select>
            </div>
            {stateCta?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{stateCta.error}</p>}
            {stateCta?.ok && <p className="text-sm text-success">{stateCta.mensaje}</p>}
            <button type="submit" disabled={pendingCta} className={botonClass}>
              {pendingCta ? "Guardando..." : "Crear cuenta"}
            </button>
          </form>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <Lista titulo="Egresos" items={egresos} quitar={quitarCategoriaPersonalAction.bind(null, "egreso" as Tipo)} />
          <Lista titulo="Ingresos" items={ingresos} quitar={quitarCategoriaPersonalAction.bind(null, "ingreso" as Tipo)} />
          <Lista
            titulo="Transferencias"
            items={transferencias}
            quitar={quitarCategoriaPersonalAction.bind(null, "transferencia" as Tipo)}
          />
          <Lista titulo="Cuentas" items={cuentas} quitar={quitarCuentaPersonalAction} />
        </div>
      </div>
    </details>
  );
}
