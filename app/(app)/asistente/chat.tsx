"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { achicar } from "@/lib/achicar-imagen";
import { enviarConAdjuntosAction, enviarMensajeAsistenteAction, responderPropuestaAction } from "./actions";

type Mensaje = { role: "user" | "assistant"; content: string };

export function Chat({ inicial, pendienteInicial }: { inicial: Mensaje[]; pendienteInicial: string | null }) {
  const [mensajes, setMensajes] = useState<Mensaje[]>(inicial);
  const [pendienteId, setPendienteId] = useState<string | null>(pendienteInicial);
  const [texto, setTexto] = useState("");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [pensando, empezar] = useTransition();
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [mensajes, pensando, pendienteId]);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if ((!t && archivos.length === 0) || pensando) return;
    const adjuntos = archivos;
    setTexto("");
    setArchivos([]);
    setPendienteId(null);
    setMensajes((m) => [...m, { role: "user", content: [t, ...adjuntos.map((a) => `📎 ${a.name}`)].filter(Boolean).join("\n") }]);
    empezar(async () => {
      let r;
      if (adjuntos.length) {
        const fd = new FormData();
        fd.set("texto", t);
        for (const a of adjuntos) fd.append("archivos", a.type.startsWith("image/") ? await achicar(a) : a);
        r = await enviarConAdjuntosAction(fd);
      } else {
        r = await enviarMensajeAsistenteAction(t);
      }
      setMensajes((m) => [...m, { role: "assistant", content: r.respuesta ?? `⚠️ ${r.error}` }]);
      setPendienteId(r.pendienteId ?? null);
    });
  }

  function responder(acepta: boolean) {
    if (!pendienteId || pensando) return;
    const id = pendienteId;
    setPendienteId(null);
    setMensajes((m) => [...m, { role: "user", content: acepta ? "Sí" : "No" }]);
    empezar(async () => {
      const r = await responderPropuestaAction(id, acepta);
      setMensajes((m) => [...m, { role: "assistant", content: r.respuesta ?? `⚠️ ${r.error}` }]);
    });
  }

  return (
    <div className="flex h-[70vh] flex-col rounded-lg border border-border bg-surface">
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {mensajes.length === 0 && (
          <p className="text-sm text-muted">
            Escríbeme lo que necesites. Por ejemplo: “me aceptaron la cotización de la mesa de reuniones”, “necesito comprar una sierra
            manual”, “pagué 5000 en efectivo un desayuno” o “recuérdame llamar al proveedor el viernes”.
          </p>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${
                m.role === "user" ? "bg-accent text-accent-foreground" : "bg-background text-foreground"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}
        {pendienteId && !pensando && (
          <div className="flex justify-start">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => responder(true)}
                className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover"
              >
                Sí
              </button>
              <button
                type="button"
                onClick={() => responder(false)}
                className="rounded-full border border-border px-5 py-2 text-sm font-medium text-foreground hover:bg-surface-hover"
              >
                No
              </button>
            </div>
          </div>
        )}
        {pensando && <p className="text-sm text-muted">Pensando…</p>}
        <div ref={fin} />
      </div>
      {archivos.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-border px-3 pt-2 text-xs text-muted">
          {archivos.map((a, i) => (
            <span key={i} className="rounded-full bg-background px-2 py-1">
              📎 {a.name}{" "}
              <button type="button" onClick={() => setArchivos((l) => l.filter((_, j) => j !== i))} className="hover:text-foreground">
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <form onSubmit={enviar} className="flex gap-2 border-t border-border p-3">
        <label className="flex cursor-pointer items-center rounded-md border border-border px-3 text-sm text-foreground hover:bg-surface-hover" title="Adjuntar fotos o archivos">
          📎
          <input
            type="file"
            multiple
            accept="image/*,.pdf,.xlsx,.csv"
            className="hidden"
            onChange={(e) => {
              setArchivos((l) => [...l, ...Array.from(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escríbele a Aki…"
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
        />
        <button
          type="submit"
          disabled={pensando || (!texto.trim() && archivos.length === 0)}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
