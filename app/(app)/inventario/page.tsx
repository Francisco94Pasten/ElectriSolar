import { requireRol } from "@/lib/auth/dal";
import { formatoCantidad, listarInventario } from "@/lib/services/compras";
import { listarTrabajosParaGastos } from "@/lib/services/cotizaciones";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { descartarInventarioAction, usarInventarioAction } from "../compras/actions";

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const celda = "rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground";

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  await requireRol("administrador");
  const sp = await searchParams;
  const [items, trabajos] = await Promise.all([listarInventario(), listarTrabajosParaGastos()]);
  const hay = items.filter((i) => Number(i.cantidad) > 0.0005);
  const valor = hay.reduce((a, i) => a + Number(i.cantidad) * Number(i.costoUnitarioConIva), 0);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Inventario de remanentes</h1>
        <p className="text-sm text-muted">
          Lo que sobró de tus compras y sirve para próximos proyectos. Al usarlo en una cotización se suma a su costo real a lo que costó, sin gasto nuevo (ya lo pagaste). También puedes pedírselo a el asistente.
        </p>
      </div>
      {sp.error && <p className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{sp.error}</p>}
      {sp.ok && <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">Listo, cargado a la cotización.</p>}
      {hay.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-4 py-6 text-center text-sm text-muted">No hay remanentes todavía.</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {hay.length} materiales · valor aproximado <span className="font-semibold text-foreground">{$(valor)}</span> (con IVA)
          </p>
          <div className="space-y-2">
            {hay.map((i) => (
              <div key={i.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-foreground">{i.descripcion}</span>
                  <span className="tabular-nums text-foreground">
                    {formatoCantidad(Number(i.cantidad), i.unidad)} · {$(Number(i.costoUnitarioConIva))} c/u
                  </span>
                </div>
                {i.nota && <p className="text-xs text-muted">{i.nota}</p>}
                <form action={usarInventarioAction} className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="itemId" value={i.id} />
                  <select name="cotizacionId" className={celda} defaultValue="">
                    <option value="">Usar en la cotización…</option>
                    {trabajos.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.numero} {t.cliente ? `· ${t.cliente}` : ""}
                      </option>
                    ))}
                  </select>
                  <input name="cantidad" inputMode="decimal" placeholder="Cantidad" className={`${celda} w-24`} />
                  <button type="submit" className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-accent-foreground hover:bg-accent-hover">
                    Usar
                  </button>
                </form>
                <form action={descartarInventarioAction.bind(null, i.id)} className="mt-1">
                  <ConfirmSubmitButton className="text-xs text-danger hover:underline" confirmMessage={`¿Sacar «${i.descripcion}» del inventario?`}>
                    Sacar del inventario
                  </ConfirmSubmitButton>
                </form>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
