"use client";

import { useActionState, useState } from "react";
import { resolverAvisoAction } from "./actions";

type Opcion = { id: string; nombre: string };
type Cuenta = { id: string; nombre: string; tipo: string; ambito: string };

export type AvisoVista = {
  id: string;
  fuente: string;
  tipo: "compra" | "transferencia_enviada" | "abono" | "desconocido";
  estado: string;
  fecha: string;
  monto: number | null;
  descripcion: string | null;
  destinoNombre: string | null;
  destinoBanco: string | null;
  comentario: string | null;
  extracto: string;
  cuentaId: string | null;
  cuentaNombre: string | null;
  destinoCuentaId: string | null;
  esMio: boolean;
  yaAnotados: { id: string; fecha: string; concepto: string; numeroCotizacion: string | null }[];
};

export type Listas = {
  cuentas: Cuenta[];
  persEgreso: Opcion[];
  persIngreso: Opcion[];
  negEgreso: Opcion[];
  negIngreso: Opcion[];
  transferencia: Opcion[];
  trabajos: { id: string; numero: string; cliente: string | null }[];
  cobro: Opcion[];
};

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const input =
  "w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const label = "mb-1 block text-xs text-muted";

const TITULO = { compra: "Compra", transferencia_enviada: "Transferencia enviada", abono: "Dinero recibido", desconocido: "No entendí este aviso" };

function accionesDe(a: AvisoVista) {
  const base: [string, string][] = [];
  if (a.tipo === "compra") {
    base.push(["personal", "Gasto personal"], ["negocio", "Gasto del negocio"]);
    if (a.yaAnotados.length) base.unshift(["ya_anotado", "Ya lo anoté en una cotización"]);
  } else if (a.tipo === "transferencia_enviada") {
    base.push(["entre_cuentas", "Pasé plata entre mis cuentas"], ["personal", "Gasto personal"], ["negocio", "Gasto del negocio"]);
  } else if (a.tipo === "abono") {
    base.push(["personal", "Ingreso personal"], ["cobro", "Cobro de un cliente"], ["entre_cuentas", "Viene de otra cuenta mía"], ["negocio", "Ingreso del negocio"]);
  }
  base.push(["descartar", "Descartar (no anotar)"]);
  return base;
}

function accionInicial(a: AvisoVista, cuentas: Cuenta[]) {
  const cuenta = cuentas.find((c) => c.id === a.cuentaId);
  if (a.tipo === "compra") {
    if (a.yaAnotados.length) return "ya_anotado";
    return cuenta?.ambito === "negocio" ? "negocio" : "personal";
  }
  if (a.tipo === "transferencia_enviada") return a.esMio ? "entre_cuentas" : cuenta?.ambito === "negocio" ? "negocio" : "personal";
  if (a.tipo === "abono") return "personal";
  return "descartar";
}

