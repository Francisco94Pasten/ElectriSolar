"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  marcarNotificacionesLeidasAction,
  misNotificacionesAction,
} from "@/app/(app)/notificaciones-actions";
import { ZONA_HORARIA } from "@/lib/fechas";

// Cada cuanto se pregunta si llego algo nuevo (solo con la pestaña a la
// vista, para no gastar consultas con el navegador minimizado).
const INTERVALO_MS = 30_000;

// Sonido de aviso: dos notas cortas generadas en el momento, sin archivo
// de audio. El navegador solo deja sonar despues de que la persona toco
// la pagina alguna vez, asi que el contexto de audio se prepara en el
// primer clic o tecla.
let audio: AudioContext | null = null;
function prepararAudio() {
  if (audio) return;
  try {
    audio = new AudioContext();
  } catch {
    audio = null;
  }
}
function sonarAviso() {
  if (!audio) return;
  void audio.resume().then(() => {
    if (!audio) return;
    const ahora = audio.currentTime;
    [880, 1320].forEach((frecuencia, i) => {
      const osc = audio!.createOscillator();
      const vol = audio!.createGain();
      osc.type = "sine";
      osc.frequency.value = frecuencia;
      const inicio = ahora + i * 0.18;
      vol.gain.setValueAtTime(0.0001, inicio);
      vol.gain.exponentialRampToValueAtTime(0.25, inicio + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.3);
      osc.connect(vol).connect(audio!.destination);
      osc.start(inicio);
      osc.stop(inicio + 0.32);
    });
  });
}

export type NotificacionItem = {
  id: string;
  tipo: string;
  // Los avisos de pago no se dan por leidos al abrir la campanita: hay
  // que marcarlos uno por uno.
  requiereConfirmacion: boolean;
  titulo: string;
  detalle: string | null;
  url: string | null;
  leidaEn: Date | string | null;
  createdAt: Date | string;
};

function haceCuanto(fecha: Date | string) {
  const d = typeof fecha === "string" ? new Date(fecha) : fecha;
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "recien";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const dias = Math.floor(h / 24);
  if (dias === 1) return "ayer";
  if (dias < 7) return `hace ${dias} dias`;
  return d.toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: ZONA_HORARIA });
}

