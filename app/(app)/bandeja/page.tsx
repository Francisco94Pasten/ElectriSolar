import { requireRol } from "@/lib/auth/dal";
import { listarBandeja, listarDescartadosSolos } from "@/lib/services/bandeja";
import { recuperarAvisoAction } from "./actions";
import { listarCategoriasPersonales, listarCategoriasTransferencia } from "@/lib/services/personal";
import { listarCategoriasMovimiento } from "@/lib/services/movimientos";
import { listarCategoriasDeCobro, listarTrabajosParaGastos } from "@/lib/services/cotizaciones";
import { TarjetaAviso, type AvisoVista, type Listas } from "./tarjeta-aviso";

export default async function BandejaPage() {
  await requireRol("administrador");
  const [{ avisos, cuentas }, personales, transferencia, negEgreso, negIngreso, trabajos, cobro, descartados] = await Promise.all([
    listarBandeja(),
    listarCategoriasPersonales(),
    listarCategoriasTransferencia(),
    listarCategoriasMovimiento("egreso"),
    listarCategoriasMovimiento("ingreso"),
    listarTrabajosParaGastos(),
    listarCategoriasDeCobro(),
    listarDescartadosSolos(),
  ]);

  const opcion = (c: { id: string; nombre: string }) => ({ id: c.id, nombre: c.nombre });
  const listas: Listas = {
    cuentas: cuentas.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, ambito: c.ambito })),
    persEgreso: personales.filter((c) => c.tipo === "egreso").map(opcion),
    persIngreso: personales.filter((c) => c.tipo === "ingreso").map(opcion),
    negEgreso: negEgreso.map(opcion),
    negIngreso: negIngreso.map(opcion),
    transferencia: transferencia.map(opcion),
    trabajos: trabajos.map((t) => ({ id: t.id, numero: t.numero, cliente: t.cliente })),
    cobro: cobro.map(opcion),
  };

  const lista = avisos as AvisoVista[];
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Por confirmar</h1>
        <p className="text-sm text-muted">
          Avisos de tus bancos (notificaciones del celular y correos). Nada se anota hasta que lo confirmes aquí.
        </p>
      </div>
      <section className="rounded-lg border border-border bg-surface">
        <ul className="divide-y divide-border">
          {lista.map((a) => (
            <TarjetaAviso key={a.id} aviso={a} listas={listas} />
          ))}
          {lista.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted">No hay avisos por confirmar.</li>
          )}
        </ul>
      </section>
      {descartados.length > 0 && (
        <details className="rounded-lg border border-border bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm text-muted">
            Publicidad descartada sola (últimos 7 días): {descartados.length}
          </summary>
          <ul className="divide-y divide-border">
            {descartados.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-sm">
                <p className="min-w-0 flex-1 text-muted">{d.extracto}</p>
                <form action={recuperarAvisoAction.bind(null, d.id)}>
                  <button type="submit" className="rounded-md border border-border px-3 py-1 text-xs text-foreground hover:bg-background">
                    Era un movimiento
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
