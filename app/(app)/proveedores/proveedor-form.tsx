"use client";

import { useActionState } from "react";
import { actualizarProveedorAction, crearProveedorAction } from "./actions";

type Inicial = {
  nombre: string;
  rut: string | null;
  correo: string | null;
  contacto: string | null;
  telefono: string | null;
  direccion: string | null;
  descuentoPct: string | null;
  banco: string | null;
  tipoCuenta: string | null;
  numeroCuenta: string | null;
  titular: string | null;
  rutTitular: string | null;
  activo: boolean;
};

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-sm font-medium text-foreground";

export function ProveedorForm({ proveedorId, initial }: { proveedorId?: string; initial?: Inicial }) {
  const accion = proveedorId ? actualizarProveedorAction.bind(null, proveedorId) : crearProveedorAction;
  const [state, formAction, pending] = useActionState(accion, undefined);

  const campo = (name: keyof Inicial, label: string, opciones?: { type?: string; placeholder?: string; required?: boolean }) => (
    <div>
      <label className={labelClass}>{label}</label>
      <input
        name={name}
        type={opciones?.type}
        required={opciones?.required}
        placeholder={opciones?.placeholder}
        defaultValue={(initial?.[name] as string | null | undefined) ?? ""}
        className={inputClass}
      />
    </div>
  );

  return (
    <form action={formAction} className="max-w-3xl space-y-4">
      <section className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2">
        {campo("nombre", "Nombre", { required: true })}
        {campo("rut", "RUT", { placeholder: "12.345.678-9" })}
        {campo("contacto", "Contacto (persona)")}
        {campo("telefono", "Teléfono")}
        {campo("correo", "Correo", { type: "email" })}
        {campo("direccion", "Dirección")}
        {campo("descuentoPct", "Descuento habitual %", { placeholder: "Ej: 5" })}
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">Datos de transferencia</h2>
        <p className="mb-3 text-xs text-muted">Para revisarlos antes de pagar y no transferir a una cuenta equivocada.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {campo("titular", "Titular")}
          {campo("rutTitular", "RUT del titular")}
          {campo("banco", "Banco")}
          {campo("tipoCuenta", "Tipo de cuenta")}
          {campo("numeroCuenta", "Número de cuenta")}
        </div>
      </section>

      {proveedorId && (
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" name="activo" defaultChecked={initial?.activo ?? true} />
          Activo (si lo desmarcas, deja de aparecer al armar cotizaciones; sus compras anteriores se mantienen)
        </label>
      )}

      {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">Guardado.</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Guardando..." : proveedorId ? "Guardar cambios" : "Crear proveedor"}
      </button>
    </form>
  );
}
