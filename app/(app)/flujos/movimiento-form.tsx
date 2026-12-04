"use client";

import { useActionState, useRef, useEffect, useState } from "react";
import { crearMovimientoAction, actualizarMovimientoAction } from "./actions";
import { hoyEnChile } from "@/lib/fechas";

type CategoriaMovimiento = { id: string; nombre: string };

// Con factura se anota el NETO; con boleta o sin documento, el total
// pagado. La nota de credito resta.
const OPCIONES_TIPO_DOCUMENTO_INGRESO = [
  { value: "factura", label: "Factura" },
  { value: "boleta", label: "Boleta" },
  { value: "nota_credito", label: "Nota de credito" },
  { value: "sin_documento", label: "Sin documento" },
];

const OPCIONES_TIPO_DOCUMENTO_EGRESO = OPCIONES_TIPO_DOCUMENTO_INGRESO;

type LineaProducto = {
  key: number;
  productoId: string;
  // Solo para mostrar en el autocompletado (ProductoAutocomplete busca en
  // vivo contra el catalogo — ya no hace falta precargarlo entero en la
  // pagina solo para armar un <select>, que ademas en movil era
  // inutilizable con miles de opciones).
  productoLabel: string;
  stockDisponible: number;
  cantidad: string;
  precioUnitario: string;
};

type LineaCheque = {
  key: number;
  fecha: string;
  monto: string;
  numeroCheque: string;
};

let nextKey = 1;

