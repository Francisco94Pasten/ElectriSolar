"use client";

import { useState, useTransition } from "react";
import { guardarExtraAction, guardarNotasObraAction, quitarExtraAction, type DatosExtra } from "./actions";

export type ExtraFila = {
  id: string;
  descripcion: string;
  // Siempre CON IVA; si esNeto, en pantalla se ve el neto.
  precioConIva: number;
  esNeto: boolean;
  proveedorCompraId: string | null;
  cuentaPagoId: string | null;
  fechaCompra: string | null;
  tipoPago: DatosExtra["tipoPago"];
  compraConFactura: boolean | null;
  nota: string | null;
};

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const celda =
  "w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const etiqueta = "mb-1 block text-xs text-muted";
const boton = "rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover";

// Plata en pesos chilenos: "108.430" son ciento ocho mil.
function aDinero(t: string) {
  let s = t.trim().replace(/[$\s]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function FormularioExtra({
  cotizacionId,
  ivaPct,
  proveedores,
  cuentas,
  extra,
  alTerminar,
}: {
  cotizacionId: string;
  ivaPct: number;
  proveedores: { id: string; nombre: string }[];
  cuentas: { id: string; nombre: string }[];
  extra?: ExtraFila;
  alTerminar: () => void;
}) {
  const [descripcion, setDescripcion] = useState(extra?.descripcion ?? "");
  const [precio, setPrecio] = useState(
    extra ? String(extra.esNeto ? Math.round(extra.precioConIva / (1 + ivaPct / 100)) : extra.precioConIva) : "",
  );
  const [esNeto, setEsNeto] = useState(extra?.esNeto ?? false);
  const [proveedor, setProveedor] = useState(extra?.proveedorCompraId ?? "");
  const [cuenta, setCuenta] = useState(extra?.cuentaPagoId ?? "");
  const [fecha, setFecha] = useState(extra?.fechaCompra ?? "");
  const [pago, setPago] = useState(extra?.tipoPago ?? "");
  const [documento, setDocumento] = useState(extra?.compraConFactura == null ? "" : extra.compraConFactura ? "factura" : "boleta");
  const [nota, setNota] = useState(extra?.nota ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, empezar] = useTransition();

  function guardar() {
    setError(null);
    empezar(async () => {
      const r = await guardarExtraAction(cotizacionId, extra?.id ?? null, {
        descripcion,
        precio: aDinero(precio),
        esNeto,
        proveedorCompraId: proveedor || null,
        cuentaPagoId: cuenta || null,
        fechaCompra: fecha || null,
        tipoPago: (pago || null) as DatosExtra["tipoPago"],
        compraConFactura: documento === "" ? null : documento === "factura",
        nota: nota.trim() || null,
      });
      if ("error" in r && r.error) setError(r.error);
      else alTerminar();
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      <div>
        <label className={etiqueta}>Qué fue</label>
        <input className={celda} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Cable de más, una protección extra, flete..." />
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="col-span-2">
          <label className={etiqueta}>Monto pagado</label>
          <div className="flex gap-1">
            <input className={`${celda} min-w-0 flex-1`} inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} />
            <select className={`${celda} w-[4.6rem] shrink-0 px-1 text-xs`} value={esNeto ? "neto" : "iva"} onChange={(e) => setEsNeto(e.target.value === "neto")}>
              <option value="iva">c/ IVA</option>
              <option value="neto">Neto</option>
            </select>
          </div>
        </div>
        <div className="col-span-2">
          <label className={etiqueta}>Dónde lo compré</label>
          <select className={celda} value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
            <option value="">—</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
        {cuentas.length > 0 && (
          <div className="col-span-2">
            <label className={etiqueta}>Pagué con la cuenta</label>
            <select className={celda} value={cuenta} onChange={(e) => setCuenta(e.target.value)}>
              <option value="">Sin asignar</option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className={etiqueta}>Documento</label>
          <select className={celda} value={documento} onChange={(e) => setDocumento(e.target.value)}>
            <option value="">—</option>
            <option value="factura">Factura</option>
            <option value="boleta">Boleta</option>
          </select>
        </div>
        <div>
          <label className={etiqueta}>Fecha</label>
          <input type="date" className={celda} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
        <div className="col-span-2">
          <label className={etiqueta}>Pago</label>
          <select className={celda} value={pago} onChange={(e) => setPago(e.target.value as typeof pago)}>
            <option value="">Transferencia</option>
            <option value="efectivo">Efectivo</option>
            <option value="tarjeta">Tarjeta</option>
            <option value="cheque">Cheque</option>
          </select>
        </div>
      </div>
      <div>
        <label className={etiqueta}>Nota (opcional)</label>
        <input className={celda} value={nota} onChange={(e) => setNota(e.target.value)} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={guardar} disabled={guardando} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover disabled:opacity-60">
          {guardando ? "Guardando…" : "Guardar gasto"}
        </button>
        <button type="button" onClick={alTerminar} className={boton}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// Gastos fuera de lo cotizado + notas de construcción. Tiene sus propios botones
// de guardar: no depende del formulario de la cotización.
export function CostoReal({
  cotizacionId,
  ivaPct,
  proveedores,
  cuentas = [],
  extras,
  notasObra,
}: {
  cotizacionId: string;
  ivaPct: number;
  proveedores: { id: string; nombre: string }[];
  cuentas?: { id: string; nombre: string }[];
  extras: ExtraFila[];
  notasObra: string;
}) {
  const [editando, setEditando] = useState<string | "nuevo" | null>(null);
  const [notas, setNotas] = useState(notasObra);
  const [guardandoNotas, empezarNotas] = useTransition();
  const [, empezarQuitar] = useTransition();
  const [notasGuardadas, setNotasGuardadas] = useState(false);

  const total = extras.reduce((a, e) => a + e.precioConIva, 0);
  const nombreProveedor = (id: string | null) => proveedores.find((p) => p.id === id)?.nombre;

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-surface p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Gastos no cotizados <span className="font-normal text-muted">(lo que apareció durante la compra u obra)</span>
          </h2>
          {editando === null && (
            <button type="button" onClick={() => setEditando("nuevo")} className={boton}>
              + Gasto extra
            </button>
          )}
        </div>
        <p className="mb-3 text-xs text-muted">
          Cuentan como gasto real y se anotan solos en Egresos, igual que los materiales. No cambian el precio ni lo que ve el cliente.
        </p>

        <ul className="space-y-2">
          {extras.map((e) =>
            editando === e.id ? (
              <li key={e.id}>
                <FormularioExtra cotizacionId={cotizacionId} ivaPct={ivaPct} proveedores={proveedores} cuentas={cuentas} extra={e} alTerminar={() => setEditando(null)} />
              </li>
            ) : (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-background p-3 text-sm">
                <div className="min-w-0">
                  <div className="font-medium text-foreground">{e.descripcion}</div>
                  <div className="text-xs text-muted">
                    {[
                      nombreProveedor(e.proveedorCompraId),
                      e.fechaCompra,
                      e.compraConFactura === null ? null : e.compraConFactura ? "Factura" : "Boleta",
                      e.nota,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-medium text-foreground">{$(e.precioConIva)}</span>
                  <button type="button" onClick={() => setEditando(e.id)} className="text-xs text-muted hover:text-accent hover:underline">
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`¿Quitar el gasto «${e.descripcion}»? También se borra su egreso.`)) {
                        empezarQuitar(() => quitarExtraAction(cotizacionId, e.id));
                      }
                    }}
                    className="text-xs text-danger hover:underline"
                  >
                    Quitar
                  </button>
                </div>
              </li>
            ),
          )}
          {editando === "nuevo" && (
            <li>
              <FormularioExtra cotizacionId={cotizacionId} ivaPct={ivaPct} proveedores={proveedores} cuentas={cuentas} alTerminar={() => setEditando(null)} />
            </li>
          )}
          {extras.length === 0 && editando === null && <li className="px-2 py-4 text-center text-sm text-muted">Sin gastos extra.</li>}
        </ul>
        {extras.length > 0 && (
          <div className="mt-3 text-right text-sm text-muted">
            Total de extras (con IVA) <span className="font-medium text-foreground">{$(total)}</span>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          Cambios de construcción <span className="font-normal text-muted">(interno)</span>
        </h2>
        <p className="mb-2 text-xs text-muted">
          Lo que se hizo distinto a lo pensado aunque para el cliente sea el mismo producto. Cowork también puede anotar aquí.
        </p>
        <textarea
          className={`${celda} min-h-24`}
          value={notas}
          onChange={(e) => {
            setNotas(e.target.value);
            setNotasGuardadas(false);
          }}
          placeholder="Ej.: se reemplazó la corredera telescópica por una de rodamiento; el cajón queda 2 cm más bajo."
        />
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            disabled={guardandoNotas || notas === notasObra}
            onClick={() =>
              empezarNotas(async () => {
                await guardarNotasObraAction(cotizacionId, notas);
                setNotasGuardadas(true);
              })
            }
            className={`${boton} disabled:opacity-60`}
          >
            {guardandoNotas ? "Guardando…" : "Guardar notas"}
          </button>
          {notasGuardadas && <span className="text-xs text-success">Guardado.</span>}
        </div>
      </section>
    </div>
  );
}
