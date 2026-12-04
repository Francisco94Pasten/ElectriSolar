"use client";

import { useEffect, useRef, useState } from "react";

export type ComboboxOption = { value: string; label: string; group?: string };

// Select con autocompletado: escribe y filtra las opciones, pero el valor
// final siempre es uno de la lista (no texto libre) — se manda como
// input hidden para poder usarse dentro de formularios con Server Actions
// igual que un <select> nativo. Si las opciones traen `group`, se agrupan
// bajo un encabezado (ej. "grupo" de categoria) en vez de repetirlo en
// cada fila.
export function Combobox({
  name,
  options,
  defaultValue,
  placeholder,
  required,
  className,
  onChange,
}: {
  name: string;
  options: ComboboxOption[];
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  className?: string;
  onChange?: (value: string) => void;
}) {
  // Solo se pre-llena el texto visible cuando el llamador realmente paso un
  // valor guardado (ej. editando un registro existente) — un defaultValue
  // vacio/undefined (nada elegido todavia) debe quedar en blanco, no
  // mostrar la opcion "Todas"/"No aplica" como si el usuario ya la hubiera
  // elegido (eso obligaba a borrar el texto antes de poder escribir).
  const inicial = defaultValue ? options.find((o) => o.value === defaultValue) : undefined;
  const [value, setValue] = useState(defaultValue ?? "");
  const [query, setQuery] = useState(inicial?.label ?? "");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function alHacerClickFuera(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        const actual = value ? options.find((o) => o.value === value) : undefined;
        setQuery(actual?.label ?? "");
      }
    }
    document.addEventListener("mousedown", alHacerClickFuera);
    return () => document.removeEventListener("mousedown", alHacerClickFuera);
  }, [options, value]);

  const filtradas = options.filter((o) =>
    o.label.toLowerCase().includes(query.toLowerCase()),
  );

  const inputClass =
    className ??
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

  return (
    <div className="relative" ref={rootRef}>
      <input type="hidden" name={name} value={value} required={required} />
      <input
        type="text"
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        className={inputClass}
        autoComplete="off"
      />
      {open && filtradas.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-surface shadow-lg">
          {filtradas.map((o, i) => {
            const mostrarEncabezado = o.group && o.group !== filtradas[i - 1]?.group;
            return (
              <li key={o.value}>
                {mostrarEncabezado && (
                  <p className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                    {o.group}
                  </p>
                )}
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setValue(o.value);
                    setQuery(o.label);
                    setOpen(false);
                    onChange?.(o.value);
                  }}
                  className="block w-full px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
                >
                  {o.label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && filtradas.length === 0 && (
        <div className="absolute z-10 mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-muted shadow-lg">
          Sin coincidencias.
        </div>
      )}
    </div>
  );
}
