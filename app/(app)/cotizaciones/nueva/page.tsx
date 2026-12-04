import Link from "next/link";
import { hoyEnChile } from "@/lib/fechas";
import { listarClientes } from "@/lib/services/clientes";
import { listarProveedores } from "@/lib/services/proveedores";
import { reglasPorDefecto } from "@/lib/services/cotizaciones";
import { CotizacionForm } from "../cotizacion-form";

export default async function NuevaCotizacionPage() {
  const [reglas, clientes, proveedores] = await Promise.all([
    reglasPorDefecto(),
    listarClientes(),
    listarProveedores(),
  ]);

  return (
    <div>
      <Link href="/cotizaciones" className="text-sm text-muted hover:text-accent hover:underline">
        &larr; Cotizaciones
      </Link>
      <h1 className="mt-1 mb-4 text-lg font-semibold text-foreground">Nueva cotización</h1>
      <CotizacionForm
        clientes={clientes.map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut, lugar: c.ciudad || c.comuna }))}
        proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))}
        initial={{
          fecha: hoyEnChile(),
          validezDias: reglas.validezDias,
          clienteId: null,
          titulo: "",
          descripcion: "",
          documento: "factura",
          margenPct: reglas.margenPct,
          manoDeObraPct: reglas.manoDeObraPct,
          manoDeObraManual: null,
          anticipoPct: reglas.anticipoPct,
          ivaPct: reglas.ivaPct,
          melamina: null,
          espesorMelaminaMm: 15,
          plazo: null,
          items: [],
        }}
      />
    </div>
  );
}
