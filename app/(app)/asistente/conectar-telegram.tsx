"use client";

import { useState, useTransition } from "react";
import { conectarTelegramAction } from "./actions";

export function ConectarTelegram({ listo, chatAutorizado }: { listo: boolean; chatAutorizado: boolean }) {
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [pendiente, empezar] = useTransition();
  return (
    <div className="rounded-lg border border-border bg-surface p-4 text-sm">
      <h2 className="font-semibold text-foreground">Telegram</h2>
      <p className="mt-1 text-muted">
        {!listo
          ? "Todavía faltan las claves en Vercel (TELEGRAM_BOT_TOKEN y TELEGRAM_WEBHOOK_SECRET)."
          : chatAutorizado
            ? "Todo configurado. Si cambiaste algo, aprieta «Conectar» de nuevo."
            : "Claves listas. Aprieta «Conectar», escríbele /start al bot y te dirá tu número de chat: ese va en Vercel como TELEGRAM_CHAT_ID."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!listo || pendiente}
          onClick={() => empezar(async () => setMsg(await conectarTelegramAction()))}
          className="rounded-md border border-border px-3 py-1.5 text-foreground hover:bg-surface-hover disabled:opacity-60"
        >
          {pendiente ? "Conectando..." : "Conectar"}
        </button>
        {msg?.ok && <span className="text-success">Conectado: ya puedes escribirle al bot.</span>}
        {msg?.error && <span className="text-danger">{msg.error}</span>}
      </div>
    </div>
  );
}
