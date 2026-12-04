"use client";

import { useActionState, useState } from "react";
import { actualizarItemAction, agregarOpcionAction, marcarCompradoAction } from "./actions";
import type { EstadoItem } from "@/lib/services/lista-compras";

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const labelClass = "mb-1 block text-sm font-medium text-foreground";
const botonClass =
  "rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60";

const Mensajes = ({ state }: { state: { error?: string; ok?: boolean } | undefined }) => (
  <>
    {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
    {state?.ok && <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">Guardado.</p>}
  </>
);

export function ItemForm({
  id,
  categorias,
  initial,
  estados,
}: {
  id: string;
  categorias: string[];
  initial: {
    nombre: string;
    categoria: string;
    necesidad: string | null;
    estado: EstadoItem;
    esperaHasta: string | null;
    notas: string | null;
  };
  estados: { valor: EstadoItem; texto: string }[];
}) {
  const [state, formAction, pending] = useActionState(actualizarItemAction.bind(null, id), undefined);
  return (
    <form action={formAction} className="space-y-4">
      <section className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className={labelClass}>Qué necesitas</label>
          <input name="nombre" required defaultValue={initial.nombre} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Categoría</label>
          <input name="categoria" list="categorias-ficha" defaultValue={initial.categoria} className={inputClass} />
          <datalist id="categorias-ficha">
            {categorias.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="sm:col-span-3">
          <label className={labelClass}>¿Para qué lo necesitas?</label>
          <textarea name="necesidad" rows={2} defaultValue={initial.necesidad ?? ""} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Estado</label>
          <select name="estado" defaultValue={initial.estado} className={inputClass}>
            {estados.map((e) => (
              <option key={e.valor} value={e.valor}>
                {e.texto}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>No comprar antes del</label>
          <input type="date" name="esperaHasta" defaultValue={initial.esperaHasta ?? ""} className={inputClass} />
        </div>
        <div className="sm:col-span-3">
          <label className={labelClass}>Notas</label>
          <textarea name="notas" rows={2} defaultValue={initial.notas ?? ""} className={inputClass} />
        </div>
      </section>
      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={botonClass}>
        {pending ? "Guardando..." : "Guardar cambios"}
      </button>
    </form>
  );
}

export function OpcionForm({ itemId }: { itemId: string }) {
  const [state, formAction, pending] = useActionState(agregarOpcionAction.bind(null, itemId), undefined);
  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <h3 className="text-sm font-semibold text-foreground">Sumar una opción</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input name="proveedor" required placeholder="Dónde (Sodimac, MercadoLibre...)" className={inputClass} />
        <input name="precio" inputMode="numeric" placeholder="Precio (ej: 45.990)" className={inputClass} />
        <input name="enlace" placeholder="Enlace (opcional)" className={inputClass} />
        <div className="sm:col-span-3">
          <input name="nota" placeholder="Nota (marca, garantía, despacho...)" className={inputClass} />
        </div>
      </div>
      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={botonClass}>
        {pending ? "Sumando..." : "Sumar opción"}
      </button>
    </form>
  );
}

export function CompradoForm({
  itemId,
  ambito,
  sugerido,
  categorias,
  trabajos,
}: {
  itemId: string;
  ambito: "negocio" | "personal";
  sugerido: number | null;
  categorias: { id: string; nombre: string }[];
  trabajos: { id: string; numero: string; cliente: string | null }[];
}) {
  const [state, formAction, pending] = useActionState(marcarCompradoAction.bind(null, itemId), undefined);
  const [anotar, setAnotar] = useState(true);
  const negocio = ambito === "negocio";
  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <div>
        <label className={labelClass}>Precio pagado</label>
        <input
          name="precioPagado"
          inputMode="numeric"
          defaultValue={sugerido != null ? String(sugerido) : ""}
          placeholder="ej: 45990"
          className={`${inputClass} sm:max-w-xs`}
        />
      </div>

      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" name="anotarGasto" checked={anotar} onChange={(e) => setAnotar(e.target.checked)} />
        Anotarlo también como gasto {negocio ? "del negocio" : "personal"}
      </label>

      {anotar && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Categoría del gasto</label>
            <select name="categoriaMovimientoId" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                — Elige —
              </option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Forma de pago</label>
            <select name="tipoPago" defaultValue="transferencia" className={inputClass}>
              <option value="transferencia">Transferencia</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="efectivo">Efectivo</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
          {negocio && (
            <>
              <div>
                <label className={labelClass}>Documento</label>
                <select name="tipoDocumento" defaultValue="boleta" className={inputClass}>
                  <option value="factura">Factura (se anota el neto)</option>
                  <option value="boleta">Boleta</option>
                  <option value="sin_documento">Sin documento</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>¿A qué va?</label>
                <select name="cotizacionId" defaultValue="" className={inputClass}>
                  <option value="">Gasto del taller (herramientas, mejoras)</option>
                  {trabajos.map((t) => (
                    <option key={t.id} value={t.id}>
                      Trabajo {t.numero}
                      {t.cliente ? ` · ${t.cliente}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      )}

      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={botonClass}>
        {pending ? "Guardando..." : "Marcar como comprado"}
      </button>
    </form>
  );
}
