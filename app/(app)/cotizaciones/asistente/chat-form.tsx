"use client";

import { useActionState, useState } from "react";
import { enviarMensajeAction } from "./actions";

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";

export function ChatForm({ conversacionId, activo }: { conversacionId: string | null; activo: boolean }) {
  const [state, formAction, pending] = useActionState(enviarMensajeAction.bind(null, conversacionId), undefined);
  const [texto, setTexto] = useState("");
  const [archivos, setArchivos] = useState<string[]>([]);
  // Se limpia lo escrito solo cuando el asistente respondio bien: si hubo un
  // error (sin saldo, tope, API caida) el mensaje queda para reintentar.
  const [ultimoState, setUltimoState] = useState(state);
  if (state !== ultimoState) {
    setUltimoState(state);
    if (state?.ok) {
      setTexto("");
      setArchivos([]);
    }
  }

  return (
    <form action={formAction} className="space-y-2">
      <textarea
        name="texto"
        rows={4}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        disabled={pending}
        placeholder={
          conversacionId
            ? "Responde o pide un cambio..."
            : "Cuéntame el trabajo: qué se instala (circuitos, tablero, sistema solar y su potencia), distancias, si incluye trámites SEC y si el cliente pide factura. Puedes adjuntar el despiece de SketchUp (.xml), el diseño (imagen o PDF)."
        }
        className={inputClass}
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover">
          Adjuntar archivos
          <input
            type="file"
            name="archivos"
            multiple
            disabled={pending}
            accept="image/png,image/jpeg,image/webp,application/pdf,.xml,.txt,.csv"
            className="hidden"
            onChange={(e) => setArchivos([...(e.target.files ?? [])].map((f) => f.name))}
          />
        </label>
        {archivos.length > 0 && <span className="text-xs text-muted">{archivos.join(" · ")}</span>}
        <button
          type="submit"
          disabled={pending || !activo}
          className="ml-auto rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Trabajando..." : "Enviar"}
        </button>
      </div>
      {pending && (
        <p className="rounded-md bg-background px-3 py-2 text-sm text-muted">
          El asistente está buscando precios y armando el costeo. Puede tardar uno o dos minutos: no cierres esta página.
        </p>
      )}
      {state?.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{state.error}</p>}
    </form>
  );
}
