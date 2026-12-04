"use client";

import { startTransition, useActionState, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  calcularCotizacion,
  type DocumentoCotizacion,
} from "@/lib/cotizaciones/calculo";
import { hoyEnChile } from "@/lib/fechas";
import { actualizarCotizacionAction, crearCotizacionAction } from "./actions";
import { SelectorCliente, type ClienteOpcion } from "./selector-cliente";

type Opcion = { id: string; nombre: string };

export type Pestana = "cotizacion" | "costeo" | "cobros";

export type ItemInicial = {
  id?: string;
  mueble: string | null;
  material: string;
  detalle: string | null;
  proveedorId: string | null;
  unidad: string | null;
  cantidad: string;
  valorUnitario: string;
  esFlete: boolean;
  // Otro ítem cobrado tal cual (instalación, diseño...): sin margen ni mano de obra.
  esOtro: boolean;
  comprado: boolean;
  fechaCompra: string | null;
  tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque" | null;
  // Siempre CON IVA (así se guarda); si precioRealEsNeto, en pantalla se ve el neto.
  precioReal: string | null;
  precioRealEsNeto: boolean;
  proveedorCompraId: string | null;
  // Cuenta mía con que se pagó (el gasto queda asignado a ella).
  cuentaPagoId: string | null;
  compraConFactura: boolean | null;
  nota: string | null;
  // Lo real de la obra si difiere de lo cotizado (el cliente no lo ve).
  materialReal: string | null;
  cantidadReal: string | null;
  notaReal: string | null;
};

export type CotizacionInicial = {
  numero?: string;
  estado?: "borrador" | "enviada" | "aceptada" | "rechazada" | "terminada" | "entregada";
  version?: string;
  fecha: string;
  validezDias: number;
  clienteId: string | null;
  titulo: string;
  descripcion: string;
  documento: DocumentoCotizacion;
  margenPct: number;
  manoDeObraPct: number;
  manoDeObraManual: number | null;
  anticipoPct: number;
  ivaPct: number;
  // false = esa línea no se cobra ni sale en el PDF (por defecto sí).
  incluyeMateriales?: boolean;
  incluyeManoDeObra?: boolean;
  melamina: string | null;
  espesorMelaminaMm: number;
  plazo: string | null;
  items: ItemInicial[];
};

type Fila = ItemInicial & { key: number };

let siguienteKey = 1;