export function TarjetaAviso({ aviso, listas }: { aviso: AvisoVista; listas: Listas }) {
  const [state, formAction, pending] = useActionState(resolverAvisoAction.bind(null, aviso.id), undefined);
  const [accion, setAccion] = useState(() => accionInicial(aviso, listas.cuentas));
  const [cuentaId, setCuentaId] = useState(aviso.cuentaId ?? "");
  const esAbono = aviso.tipo === "abono";
  const [origenId, setOrigenId] = useState(esAbono ? "" : (aviso.cuentaId ?? ""));
  const [destinoId, setDestinoId] = useState(esAbono ? (aviso.cuentaId ?? "") : (aviso.destinoCuentaId ?? ""));
  const cuenta = listas.cuentas.find((c) => c.id === cuentaId);
  const esTarjeta = cuenta?.tipo === "tarjeta" && aviso.tipo === "compra";
  const concepto = aviso.descripcion || aviso.comentario || "";

  const selectCuenta = (nombre = "cuentaId", etiqueta = "Cuenta", valor = cuentaId, alCambiar?: (v: string) => void) => (
    <div>
      <label className={label}>{etiqueta}</label>
      <select name={nombre} value={valor} onChange={(e) => alCambiar?.(e.target.value)} className={input}>
        <option value="">Elige…</option>
        {listas.cuentas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
    </div>
  );

  if (state?.ok) return <li className="px-4 py-3 text-sm text-success">Listo: {TITULO[aviso.tipo]} de {aviso.monto ? $(aviso.monto) : ""} guardado.</li>;

  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="text-sm font-semibold text-foreground">
            {TITULO[aviso.tipo]} {aviso.monto ? $(aviso.monto) : ""}
          </span>
          <span className="ml-2 text-xs text-muted">{new Date(aviso.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}</span>
        </div>
        <span className="text-xs text-muted">{aviso.cuentaNombre ?? "cuenta no reconocida"}</span>
      </div>
      <p className="text-sm text-muted">
        {aviso.tipo === "desconocido"
          ? aviso.extracto
          : [aviso.descripcion, aviso.destinoBanco, aviso.comentario ? `«${aviso.comentario}»` : null].filter(Boolean).join(" · ") || aviso.extracto}
      </p>

      <form action={formAction} className="space-y-3">
        <div>
          <label className={label}>¿Qué hago con este aviso?</label>
          <select name="accion" value={accion} onChange={(e) => setAccion(e.target.value)} className={input}>
            {accionesDe(aviso).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {accion !== "descartar" && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={label}>Fecha</label>
              <input type="date" name="fecha" defaultValue={aviso.fecha} className={input} />
            </div>
            {accion !== "cobro" && accion !== "ya_anotado" && (
              <div className="sm:col-span-2">
                <label className={label}>Qué fue</label>
                <input name="concepto" defaultValue={concepto} className={input} />
              </div>
            )}
          </div>
        )}

        {(accion === "personal" || accion === "negocio") && (
          <div className="grid gap-3 sm:grid-cols-3">
            {selectCuenta("cuentaId", esAbono ? "Cuenta donde cayó" : "Cuenta", cuentaId, setCuentaId)}
            <div>
              <label className={label}>Categoría</label>
              <select name="categoriaId" className={input} defaultValue="">
                <option value="">Elige…</option>
                {(accion === "personal" ? (esAbono ? listas.persIngreso : listas.persEgreso) : esAbono ? listas.negIngreso : listas.negEgreso).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre.replace(/^personal:\s*/i, "")}
                  </option>
                ))}
              </select>
            </div>
            {accion === "negocio" && (
              <>
                <div>
                  <label className={label}>Documento</label>
                  <select name="documento" className={input} defaultValue="factura">
                    <option value="factura">Factura (se anota el neto)</option>
                    <option value="boleta">Boleta</option>
                    <option value="sin_documento">Sin documento</option>
                  </select>
                </div>
                {!esAbono && (
                  <div className="sm:col-span-2">
                    <label className={label}>¿A qué trabajo va?</label>
                    <select name="destino" className={input} defaultValue="">
                      <option value="">Elige…</option>
                      <option value="taller">Gasto del taller (herramientas, mejoras)</option>
                      {listas.trabajos.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.numero}
                          {t.cliente ? ` · ${t.cliente}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}
            {accion === "personal" && esTarjeta && (
              <>
                <div>
                  <label className={label}>Cuotas</label>
                  <input name="cuotas" defaultValue="1" inputMode="numeric" className={input} />
                </div>
                <div>
                  <label className={label}>Valor de la cuota (si tiene interés)</label>
                  <input name="valorCuota" inputMode="numeric" className={input} />
                </div>
              </>
            )}
          </div>
        )}

        {accion === "ya_anotado" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Gasto que ya anotaste</label>
              <select name="movimientoId" className={input} defaultValue={aviso.yaAnotados[0]?.id ?? ""}>
                {aviso.yaAnotados.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.concepto}
                    {m.numeroCotizacion ? ` · ${m.numeroCotizacion}` : ""}
                  </option>
                ))}
              </select>
            </div>
            {selectCuenta("cuentaId", "Cuenta con que pagaste", cuentaId, setCuentaId)}
          </div>
        )}

        {accion === "entre_cuentas" && (
          <div className="grid gap-3 sm:grid-cols-3">
            {selectCuenta("origenId", "Cuenta de origen", origenId, setOrigenId)}
            {selectCuenta("destinoId", "Cuenta de destino", destinoId, setDestinoId)}
            <div>
              <label className={label}>Categoría (opcional)</label>
              <select name="categoriaTransferenciaId" className={input} defaultValue="">
                <option value="">Sin categoría</option>
                {listas.transferencia.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {accion === "cobro" && (
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className={label}>Cotización</label>
              <select name="cotizacionId" className={input} defaultValue="">
                <option value="">Elige…</option>
                {listas.trabajos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.numero}
                    {t.cliente ? ` · ${t.cliente}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Es un…</label>
              <select name="tipoCobro" className={input} defaultValue="saldo">
                <option value="anticipo">Anticipo</option>
                <option value="saldo">Saldo</option>
                <option value="total">Pago total</option>
                <option value="otro">Otro pago</option>
              </select>
            </div>
            <div>
              <label className={label}>Categoría</label>
              <select name="categoriaId" className={input} defaultValue="">
                <option value="">Elige…</option>
                {listas.cobro.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            {selectCuenta("cuentaId", "Cuenta donde cayó", cuentaId, setCuentaId)}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            {pending ? "Guardando..." : accion === "descartar" ? "Descartar" : "Confirmar"}
          </button>
          {state?.error && <span className="text-sm text-danger">{state.error}</span>}
        </div>
      </form>
    </li>
  );
}
