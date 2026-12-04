"use client";

import { useActionState } from "react";
import { crearClienteAction, actualizarClienteAction } from "./actions";

export function ClienteForm({
  clienteId,
  initial,
}: {
  clienteId?: string;
  initial?: {
    nombre: string;
    razonSocial: string | null;
    giro: string | null;
    contacto: string | null;
    rut: string | null;
    telefono: string | null;
    direccion: string | null;
    comuna: string | null;
    ciudad: string | null;
    email: string | null;
  };
}) {
  const accion = clienteId
    ? actualizarClienteAction.bind(null, clienteId)
    : crearClienteAction;
  const [state, formAction, pending] = useActionState(accion, undefined);

  const inputClass =
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
  const labelClass = "mb-1 block text-sm font-medium text-foreground";

  return (
    <form
      action={formAction}
      className="grid max-w-2xl grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2"
    >
      <div>
        <label className={labelClass}>Nombre</label>
        <input
          name="nombre"
          required
          defaultValue={initial?.nombre}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>RUT</label>
        <input
          name="rut"
          defaultValue={initial?.rut ?? ""}
          placeholder="12.345.678-9"
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>Razon social (si es empresa)</label>
        <input
          name="razonSocial"
          defaultValue={initial?.razonSocial ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Giro</label>
        <input
          name="giro"
          defaultValue={initial?.giro ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>Contacto (persona en la empresa)</label>
        <input
          name="contacto"
          defaultValue={initial?.contacto ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Telefono</label>
        <input
          name="telefono"
          defaultValue={initial?.telefono ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>Email</label>
        <input
          name="email"
          type="email"
          defaultValue={initial?.email ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Dirección (calle y número)</label>
        <input
          name="direccion"
          defaultValue={initial?.direccion ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Comuna</label>
        <input
          name="comuna"
          defaultValue={initial?.comuna ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Ciudad (sale en el listado de cotizaciones)</label>
        <input
          name="ciudad"
          defaultValue={initial?.ciudad ?? ""}
          className={inputClass}
        />
      </div>

      {state?.error && (
        <p className="sm:col-span-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="sm:col-span-2 rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          Guardado.
        </p>
      )}

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Guardando..." : clienteId ? "Guardar cambios" : "Crear cliente"}
        </button>
      </div>
    </form>
  );
}
