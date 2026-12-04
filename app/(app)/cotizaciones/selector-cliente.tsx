"use client";

import { useMemo, useState } from "react";

export type ClienteOpcion = { id: string; nombre: string; rut: string | null; lugar: string | null };

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

// Quita tildes y puntos para que "71715" encuentre "71.715.000-7" y "opcion" encuentre "Opción".
const limpiar = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ.]/g, "");

// Cliente de la cotización: se escribe para buscar por nombre, RUT o ciudad y
// se elige de la lista. Muestra el RUT y la ciudad para distinguir clientes
// con el mismo nombre.
export function SelectorCliente({ clientes, inicial }: { clientes: ClienteOpcion[]; inicial: string | null }) {
  const [elegido, setElegido] = useState<ClienteOpcion | null>(() => clientes.find((c) => c.id === inicial) ?? null);
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);

  const coincidencias = useMemo(() => {
    const q = limpiar(texto.trim());
    if (!q) return clientes;
    return clientes.filter((c) => limpiar(`${c.nombre} ${c.rut ?? ""} ${c.lugar ?? ""}`).includes(q));
  }, [clientes, texto]);

  const elegir = (c: ClienteOpcion | null) => {
    setElegido(c);
    setTexto("");
    setAbierto(false);
  };

  return (
    <div className="relative">
      <input type="hidden" form="form-cotizacion" name="clienteId" value={elegido?.id ?? ""} />
      {elegido && !abierto ? (
        <div className="flex items-start justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
          <div className="min-w-0">
            <div className="truncate text-foreground">{elegido.nombre}</div>
            <div className="text-xs text-muted">{[elegido.rut, elegido.lugar].filter(Boolean).join(" · ") || "sin RUT ni ciudad"}</div>
          </div>
          <button type="button" onClick={() => setAbierto(true)} className="shrink-0 text-xs text-accent hover:underline">
            Cambiar
          </button>
        </div>
      ) : (
        <>
          <input
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setAbierto(true);
            }}
            onFocus={() => setAbierto(true)}
            onBlur={() => setTimeout(() => setAbierto(false), 150)}
            placeholder="Escribe nombre, RUT o ciudad…"
            autoComplete="off"
            className={inputClass}
            autoFocus={!!elegido}
          />
          {abierto && (
            <ul className="absolute z-20 mt-1 max-h-72 w-full min-w-64 overflow-auto rounded-md border border-border bg-surface shadow-lg">
              <li>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(null)} className="w-full px-3 py-2 text-left text-sm text-muted hover:bg-surface-hover">
                  — Sin cliente todavía —
                </button>
              </li>
              {coincidencias.map((c) => (
                <li key={c.id}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(c)} className="w-full px-3 py-2 text-left hover:bg-surface-hover">
                    <div className="text-sm text-foreground">{c.nombre}</div>
                    <div className="text-xs text-muted">{[c.rut, c.lugar].filter(Boolean).join(" · ") || "sin RUT ni ciudad"}</div>
                  </button>
                </li>
              ))}
              {coincidencias.length === 0 && <li className="px-3 py-2 text-sm text-muted">No hay clientes que coincidan.</li>}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
