import Link from "next/link";
import { enlaceFicha } from "@/lib/volver";
import { eliminarMovimientoAction } from "./actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

type Movimiento = {
  id: string;
  fecha: string | Date;
  concepto: string;
  clienteProveedor: string | null;
  categoriaNombre: string | null;
  documento: string | null;
  tipoDocumento: "factura" | "boleta" | "nota_credito" | "sin_documento";
  valor: string;
  tipoPago: string;
  origen: string;
  esTaller?: boolean;
  numeroCotizacion?: string | null;
};

const TIPO_DOCUMENTO_LABEL: Record<Movimiento["tipoDocumento"], string> = {
  factura: "Factura",
  boleta: "Boleta",
  nota_credito: "Nota de credito",
  sin_documento: "Sin documento",
};

export function MovimientoLista({
  tipo,
  movimientos,
  volver,
}: {
  tipo: "ingreso" | "egreso";
  movimientos: Movimiento[];
  // A donde vuelve la flecha del detalle: la lista tal como se ve ahora,
  // con su rango de fechas.
  volver: string;
}) {
  const total = movimientos.reduce((acc, m) => acc + Number(m.valor), 0);
  const base = `/flujos/${tipo === "ingreso" ? "ingresos" : "egresos"}`;
  const detalle = (id: string) => enlaceFicha(`${base}/${id}`, volver);

  // Cada celda de datos es un link que ocupa toda la celda (padding
  // incluido), asi se puede entrar al detalle tocando cualquier parte de
  // la fila. La ultima columna queda fuera a proposito: ahi viven
  // Editar/Eliminar y no deben disparar la navegacion.
  const Celda = ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <td className="p-0">
      <Link href={href} className={`block px-4 py-2 ${className ?? ""}`}>
        {children}
      </Link>
    </td>
  );

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="whitespace-nowrap px-4 py-2">Fecha</th>
            <th className="px-4 py-2">Concepto</th>
            <th className="px-4 py-2">{tipo === "ingreso" ? "Cliente" : "Proveedor"}</th>
            <th className="px-4 py-2">Categoria</th>
            <th className="px-4 py-2">Documento</th>
            <th className="px-4 py-2">Tipo pago</th>
            <th className="px-4 py-2 text-right">Valor</th>
            <th className="px-4 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {movimientos.map((m) => (
            <tr
              key={m.id}
              className="border-b border-border last:border-0 hover:bg-surface-hover"
            >
              <Celda href={detalle(m.id)} className="whitespace-nowrap text-muted">
                {new Date(m.fecha).toLocaleDateString("es-CL", { timeZone: "UTC" })}
              </Celda>
              <Celda href={detalle(m.id)} className="text-foreground">
                {m.concepto}
                {m.numeroCotizacion && (
                  <span className="block text-xs text-accent">Trabajo {m.numeroCotizacion}</span>
                )}
                {m.esTaller && <span className="block text-xs text-muted">Gasto del taller</span>}
              </Celda>
              <Celda href={detalle(m.id)} className="text-muted">
                {m.clienteProveedor ?? "-"}
              </Celda>
              <Celda href={detalle(m.id)} className="text-muted">
                {m.categoriaNombre ?? "-"}
              </Celda>
              <Celda href={detalle(m.id)} className="text-muted">
                {TIPO_DOCUMENTO_LABEL[m.tipoDocumento]}
                {m.documento && (
                  <span className="block text-xs text-muted/70">{m.documento}</span>
                )}
              </Celda>
              <Celda href={detalle(m.id)} className="capitalize text-muted">
                {m.tipoPago}
              </Celda>
              <Celda href={detalle(m.id)} className="text-right text-foreground">
                ${Number(m.valor).toLocaleString("es-CL")}
                {m.tipoDocumento === "factura" && <span className="block text-xs text-muted">neto</span>}
              </Celda>
              <td className="px-4 py-2 text-right">
                <div className="flex items-center justify-end gap-3">
                  {m.origen !== "manual" && (
                    <span className="text-xs text-muted">auto</span>
                  )}
                  <Link href={detalle(m.id)} className="text-xs text-accent hover:underline">
                    Ver detalle
                  </Link>
                  {m.origen !== "compra_trabajo" && m.origen !== "compra" && (
                    <form action={eliminarMovimientoAction.bind(null, tipo, m.id)}>
                      <ConfirmSubmitButton
                        className="text-xs text-danger hover:underline"
                        confirmMessage={
                          m.origen === "cotizacion"
                            ? `¿Eliminar "${m.concepto}"? Se generó solo al cobrar un trabajo — borrarlo NO cambia la cotización, solo saca este registro de dinero. No se puede deshacer.`
                            : `¿Eliminar "${m.concepto}"? Esta accion no se puede deshacer.`
                        }
                      >
                        Eliminar
                      </ConfirmSubmitButton>
                    </form>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {movimientos.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-6 text-center text-sm text-muted">
                Todavia no hay {tipo === "ingreso" ? "ingresos" : "egresos"}{" "}
                registrados.
              </td>
            </tr>
          )}
        </tbody>
        {movimientos.length > 0 && (
          <tfoot>
            <tr className="border-t border-border font-medium">
              <td colSpan={6} className="px-4 py-2 text-right text-muted">
                Total
              </td>
              <td className="px-4 py-2 text-right text-foreground">
                ${total.toLocaleString("es-CL")}
              </td>
              <td></td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