const FORM = "form-cotizacion";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
// Cantidades y porcentajes: la coma es decimal.
const aNumero = (t: string) => {
  const n = Number(t.trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
// Plata en pesos chilenos: "108.430" son ciento ocho mil, no 108 con 43.
const aDinero = (t: string) => {
  let s = t.trim().replace(/[$\s]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
const celdaBase =
  "rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50";
const celdaClass = `w-full ${celdaBase}`;
const labelClass = "mb-1 block text-sm font-medium text-foreground";
const labelChico = "mb-1 block text-xs text-muted";

function filaVacia(tipo: "material" | "flete" | "otro" = "material"): Fila {
  const esFlete = tipo === "flete";
  return {
    key: siguienteKey++,
    mueble: "",
    material: esFlete ? "Flete / combustible" : "",
    detalle: "",
    proveedorId: null,
    unidad: esFlete ? "global" : "",
    cantidad: esFlete ? "1" : "",
    valorUnitario: "",
    esFlete,
    esOtro: tipo === "otro",
    comprado: false,
    fechaCompra: null,
    tipoPago: null,
    precioReal: null,
    precioRealEsNeto: false,
    proveedorCompraId: null,
    cuentaPagoId: null,
    compraConFactura: null,
    nota: "",
    materialReal: "",
    cantidadReal: null,
    notaReal: "",
  };
}

function Campo({ etiqueta, className = "", children }: { etiqueta: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label className={labelChico}>{etiqueta}</label>
      {children}
    </div>
  );
}

export function CotizacionForm({
  cotizacionId,
  initial,
  clientes,
  proveedores,
  cuentas = [],
  volver,
  tabInicial = "cotizacion",
  paneles = {},
  extrasConIva = 0,
}: {
  volver?: string;
  cotizacionId?: string;
  initial: CotizacionInicial;
  clientes: ClienteOpcion[];
  proveedores: Opcion[];
  // Cuentas mías para elegir con cuál se pagó (solo las ve el administrador).
  cuentas?: Opcion[];
  tabInicial?: Pestana;
  // Gastos no cotizados (con IVA): suman al gasto real.
  extrasConIva?: number;
  // Lo que va en las otras pestañas (tiene sus propios formularios, por eso se arma afuera).
  paneles?: { cotizacion?: ReactNode; costeo?: ReactNode; cobros?: ReactNode };
}) {
  const accion = cotizacionId
    ? actualizarCotizacionAction.bind(null, cotizacionId)
    : crearCotizacionAction;
  const [state, formAction, pending] = useActionState(accion, undefined);

  const pestanas: { id: Pestana; texto: string }[] = [
    { id: "cotizacion", texto: "Cotización" },
    { id: "costeo", texto: "Costeo" },
    ...(paneles.cobros ? [{ id: "cobros" as const, texto: "Cobros" }] : []),
  ];
  const [tab, setTab] = useState<Pestana>(pestanas.some((p) => p.id === tabInicial) ? tabInicial : "cotizacion");

  const [documento, setDocumento] = useState<DocumentoCotizacion>(initial.documento);
  const [margen, setMargen] = useState(String(initial.margenPct));
  const [moPct, setMoPct] = useState(String(initial.manoDeObraPct));
  const [moManual, setMoManual] = useState(
    initial.manoDeObraManual === null ? "" : String(initial.manoDeObraManual),
  );
  const [anticipo, setAnticipo] = useState(String(initial.anticipoPct));
  const [iva, setIva] = useState(String(initial.ivaPct));
  const [incluyeMat, setIncluyeMat] = useState(initial.incluyeMateriales !== false);
  const [incluyeMO, setIncluyeMO] = useState(initial.incluyeManoDeObra !== false);
  const [filas, setFilas] = useState<Fila[]>(() =>
    initial.items.map((i) => ({
      ...i,
      key: siguienteKey++,
      // En modo neto se muestra el neto que la persona escribió.
      precioReal:
        i.precioReal && i.precioRealEsNeto ? String(Math.round(Number(i.precioReal) / (1 + initial.ivaPct / 100))) : i.precioReal,
    })),
  );

  const yaEnviada = !!initial.estado && initial.estado !== "borrador";
  // Aviso de "ya enviada": se puede cerrar, y al marcarlo desaparece (la confirmación sigue valiendo).
  const [avisoCerrado, setAvisoCerrado] = useState(false);
  const [confirmaCambio, setConfirmaCambio] = useState(false);

  function cambiar(key: number, parche: Partial<ItemInicial>) {
    setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, ...parche } : f)));
  }

  // Lo pagado, siempre CON IVA (así lo guarda y lo calcula la app).
  const precioConIva = (f: Fila): number | null => {
    if (!f.comprado || !f.precioReal) return null;
    const v = aDinero(f.precioReal);
    return f.precioRealEsNeto ? Math.round(v * (1 + aNumero(iva) / 100)) : v;
  };

  function cambiarModoPrecio(f: Fila, esNeto: boolean) {
    // Mismo dinero, otra forma de verlo: se convierte lo que ya estaba escrito.
    const k = 1 + aNumero(iva) / 100;
    const v = f.precioReal ? aDinero(f.precioReal) : null;
    cambiar(f.key, {
      precioRealEsNeto: esNeto,
      precioReal: v === null ? f.precioReal : String(Math.round(esNeto ? v / k : v * k)),
    });
  }

  const resultado = useMemo(
    () =>
      calcularCotizacion(
        filas.map((f) => ({
          cantidad: aNumero(f.cantidad),
          valorUnitario: aDinero(f.valorUnitario),
          esFlete: f.esFlete,
          esOtro: f.esOtro,
          comprado: f.comprado,
          precioReal: precioConIva(f),
          compraConFactura: f.compraConFactura,
        })),
        {
          documento,
          margenPct: aNumero(margen),
          manoDeObraPct: aNumero(moPct),
          manoDeObraManual: moManual.trim() === "" ? null : aDinero(moManual),
          anticipoPct: aNumero(anticipo),
          ivaPct: aNumero(iva),
          incluyeMateriales: incluyeMat,
          incluyeManoDeObra: incluyeMO,
        },
      ),
    // precioConIva depende de iva y de las filas, que ya están en la lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filas, documento, margen, moPct, moManual, anticipo, iva, incluyeMat, incluyeMO],
  );

  const itemsJson = JSON.stringify(
    filas.map((f) => ({
      id: f.id,
      mueble: f.mueble,
      material: f.material,
      detalle: f.detalle,
      proveedorId: f.proveedorId || null,
      unidad: f.unidad,
      cantidad: aNumero(f.cantidad),
      valorUnitario: aDinero(f.valorUnitario),
      esFlete: f.esFlete,
      esOtro: f.esOtro,
      comprado: f.comprado,
      fechaCompra: f.comprado ? f.fechaCompra : null,
      tipoPago: f.comprado ? f.tipoPago : null,
      precioReal: precioConIva(f),
      precioRealEsNeto: f.comprado ? f.precioRealEsNeto : false,
      proveedorCompraId: f.comprado ? f.proveedorCompraId || null : null,
      cuentaPagoId: f.comprado ? f.cuentaPagoId || null : null,
      compraConFactura: f.comprado ? f.compraConFactura : null,
      nota: f.nota,
      materialReal: f.materialReal?.trim() || null,
      cantidadReal: f.cantidadReal && f.cantidadReal.trim() !== "" ? aNumero(f.cantidadReal) : null,
      notaReal: f.notaReal?.trim() || null,
    })),
  );

  const totalFila = (f: Fila) => aNumero(f.cantidad) * aDinero(f.valorUnitario);

  // Se envía a mano (en vez de dejar que React use el formulario como acción)
  // porque React vacía los campos del formulario después de cada envío, también
  // cuando hay un error, y la persona perdía lo que había escrito.
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) {
      // Los campos obligatorios están en la primera pestaña.
      setTab("cotizacion");
      setTimeout(() => form.reportValidity(), 0);
      return;
    }
    const datos = new FormData(form);
    startTransition(() => formAction(datos));
  }

  useEffect(() => {
    if (state?.error) document.getElementById("error-guardado")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [state]);

  const conClase = (id: Pestana) => (tab === id ? "" : "hidden");
  const resumenCliente = (
    <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
      {incluyeMat && (
        <>
          <dt className="text-muted">Materiales e insumos</dt>
          <dd className="text-right text-foreground">{$(resultado.materiales)}</dd>
        </>
      )}
      {incluyeMO && (
        <>
          <dt className="text-muted">Mano de obra</dt>
          <dd className="text-right text-foreground">{$(resultado.manoDeObra)}</dd>
        </>
      )}
      <dt className="text-muted">Flete (a costo)</dt>
      <dd className="text-right text-foreground">{$(resultado.flete)}</dd>
      {resultado.otros > 0 && (
        <>
          <dt className="text-muted">Otros ítems</dt>
          <dd className="text-right text-foreground">{$(resultado.otros)}</dd>
        </>
      )}
      <dt className="border-t border-border pt-1 text-muted">Neto</dt>
      <dd className="border-t border-border pt-1 text-right text-foreground">{$(resultado.neto)}</dd>
      <dt className="text-muted">{documento === "no_aplica" ? "IVA (no aplica)" : `IVA ${iva}%`}</dt>
      <dd className="text-right text-foreground">{$(resultado.iva)}</dd>
      <dt className="border-t border-border pt-1 font-semibold text-foreground">Total</dt>
      <dd className="border-t border-border pt-1 text-right font-semibold text-foreground">{$(resultado.total)}</dd>
      <dt className="text-muted">Anticipo {anticipo}%</dt>
      <dd className="text-right text-foreground">{$(resultado.anticipo)}</dd>
      <dt className="text-muted">Saldo a la entrega</dt>
      <dd className="text-right text-foreground">{$(resultado.saldo)}</dd>
    </dl>
  );

  return (
    <div className="space-y-4">
      {/* Formulario vacío: los campos de todas las pestañas apuntan a él (atributo form). */}
      <form id={FORM} onSubmit={enviar} />
      <input type="hidden" form={FORM} name="items" value={itemsJson} />
      <input type="hidden" form={FORM} name="tab" value={tab} />
      {initial.version && <input type="hidden" form={FORM} name="version" value={initial.version} />}
      {volver && <input type="hidden" form={FORM} name="volver" value={volver} />}

      <nav className="-mx-4 flex overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0" role="tablist">
        {pestanas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={tab === p.id}
            onClick={() => setTab(p.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === p.id ? "border-accent text-accent" : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {p.texto}
          </button>
        ))}
      </nav>

      {/* ───────── Pestaña 1: lo que ve el cliente ───────── */}
      <div className={`space-y-4 ${conClase("cotizacion")}`}>
        <section className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className={labelClass}>Cliente</label>
            <SelectorCliente clientes={clientes} inicial={initial.clienteId} />
          </div>
          <div>
            <label className={labelClass}>Fecha</label>
            <input type="date" form={FORM} name="fecha" required defaultValue={initial.fecha} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Válida por (días)</label>
            <input type="number" form={FORM} name="validezDias" min={1} required defaultValue={initial.validezDias} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Documento</label>
            <select form={FORM} name="documento" value={documento} onChange={(e) => setDocumento(e.target.value as DocumentoCotizacion)} className={inputClass}>
              <option value="factura">Con factura (suma IVA)</option>
              <option value="boleta">Con boleta (IVA incluido)</option>
              <option value="no_aplica">No aplica (sin documento, sin IVA)</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className={labelClass}>Título de la cotización (solo para ti, sale en el listado)</label>
            <input
              form={FORM}
              name="titulo"
              required
              maxLength={120}
              placeholder="Ej: Cocina, Escritorio, Closet dormitorio"
              defaultValue={initial.titulo}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-3">
            <label className={labelClass}>Descripción del trabajo (la ve el cliente)</label>
            <textarea form={FORM} name="descripcion" required rows={4} defaultValue={initial.descripcion} className={inputClass} />
          </div>

          <div>
            <label className={labelClass}>Plazo estimado de trabajo</label>
            <input form={FORM} name="plazo" defaultValue={initial.plazo ?? ""} placeholder="Ej: 2 semanas" className={inputClass} />
          </div>
        </section>

        {paneles.cotizacion}

        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">Reglas de precio</h2>
          <input type="hidden" form={FORM} name="incluyeMateriales" value={incluyeMat ? "1" : "0"} />
          <input type="hidden" form={FORM} name="incluyeManoDeObra" value={incluyeMO ? "1" : "0"} />
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-foreground">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={incluyeMat} onChange={(e) => setIncluyeMat(e.target.checked)} />
              Cobrar materiales e insumos
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={incluyeMO} onChange={(e) => setIncluyeMO(e.target.checked)} />
              Cobrar mano de obra
            </label>
          </div>
          {(!incluyeMat || !incluyeMO) && (
            <p className="mb-3 text-xs text-muted">
              Lo desmarcado no se cobra ni sale en el PDF. Los materiales que sigas listando en Costeo cuentan como costo interno: si no los vas a comprar, quítalos de la lista.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className={labelChico}>Margen materiales %</label>
              <input form={FORM} name="margenPct" inputMode="decimal" value={margen} onChange={(e) => setMargen(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelChico}>Mano de obra %</label>
              <input form={FORM} name="manoDeObraPct" inputMode="decimal" value={moPct} onChange={(e) => setMoPct(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelChico}>Mano de obra $ (reemplaza al %)</label>
              <input form={FORM} name="manoDeObraManual" inputMode="numeric" value={moManual} onChange={(e) => setMoManual(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelChico}>Anticipo %</label>
              <input form={FORM} name="anticipoPct" inputMode="decimal" value={anticipo} onChange={(e) => setAnticipo(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelChico}>IVA %</label>
              <input form={FORM} name="ivaPct" inputMode="decimal" value={iva} onChange={(e) => setIva(e.target.value)} className={inputClass} />
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">Lo que se le cobra al cliente</h2>
          {resumenCliente}
        </section>
      </div>

      {/* ───────── Pestaña 2: costeo interno ───────── */}
      <div className={`space-y-4 ${conClase("costeo")}`}>
        <section className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
          <div>
            <div className="text-xs text-muted">Total al cliente</div>
            <div className="font-semibold text-foreground">{$(resultado.total)}</div>
          </div>
          <div>
            <div className="text-xs text-muted">Costo materiales + flete</div>
            <div className="font-semibold text-foreground">{$(resultado.costoMateriales + resultado.costoFlete)}</div>
          </div>
          <div>
            <div className="text-xs text-muted">Ganancia estimada</div>
            <div className="font-semibold text-foreground">{$(resultado.gananciaEstimada)}</div>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Materiales <span className="font-normal text-muted">(interno, el cliente no lo ve)</span>
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFilas((fs) => [...fs, filaVacia("material")])}
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
              >
                + Material
              </button>
              <button
                type="button"
                onClick={() => setFilas((fs) => [...fs, filaVacia("flete")])}
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
              >
                + Flete
              </button>
              <button
                type="button"
                onClick={() => setFilas((fs) => [...fs, filaVacia("otro")])}
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
              >
                + Otro ítem
              </button>
            </div>
          </div>

          <p className="mb-3 text-xs text-muted">
            Al marcar un material como comprado y anotar lo que pagaste, el gasto se registra solo en Egresos, asociado a esta
            cotización. Con “Factura” se anota el neto; con “Boleta”, lo pagado.
          </p>

          <ul className="space-y-3">
            {filas.map((f) => (
              <li key={f.key} className="rounded-lg border border-border bg-background p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <label className={labelChico}>{f.esOtro ? "Ítem (lo que ve el cliente)" : "Material"}</label>
                    <input className={celdaClass} value={f.material} onChange={(e) => cambiar(f.key, { material: e.target.value })} />
                    {f.esFlete && <span className="text-xs text-muted">Flete: a costo, sin margen</span>}
                    {f.esOtro && <span className="text-xs text-muted">Otro ítem: se cobra tal cual (cantidad × valor unitario), sin margen</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setFilas((fs) => fs.filter((x) => x.key !== f.key))}
                    className="mt-5 shrink-0 text-xs text-danger hover:underline"
                  >
                    Quitar
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-6">
                  <Campo etiqueta="Partida">
                    <input className={celdaClass} value={f.mueble ?? ""} onChange={(e) => cambiar(f.key, { mueble: e.target.value })} />
                  </Campo>
                  <Campo etiqueta="Medida / detalle">
                    <input className={celdaClass} value={f.detalle ?? ""} onChange={(e) => cambiar(f.key, { detalle: e.target.value })} />
                  </Campo>
                  <Campo etiqueta="Proveedor cotizado" className="col-span-2 lg:col-span-1">
                    <select className={celdaClass} value={f.proveedorId ?? ""} onChange={(e) => cambiar(f.key, { proveedorId: e.target.value || null })}>
                      <option value="">—</option>
                      {proveedores.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo etiqueta="Unidad">
                    <input className={celdaClass} value={f.unidad ?? ""} onChange={(e) => cambiar(f.key, { unidad: e.target.value })} />
                  </Campo>
                  <Campo etiqueta="Cantidad">
                    <input className={celdaClass} inputMode="decimal" value={f.cantidad} onChange={(e) => cambiar(f.key, { cantidad: e.target.value })} />
                  </Campo>
                  <Campo etiqueta="Valor unitario">
                    <input className={celdaClass} inputMode="decimal" value={f.valorUnitario} onChange={(e) => cambiar(f.key, { valorUnitario: e.target.value })} />
                  </Campo>
                </div>
                <div className="mt-1 text-right text-sm text-muted">
                  Total cotizado <span className="font-medium text-foreground">{$(totalFila(f))}</span>
                </div>

                <label className="mt-2 flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={f.comprado}
                    onChange={(e) =>
                      cambiar(f.key, {
                        comprado: e.target.checked,
                        fechaCompra: e.target.checked ? (f.fechaCompra ?? hoyEnChile()) : f.fechaCompra,
                      })
                    }
                  />
                  Ya lo compré
                </label>

                {f.comprado && (
                  <div className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-surface p-2 lg:grid-cols-6">
                    <Campo etiqueta="Dónde lo compré" className="col-span-2">
                      <select
                        className={celdaClass}
                        value={f.proveedorCompraId ?? ""}
                        onChange={(e) => cambiar(f.key, { proveedorCompraId: e.target.value || null })}
                      >
                        <option value="">{f.proveedorId ? "Donde se cotizó" : "—"}</option>
                        {proveedores.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nombre}
                          </option>
                        ))}
                      </select>
                    </Campo>
                    <Campo etiqueta="Precio pagado" className="col-span-2 lg:col-span-2">
                      <div className="flex gap-1">
                        <input
                          className={`${celdaBase} min-w-0 flex-1`}
                          inputMode="decimal"
                          value={f.precioReal ?? ""}
                          onChange={(e) => cambiar(f.key, { precioReal: e.target.value })}
                        />
                        <select
                          className={`${celdaBase} w-[4.6rem] shrink-0 px-1 text-xs`}
                          value={f.precioRealEsNeto ? "neto" : "iva"}
                          onChange={(e) => cambiarModoPrecio(f, e.target.value === "neto")}
                        >
                          <option value="iva">c/ IVA</option>
                          <option value="neto">Neto</option>
                        </select>
                      </div>
                    </Campo>
                    <Campo etiqueta="Documento">
                      <select
                        className={celdaClass}
                        value={f.compraConFactura === null ? "" : f.compraConFactura ? "factura" : "boleta"}
                        onChange={(e) => cambiar(f.key, { compraConFactura: e.target.value === "" ? null : e.target.value === "factura" })}
                      >
                        <option value="">—</option>
                        <option value="factura">Factura</option>
                        <option value="boleta">Boleta</option>
                      </select>
                    </Campo>
                    <Campo etiqueta="Fecha">
                      <input type="date" className={celdaClass} value={f.fechaCompra ?? ""} onChange={(e) => cambiar(f.key, { fechaCompra: e.target.value || null })} />
                    </Campo>
                    {cuentas.length > 0 && (
                      <Campo etiqueta="Pagué con la cuenta" className="col-span-2 lg:col-span-2">
                        <select
                          className={celdaClass}
                          value={f.cuentaPagoId ?? ""}
                          onChange={(e) => cambiar(f.key, { cuentaPagoId: e.target.value || null })}
                        >
                          <option value="">Sin asignar</option>
                          {cuentas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                            </option>
                          ))}
                        </select>
                      </Campo>
                    )}
                    <Campo etiqueta="Pago" className="col-span-2 lg:col-span-2">
                      <select
                        className={celdaClass}
                        value={f.tipoPago ?? ""}
                        onChange={(e) => cambiar(f.key, { tipoPago: (e.target.value || null) as ItemInicial["tipoPago"] })}
                      >
                        <option value="">Transferencia</option>
                        <option value="efectivo">Efectivo</option>
                        <option value="tarjeta">Tarjeta</option>
                        <option value="cheque">Cheque</option>
                      </select>
                    </Campo>
                    {f.precioRealEsNeto && f.precioReal && (
                      <div className="col-span-2 text-xs text-muted lg:col-span-4">
                        Con IVA serían {$(precioConIva(f) ?? 0)}.
                      </div>
                    )}
                  </div>
                )}

                {/* Lo real de la obra: no cambia lo cotizado ni lo que ve el cliente. */}
                <details className="mt-2 rounded-md border border-border" open={!!(f.materialReal || f.cantidadReal || f.notaReal)}>
                  <summary className="cursor-pointer px-2 py-1.5 text-xs text-muted hover:text-foreground">
                    Cambió algo en la obra (otro material, otra cantidad)
                  </summary>
                  <div className="grid grid-cols-2 gap-2 p-2 lg:grid-cols-6">
                    <Campo etiqueta="Material realmente usado" className="col-span-2 lg:col-span-3">
                      <input
                        className={celdaClass}
                        value={f.materialReal ?? ""}
                        placeholder="Igual a lo cotizado"
                        onChange={(e) => cambiar(f.key, { materialReal: e.target.value })}
                      />
                    </Campo>
                    <Campo etiqueta="Cantidad real" className="col-span-2 lg:col-span-1">
                      <input
                        className={celdaClass}
                        inputMode="decimal"
                        value={f.cantidadReal ?? ""}
                        placeholder={f.cantidad}
                        onChange={(e) => cambiar(f.key, { cantidadReal: e.target.value })}
                      />
                    </Campo>
                    <Campo etiqueta="Por qué cambió" className="col-span-2 lg:col-span-2">
                      <input className={celdaClass} value={f.notaReal ?? ""} onChange={(e) => cambiar(f.key, { notaReal: e.target.value })} />
                    </Campo>
                  </div>
                </details>
              </li>
            ))}
            {filas.length === 0 && (
              <li className="px-2 py-6 text-center text-sm text-muted">Agrega los materiales con “+ Material”.</li>
            )}
          </ul>
        </section>

        {paneles.costeo}

        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Interno</h2>
          <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted">Costo de materiales + flete</dt>
            <dd className="text-right text-foreground">{$(resultado.costoMateriales + resultado.costoFlete)}</dd>
            <dt className="text-muted">Ganancia estimada (neto − costo)</dt>
            <dd className="text-right text-foreground">{$(resultado.gananciaEstimada)}</dd>
            <dt className="text-muted">Gastado en materiales</dt>
            <dd className="text-right text-foreground">{resultado.gastadoReal > 0 ? $(resultado.gastadoReal) : "—"}</dd>
            {extrasConIva > 0 && (
              <>
                <dt className="text-muted">Gastos no cotizados</dt>
                <dd className="text-right text-foreground">{$(extrasConIva)}</dd>
                <dt className="text-muted">Gastado de verdad (total)</dt>
                <dd className="text-right text-foreground">{$(resultado.gastadoReal + extrasConIva)}</dd>
              </>
            )}
            <dt className="text-muted">Ganancia real</dt>
            <dd className="text-right text-foreground">
              {resultado.gastadoReal + extrasConIva <= 0 ? "(aún sin compras)" : $(resultado.neto - resultado.gastadoReal - extrasConIva)}
            </dd>
            <dt className="text-muted">Materiales por comprar</dt>
            <dd className="text-right text-foreground">{resultado.pendientesDeCompra}</dd>
          </dl>

          {resultado.comprasConBoleta > 0 && (
            <p className="mt-3 rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
              {resultado.comprasConBoleta === 1
                ? "1 compra se hizo con boleta"
                : `${resultado.comprasConBoleta} compras se hicieron con boleta`}
              : ese IVA no se recupera, así que la ganancia real puede quedar más corta de lo que parece.
            </p>
          )}
        </section>
      </div>

      {paneles.cobros && <div className={conClase("cobros")}>{paneles.cobros}</div>}

      {/* Guardar: solo en las pestañas que se guardan juntas. */}
      {(tab === "cotizacion" || tab === "costeo") && (
        <div className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          {yaEnviada && confirmaCambio && (
            <input type="hidden" form={FORM} name="confirmaCambioEnviada" value="on" />
          )}
          {yaEnviada && confirmaCambio && (
            <p className="text-xs text-muted">
              Confirmaste cambiar lo que el cliente ya recibió.{" "}
              <button type="button" onClick={() => setConfirmaCambio(false)} className="text-accent hover:underline">
                Deshacer
              </button>
            </p>
          )}
          {yaEnviada && !confirmaCambio && (!avisoCerrado || !!state?.error?.includes("casilla")) && (
            <div className="flex items-start gap-2 rounded-md bg-warning-bg px-3 py-2 text-xs text-warning">
              <label className="flex flex-1 items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={false}
                  onChange={() => setConfirmaCambio(true)}
                />
                <span>
                  Esta cotización ya está “{initial.estado}”. Marca esta casilla solo si quieres cambiar lo que el cliente ya recibió
                  (precio, descripción, plazo). Anotar compras no necesita confirmación.
                </span>
              </label>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => setAvisoCerrado(true)}
                className="-mr-1 -mt-1 shrink-0 px-2 py-1 text-base leading-none hover:text-foreground"
              >
                ×
              </button>
            </div>
          )}
          {state?.error && (
            <p id="error-guardado" role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
              {state.error}
            </p>
          )}
          <button
            type="submit"
            form={FORM}
            disabled={pending}
            className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60 sm:w-auto"
          >
            {pending ? "Guardando..." : cotizacionId ? "Guardar cambios" : "Crear cotización"}
          </button>
        </div>
      )}
    </div>
  );
}