// Campanita del encabezado. Los datos llegan del layout (server), asi que
// se actualizan en cada navegacion; al abrirla se marcan como leidas.
export function NotificacionesCampana({
  notificaciones: notificacionesIniciales,
  noLeidas: noLeidasIniciales,
}: {
  notificaciones: NotificacionItem[];
  noLeidas: number;
}) {
  const [abierta, setAbierta] = useState(false);
  // Lo que llega del layout en cada navegacion, mas lo que trae la
  // consulta periodica entre medio.
  const [datos, setDatos] = useState({
    notificaciones: notificacionesIniciales,
    noLeidas: noLeidasIniciales,
  });
  const [prev, setPrev] = useState({ notificacionesIniciales, noLeidasIniciales });
  if (prev.notificacionesIniciales !== notificacionesIniciales || prev.noLeidasIniciales !== noLeidasIniciales) {
    setPrev({ notificacionesIniciales, noLeidasIniciales });
    setDatos({ notificaciones: notificacionesIniciales, noLeidas: noLeidasIniciales });
  }
  const { notificaciones, noLeidas } = datos;

  // Ids ya vistos por esta pestaña: suena solo por avisos sin leer que
  // aparecen despues de cargar la pagina.
  const conocidas = useRef(new Set(notificacionesIniciales.map((n) => n.id)));

  useEffect(() => {
    document.addEventListener("pointerdown", prepararAudio, { once: true });
    document.addEventListener("keydown", prepararAudio, { once: true });

    let activo = true;
    async function consultar() {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await misNotificacionesAction();
        if (!activo) return;
        const nuevas = r.notificaciones.filter((n) => !n.leidaEn && !conocidas.current.has(n.id));
        r.notificaciones.forEach((n) => conocidas.current.add(n.id));
        setDatos(r);
        if (nuevas.length) sonarAviso();
      } catch {
        // Sin conexion o sesion vencida: se reintenta en la proxima vuelta.
      }
    }
    const intervalo = setInterval(consultar, INTERVALO_MS);
    document.addEventListener("visibilitychange", consultar);
    return () => {
      activo = false;
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", consultar);
      document.removeEventListener("pointerdown", prepararAudio);
      document.removeEventListener("keydown", prepararAudio);
    };
  }, []);

  // Las que llegan con la navegacion tambien cuentan como vistas.
  useEffect(() => {
    notificacionesIniciales.forEach((n) => conocidas.current.add(n.id));
  }, [notificacionesIniciales]);
  const [, iniciar] = useTransition();
  const router = useRouter();
  const caja = useRef<HTMLDivElement>(null);

  // Cerrar al hacer click afuera, mismo criterio que el Combobox.
  useEffect(() => {
    if (!abierta) return;
    function alClick(e: MouseEvent) {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierta(false);
    }
    document.addEventListener("mousedown", alClick);
    return () => document.removeEventListener("mousedown", alClick);
  }, [abierta]);

  function alternar() {
    const abrir = !abierta;
    setAbierta(abrir);
    // marcarNotificacionesLeidasAction() sin ids deja intactos los
    // avisos de pago (ver marcarNotificacionesLeidas).
    if (abrir && noLeidas > 0) {
      setDatos((d) => ({
        ...d,
        noLeidas: d.notificaciones.filter((n) => !n.leidaEn && n.requiereConfirmacion).length,
      }));
      iniciar(async () => {
        await marcarNotificacionesLeidasAction();
      });
    }
  }

  return (
    <div className="relative" ref={caja}>
      <button
        type="button"
        onClick={alternar}
        aria-label={noLeidas > 0 ? `Notificaciones (${noLeidas} sin leer)` : "Notificaciones"}
        data-testid="campana"
        className="relative rounded-md p-1.5 text-muted hover:bg-surface-hover hover:text-accent"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M10 3a4 4 0 0 0-4 4v3.2L4.8 12.4A.6.6 0 0 0 5.3 13h9.4a.6.6 0 0 0 .5-.6L14 10.2V7a4 4 0 0 0-4-4Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M8.2 15a1.9 1.9 0 0 0 3.6 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        {noLeidas > 0 && (
          <span
            data-testid="campana-contador"
            className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white"
          >
            {noLeidas > 9 ? "9+" : noLeidas}
          </span>
        )}
      </button>

      {abierta && (
        // En celular vertical la campanita queda al medio del encabezado,
        // asi que un panel anclado a ella se salia de la pantalla por la
        // izquierda. En pantalla chica ocupa el ancho completo bajo el
        // encabezado; de sm para arriba vuelve a colgar de la campanita.
        <div
          data-testid="campana-panel"
          className="fixed inset-x-2 top-14 z-30 overflow-hidden rounded-lg border border-border bg-surface shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-1 sm:w-80 sm:max-w-[calc(100vw-2rem)]"
        >
          <p className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wider text-accent">
            Notificaciones
          </p>
          {notificaciones.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted">No hay avisos por ahora.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {notificaciones.map((n) => (
                <li key={n.id}>
                  <div
                    className={`flex items-start gap-2 py-2 pr-3 ${
                      // Sin leer: barrita de acento a la izquierda (no hay
                      // un token de fondo suave en la paleta).
                      n.leidaEn ? "pl-3" : "border-l-2 border-accent pl-[10px]"
                    } ${n.requiereConfirmacion && !n.leidaEn ? "border-l-warning" : ""}`}
                  >
                    {/* Los pagos llevan casilla: quedan a la vista hasta
                        que alguien confirma que se pagaron. */}
                    {n.requiereConfirmacion && !n.leidaEn && (
                      <input
                        type="checkbox"
                        aria-label="Marcar como pagado"
                        className="mt-1 shrink-0"
                        onChange={() =>
                          iniciar(async () => {
                            await marcarNotificacionesLeidasAction([n.id]);
                            router.refresh();
                          })
                        }
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAbierta(false);
                        if (n.url) router.push(n.url);
                      }}
                      className="block min-w-0 flex-1 text-left hover:underline"
                    >
                      <span className="block text-sm font-medium text-foreground">{n.titulo}</span>
                      {n.detalle && <span className="block text-xs text-muted">{n.detalle}</span>}
                      <span className="block text-[11px] text-muted">{haceCuanto(n.createdAt)}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
