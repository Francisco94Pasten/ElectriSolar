import { MARCA } from "@/lib/marca";
import { asc, inArray } from "drizzle-orm";
import { requireRol } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { asistenteTareas } from "@/lib/db/schema";
import { mensajesDelChat, pendienteDelChat } from "@/lib/asistente/asistente";
import { telegramConfigurado, telegramListoParaConectar } from "@/lib/asistente/telegram";
import { Chat } from "./chat";
import { ConectarTelegram } from "./conectar-telegram";

export default async function AsistentePage() {
  await requireRol("administrador");
  const [mensajes, pendiente, tareas] = await Promise.all([
    mensajesDelChat("web"),
    pendienteDelChat("web"),
    db
      .select()
      .from(asistenteTareas)
      .where(inArray(asistenteTareas.estado, ["pendiente", "en_proceso"]))
      .orderBy(asc(asistenteTareas.fechaLimite), asc(asistenteTareas.createdAt)),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-foreground">{MARCA.asistente}, tu asistente</h1>
        <p className="text-sm text-muted">
          Escríbele en lenguaje natural y ella busca en la app y te propone qué hacer. Nada se anota hasta que respondas “sí”.
        </p>
      </div>
      <Chat inicial={mensajes} pendienteInicial={pendiente} />
      {tareas.length > 0 && (
        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Tareas pendientes</h2>
          <ul className="space-y-1 text-sm">
            {tareas.map((t) => (
              <li key={t.id} className="flex flex-wrap justify-between gap-2">
                <span className="text-foreground">
                  {t.texto}
                  {t.estado === "en_proceso" && <span className="ml-2 text-xs text-muted">en proceso</span>}
                </span>
                <span className="text-xs text-muted">
                  {t.fechaLimite
                    ? new Date(t.fechaLimite).toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" })
                    : "sin fecha"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ConectarTelegram listo={telegramListoParaConectar()} chatAutorizado={telegramConfigurado()} />
    </div>
  );
}
