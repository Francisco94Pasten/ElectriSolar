"use client";

import { useActionState, useState, type ChangeEvent } from "react";
import { restauracionAction } from "./actions";

const INPUT_CLASS =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const LABEL_CLASS = "mb-1 block text-sm font-medium text-foreground";

// El navegador vacia un <input type="file"> despues de cada submit del
// formulario — con "Vista previa" y "Confirmar" como dos envios
// separados del MISMO archivo, eso rompe el segundo. Se lee el archivo
// UNA vez al elegirlo (a base64) y se guarda en estado de React, viajando
// en un input oculto que si sobrevive entre envios.
function leerArchivoComoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function RespaldosClient() {
  const [state, formAction, pending] = useActionState(restauracionAction, undefined);
  const [confirmText, setConfirmText] = useState("");
  const [archivoBase64, setArchivoBase64] = useState("");
  const [archivoNombre, setArchivoNombre] = useState("");

  const resumen = state?.etapa === "preview" ? state.resumen : null;
  const error = state?.etapa === "error" ? state.error : null;
  const puedeConfirmar = !!resumen && resumen.problemas.length === 0;

  async function alSeleccionarArchivo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setArchivoBase64("");
      setArchivoNombre("");
      return;
    }
    setArchivoNombre(file.name);
    setArchivoBase64(await leerArchivoComoBase64(file));
  }

  if (state?.etapa === "confirmado") {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <h2 className="text-sm font-semibold text-success">Restauración completa</h2>
        <p className="mt-2 text-sm text-muted">{state.filasInsertadas} filas restauradas en total.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Exportar</h2>
        <p className="mb-3 text-sm text-muted">
          Descarga toda la información del sistema (clientes, OT, productos, movimientos,
          embobinados, etc.) en un solo archivo Excel, una hoja por tabla.
        </p>
        <a
          href="/api/respaldos/export"
          className="inline-block rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          Descargar respaldo completo
        </a>
      </div>

      <div className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Restaurar</h2>
        <p className="mb-3 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
          Esto reemplaza TODOS los datos actuales por los del archivo. Descargá un respaldo
          de la base actual antes de continuar, por si acaso.
        </p>

        <form action={formAction} className="space-y-3">
          <input type="hidden" name="etapa" value={puedeConfirmar ? "confirmar" : "preview"} />
          <input type="hidden" name="archivoBase64" value={archivoBase64} />

          <div>
            <label className={LABEL_CLASS}>Archivo de respaldo (.xlsx)</label>
            <input type="file" accept=".xlsx" onChange={alSeleccionarArchivo} className={INPUT_CLASS} />
            {archivoNombre && (
              <p className="mt-1 text-xs text-muted">Archivo seleccionado: {archivoNombre}</p>
            )}
          </div>

          {error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>}

          {resumen && resumen.problemas.length > 0 && (
            <div className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
              <p className="font-medium">Este archivo no se puede restaurar:</p>
              <ul className="mt-1 list-disc pl-5">
                {resumen.problemas.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {resumen && resumen.problemas.length === 0 && (
            <div className="max-h-96 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2">Tabla</th>
                    <th className="px-3 py-2 text-right">Filas en el archivo</th>
                    <th className="px-3 py-2 text-right">Filas actuales</th>
                  </tr>
                </thead>
                <tbody>
                  {resumen.tablas.map((t) => (
                    <tr
                      key={t.nombre}
                      className={`border-b border-border last:border-0 ${
                        t.filasArchivo !== t.filasActuales ? "bg-warning-bg" : ""
                      }`}
                    >
                      <td className="px-3 py-1.5 text-foreground">{t.nombre}</td>
                      <td className="px-3 py-1.5 text-right text-muted">{t.filasArchivo}</td>
                      <td className="px-3 py-1.5 text-right text-muted">{t.filasActuales}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {puedeConfirmar && (
            <div>
              <label className={LABEL_CLASS}>Escribe RESTAURAR para confirmar</label>
              <input
                name="confirmacion"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className={`${INPUT_CLASS} w-64`}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={pending || !archivoBase64 || (puedeConfirmar && confirmText !== "RESTAURAR")}
            className={
              puedeConfirmar
                ? "rounded-md border border-danger px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger-bg disabled:opacity-40"
                : "rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
            }
          >
            {pending
              ? puedeConfirmar
                ? "Restaurando..."
                : "Leyendo..."
              : puedeConfirmar
                ? "Confirmar restauración"
                : "Vista previa"}
          </button>
        </form>
      </div>
    </div>
  );
}