export function MovimientoForm({
  tipo,
  categorias,
  movimientoId,
  initial,
  trabajos,
}: {
  tipo: "ingreso" | "egreso";
  categorias: CategoriaMovimiento[];
  movimientoId?: string;
  // Trabajos a los que se puede asociar un gasto. Si viene, el formulario
  // pide elegir uno (o "gasto del taller"); si no, no pregunta.
  trabajos?: { id: string; numero: string; cliente: string | null }[];
  initial?: {
    cotizacionId?: string | null;
    esTaller?: boolean;
    fecha: string;
    concepto: string;
    clienteProveedor: string | null;
    categoriaMovimientoId: string;
    documento: string | null;
    tipoDocumento: "factura" | "boleta" | "nota_credito" | "sin_documento";
    valor: string;
    tipoPago: "efectivo" | "transferencia" | "tarjeta" | "cheque";
    productos?: {
      productoId: string;
      cantidad: number;
      precioUnitario: string;
      codigoPropio: string | null;
      descripcion: string | null;
    }[];
    cheques?: {
      fecha: string;
      monto: string;
      numeroCheque: string | null;
    }[];
  };
}) {
  const accion = movimientoId
    ? actualizarMovimientoAction.bind(null, tipo, movimientoId)
    : crearMovimientoAction.bind(null, tipo);
  const [state, formAction, pending] = useActionState(accion, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  const [lineas, setLineas] = useState<LineaProducto[]>(() =>
    (initial?.productos ?? []).map((l) => ({
      key: nextKey++,
      productoId: l.productoId,
      productoLabel: [l.codigoPropio, l.descripcion].filter(Boolean).join(" — "),
      stockDisponible: 0,
      cantidad: String(l.cantidad),
      precioUnitario: l.precioUnitario,
    })),
  );

  // Sin preseleccion (2026-10-16): "transferencia" por defecto hacia que
  // se guardara como transferencia un pago que fue en efectivo, solo por
  // no haber tocado el campo.
  const [tipoPago, setTipoPago] = useState<string>(initial?.tipoPago ?? "");
  const [cheques, setCheques] = useState<LineaCheque[]>(() =>
    (initial?.cheques ?? []).map((c) => ({
      key: nextKey++,
      fecha: c.fecha,
      monto: c.monto,
      numeroCheque: c.numeroCheque ?? "",
    })),
  );

  const [valor, setValor] = useState(initial?.valor ?? "");

  // Total de la venta = suma de (precio unitario x cantidad) de cada
  // producto. Se escribe solo en el campo Valor cada vez que cambia, pero
  // queda editable: si se ajusta a mano (un redondeo, un descuento), ese
  // numero se respeta hasta que se vuelvan a tocar los productos.
  const totalProductos = lineas.reduce(
    (suma, l) => suma + (Number(l.precioUnitario) || 0) * (Number(l.cantidad) || 0),
    0,
  );
  const [ultimoTotalVisto, setUltimoTotalVisto] = useState(totalProductos);
  if (totalProductos !== ultimoTotalVisto) {
    setUltimoTotalVisto(totalProductos);
    // Con 0 no se pisa nada: puede ser un ingreso sin productos, donde el
    // valor se escribe a mano.
    if (totalProductos > 0) setValor(String(totalProductos));
  }

  useEffect(() => {
    if (state?.ok && !movimientoId) formRef.current?.reset();
  }, [state, movimientoId]);

  // Limpia las lineas de productos/cheques tras un alta exitosa,
  // sincronizado al render (no en el efecto) para no encadenar un
  // setState dentro de otro.
  const [ultimoStateVisto, setUltimoStateVisto] = useState(state);
  // El select de Documento es no controlado (defaultValue), y form.reset()
  // no siempre lo devuelve a "Elegir..." tras un alta: se quedaba
  // mostrando el documento del ingreso anterior. Cambiarle la key
  // lo vuelve a montar en blanco.
  const [resetKey, setResetKey] = useState(0);
  if (state !== ultimoStateVisto) {
    setUltimoStateVisto(state);
    if (state?.ok && !movimientoId) {
      setLineas([]);
      setCheques([]);
      setTipoPago("transferencia");
      setValor("");
      setResetKey((n) => n + 1);
    }
  }




  function agregarCheque() {
    setCheques((cs) => [
      ...cs,
      { key: nextKey++, fecha: hoyEnChile(), monto: "", numeroCheque: "" },
    ]);
  }

  function actualizarCheque(key: number, cambios: Partial<LineaCheque>) {
    setCheques((cs) => cs.map((c) => (c.key === key ? { ...c, ...cambios } : c)));
  }

  function quitarCheque(key: number) {
    setCheques((cs) => cs.filter((c) => c.key !== key));
  }

  const inputClass =
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent";
  const labelClass = "mb-1 block text-sm font-medium text-foreground";

  return (
    <form
      ref={formRef}
      action={formAction}
      className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3"
    >
      <div data-testid="boton-guardar-arriba" className="flex justify-end sm:col-span-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Guardando..." : movimientoId ? "Guardar cambios" : `Registrar ${tipo}`}
        </button>
      </div>
      <div>
        <label className={labelClass}>Fecha</label>
        <input
          name="fecha"
          type="date"
          required
          defaultValue={initial?.fecha ?? hoyEnChile()}
          className={inputClass}
        />
      </div>
      <div className="sm:col-span-2">
        <label className={labelClass}>Concepto</label>
        <input
          name="concepto"
          required
          defaultValue={initial?.concepto}
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>
          {tipo === "ingreso" ? "Cliente" : "Proveedor"}
        </label>
        <input
          name="clienteProveedor"
          defaultValue={initial?.clienteProveedor ?? ""}
          className={inputClass}
        />
      </div>
      {trabajos && (
        <div className="sm:col-span-2">
          <label className={labelClass}>¿A qué trabajo va este gasto?</label>
          <select
            key={resetKey}
            name="destino"
            required
            defaultValue={initial?.esTaller ? "taller" : (initial?.cotizacionId ?? "")}
            className={inputClass}
          >
            <option value="" disabled>
              Elegir...
            </option>
            <option value="taller">Gasto del taller (herramientas, instrumentos, mejoras)</option>
            {trabajos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.numero}
                {t.cliente ? ` · ${t.cliente}` : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className={labelClass}>Categoria</label>
        <select
          name="categoriaMovimientoId"
          required
          defaultValue={initial?.categoriaMovimientoId}
          className={inputClass}
        >
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass}>Documento</label>
        {/* Select nativo y no Combobox (2026-10-16): son cuatro opciones
            fijas, no hay nada que autocompletar, y el Combobox no muestra
            la flecha que indica que es una lista. Ademas arranca VACIO: no
            hay un documento "normal", hay que elegirlo a conciencia. */}
        <select
          key={resetKey}
          name="tipoDocumento"
          required
          defaultValue={initial?.tipoDocumento ?? ""}
          className={inputClass}
        >
          <option value="" disabled>
            Elegir...
          </option>
          {(tipo === "ingreso"
            ? OPCIONES_TIPO_DOCUMENTO_INGRESO
            : OPCIONES_TIPO_DOCUMENTO_EGRESO
          ).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass}>N° o referencia del documento (opcional)</label>
        <input
          name="documento"
          placeholder="NO APLICA"
          defaultValue={initial?.documento ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>Valor</label>
        <input
          name="valor"
          type="number"
          step="any"
          required
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className={inputClass}
        />
        {tipo === "ingreso" && totalProductos > 0 && (
          <p className="mt-1 text-xs text-muted">
            Suma de los productos: $ {Math.round(totalProductos).toLocaleString("es-CL")} — puedes
            editarlo.
          </p>
        )}
      </div>
      <div>
        <label className={labelClass}>Tipo de pago</label>
        <select
          name="tipoPago"
          required
          value={tipoPago}
          onChange={(e) => setTipoPago(e.target.value)}
          className={inputClass}
        >
          <option value="" disabled>
            Elegir...
          </option>
          <option value="transferencia">Transferencia</option>
          <option value="efectivo">Efectivo</option>
          <option value="tarjeta">Tarjeta</option>
          <option value="cheque">Cheque</option>
        </select>
      </div>

      {tipoPago === "cheque" && (
        <div className="sm:col-span-3 rounded-md border border-border p-3">
          <input type="hidden" name="chequesJson" value={JSON.stringify(cheques)} />
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">
              Cheques (fecha y monto por cada uno)
            </span>
            <button
              type="button"
              onClick={agregarCheque}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
            >
              + Agregar cheque
            </button>
          </div>

          {cheques.length === 0 ? (
            <p className="text-xs text-muted">Sin cheques anotados todavia.</p>
          ) : (
            <div className="space-y-2">
              {cheques.map((c) => (
                <div key={c.key} className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={c.fecha}
                    onChange={(e) => actualizarCheque(c.key, { fecha: e.target.value })}
                    className={`${inputClass} w-40`}
                  />
                  <input
                    type="number"
                    step="any"
                    value={c.monto}
                    onChange={(e) => actualizarCheque(c.key, { monto: e.target.value })}
                    placeholder="Monto"
                    className={`${inputClass} w-28`}
                  />
                  <input
                    type="text"
                    value={c.numeroCheque}
                    onChange={(e) =>
                      actualizarCheque(c.key, { numeroCheque: e.target.value })
                    }
                    placeholder="N° cheque (opcional)"
                    className={`${inputClass} flex-1 min-w-[10rem]`}
                  />
                  <button
                    type="button"
                    onClick={() => quitarCheque(c.key)}
                    className="text-xs text-danger hover:underline"
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {state?.error && (
        <p className="sm:col-span-3 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && movimientoId && (
        <p className="sm:col-span-3 rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          Guardado.
        </p>
      )}

      <div className="sm:col-span-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {pending
            ? "Guardando..."
            : movimientoId
              ? "Guardar cambios"
              : `Registrar ${tipo}`}
        </button>
      </div>
    </form>
  );
}
