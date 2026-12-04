import Link from "next/link";
import { notFound } from "next/navigation";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { listarClientes } from "@/lib/services/clientes";
import { listarProveedores } from "@/lib/services/proveedores";
import { verifySession } from "@/lib/auth/dal";
import { listarCuentasPersonales } from "@/lib/services/personal";
import { HistorialEtapas } from "../historial-etapas";
import { VersionesEnviadas } from "../versiones-enviadas";
import { listarVersiones } from "@/lib/services/cotizacion-versiones";
import { fechaEnChile } from "@/lib/fechas";
import type { EtapaCotizacion } from "@/lib/cotizaciones/etapas";
import {
  fechasDe,
  itemsParaCalculo,
  listarImagenesCotizacion,
  listarCategoriasDeCobro,
  listarCobros,
  obtenerCotizacion,
  reglasDe,
} from "@/lib/services/cotizaciones";
import { calcularCotizacion } from "@/lib/cotizaciones/calculo";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { CotizacionForm } from "../cotizacion-form";
import { CostoReal } from "../costo-real";
import { PropuestasCowork } from "../propuestas-cowork";
import { propuestasPendientesDe } from "@/lib/asistente/propuestas-cowork";
import { ImagenesDiseno } from "../imagenes-diseno";
import { Cobros } from "../cobros";
import { cambiarEstadoAction, eliminarCotizacionYVolverAction } from "../actions";

const SIGUIENTES = {
  borrador: [{ estado: "enviada", texto: "Marcar como enviada" }],
  enviada: [
    { estado: "aceptada", texto: "Marcar como aceptada" },
    { estado: "rechazada", texto: "Marcar como rechazada" },
    { estado: "borrador", texto: "Volver a borrador" },
  ],
  aceptada: [
    { estado: "terminada", texto: "Marcar como terminada" },
    { estado: "enviada", texto: "Volver a enviada" },
  ],
  terminada: [
    { estado: "entregada", texto: "Marcar como entregada" },
    { estado: "aceptada", texto: "Volver a aceptada" },
  ],
  entregada: [{ estado: "terminada", texto: "Volver a terminada" }],
  rechazada: [{ estado: "borrador", texto: "Volver a borrador" }],
} as const;

export default async function CotizacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const atras = leerVolver(sp[PARAM_VOLVER], { href: "/cotizaciones", texto: "Cotizaciones" });

  const [cot, clientes, proveedores, cobrosInfo, categoriasCobro, imagenesDiseno, versiones, propuestasCowork] = await Promise.all([
    obtenerCotizacion(id),
    listarClientes(),
    listarProveedores(),
    listarCobros(id),
    listarCategoriasDeCobro(),
    listarImagenesCotizacion(id),
    listarVersiones(id),
    propuestasPendientesDe(id),
  ]);
  if (!cot) notFound();
  // Las cuentas son personales: solo las ve el administrador.
  const sesion = await verifySession();
  const cuentasPago =
    sesion.rol === "administrador" ? (await listarCuentasPersonales()).map((c) => ({ id: c.id, nombre: c.nombre })) : [];
  const resultado = calcularCotizacion(itemsParaCalculo(cot.items, cot.extras), reglasDe(cot));

  const version = cot.updatedAt.toISOString();
  const pdfVersion = new Date().getTime();
  const tabInicial = sp.cobro === "1" ? "cobros" : ["cotizacion", "costeo"].includes(String(sp.tab)) ? (String(sp.tab) as "cotizacion" | "costeo") : "cotizacion";
  const volverParam = typeof sp[PARAM_VOLVER] === "string" ? sp[PARAM_VOLVER] : undefined;

  return (
    <div>
      <Link href={atras.href} className="text-sm text-muted hover:text-accent hover:underline">
        &larr; {atras.texto}
      </Link>
      <div className="mt-1 mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold text-foreground">
          {cot.numero} <span className="text-sm font-normal text-muted">· {cot.estado}</span>
        </h1>
        <div className="flex flex-wrap gap-2">
          {/* Envía el formulario de abajo (atributo form), sin duplicarlo. */}
          <button
            type="submit"
            form="form-cotizacion"
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            Guardar cambios
          </button>
          <a
            // ?v= cambia en cada visita: el celular no reutiliza un PDF viejo guardado con la misma dirección.
            href={`/api/cotizaciones/${id}/pdf?v=${pdfVersion}`}
            target="_blank"
            rel="noopener"
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
          >
            Ver PDF
          </a>
          <Link
            href={`/redes/nueva?cotizacion=${id}`}
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
          >
            Crear publicación de este trabajo
          </Link>
          {SIGUIENTES[cot.estado].map((s) => (
            <form key={s.estado} action={cambiarEstadoAction.bind(null, id, s.estado)}>
              <button
                type="submit"
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
              >
                {s.texto}
              </button>
            </form>
          ))}
          {cot.estado === "borrador" && (
            <form action={eliminarCotizacionYVolverAction.bind(null, id)}>
              <ConfirmSubmitButton
                className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
                confirmMessage={`¿Eliminar la cotización ${cot.numero}? Esta acción no se puede deshacer.`}
              >
                Eliminar
              </ConfirmSubmitButton>
            </form>
          )}
        </div>
      </div>

      <HistorialEtapas
        cotizacionId={id}
        estado={cot.estado}
        fechas={Object.fromEntries(
          Object.entries(fechasDe(cot)).map(([e, f]) => [e, f ? fechaEnChile(f) : null]),
        ) as Record<EtapaCotizacion, string | null>}
      />

      <PropuestasCowork propuestas={propuestasCowork.map((p) => ({ id: p.id, resumen: p.resumen }))} />

      <VersionesEnviadas cotizacionId={id} versiones={versiones} estado={cot.estado} />

      {sp.guardado === "1" && (
        <p className="mb-4 rounded-md bg-success-bg px-3 py-2 text-sm text-success">Guardado.</p>
      )}

      {/* key = version: tras guardar se vuelve a armar con los ids nuevos. */}
      <CotizacionForm
        key={version}
        volver={volverParam}
        cotizacionId={id}
        clientes={clientes.map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut, lugar: c.ciudad || c.comuna }))}
        proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))}
        cuentas={cuentasPago}
        tabInicial={tabInicial}
        extrasConIva={cot.extras.reduce((a, e) => a + Number(e.precioReal), 0)}
        paneles={{
          costeo: (
            <CostoReal
              cotizacionId={id}
              ivaPct={Number(cot.ivaPct)}
              proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))}
              cuentas={cuentasPago}
              notasObra={cot.notasObra ?? ""}
              extras={cot.extras.map((e) => ({
                id: e.id,
                descripcion: e.descripcion,
                precioConIva: Number(e.precioReal),
                esNeto: e.precioRealEsNeto,
                proveedorCompraId: e.proveedorCompraId,
                cuentaPagoId: e.cuentaPagoId,
                fechaCompra: e.fechaCompra,
                tipoPago: e.tipoPago,
                compraConFactura: e.compraConFactura,
                nota: e.nota,
              }))}
            />
          ),
          cotizacion: (
            <ImagenesDiseno cotizacionId={id} imagenes={imagenesDiseno.map((i) => ({ id: i.id, tipo: i.tipo as "vista" | "ambientacion", pie: i.pie }))} />
          ),
          cobros: (
            <div className="space-y-4">
              {sp.cobro === "1" && (
                <p className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">Cobro registrado.</p>
              )}
              <Cobros
                key={`${cobrosInfo.cobros.length}-${cobrosInfo.cobradoTotal}-${cot.estado}`}
                cotizacionId={id}
                estado={cot.estado}
                documento={cot.documento}
                total={resultado.total}
                anticipo={resultado.anticipo}
                cobros={cobrosInfo.cobros}
                cobradoTotal={cobrosInfo.cobradoTotal}
                categorias={categoriasCobro.map((c) => ({ id: c.id, nombre: c.nombre }))}
              />
            </div>
          ),
        }}
        initial={{
          numero: cot.numero,
          estado: cot.estado,
          version,
          fecha: cot.fecha,
          validezDias: cot.validezDias,
          clienteId: cot.clienteId,
          titulo: cot.titulo,
          descripcion: cot.descripcion,
          documento: cot.documento,
          margenPct: Number(cot.margenPct),
          manoDeObraPct: Number(cot.manoDeObraPct),
          manoDeObraManual: cot.manoDeObraManual === null ? null : Number(cot.manoDeObraManual),
          anticipoPct: Number(cot.anticipoPct),
          ivaPct: Number(cot.ivaPct),
          incluyeMateriales: cot.incluyeMateriales,
          incluyeManoDeObra: cot.incluyeManoDeObra,
          melamina: cot.melamina,
          espesorMelaminaMm: cot.espesorMelaminaMm,
          plazo: cot.plazo,
          items: cot.items.map((i) => ({
            id: i.id,
            mueble: i.mueble,
            material: i.material,
            detalle: i.detalle,
            proveedorId: i.proveedorId,
            unidad: i.unidad,
            cantidad: String(Number(i.cantidad)),
            valorUnitario: String(Number(i.valorUnitario)),
            esFlete: i.esFlete,
            esOtro: i.esOtro,
            comprado: i.comprado,
            fechaCompra: i.fechaCompra,
            tipoPago: i.tipoPago,
            precioReal: i.precioReal === null ? null : String(Number(i.precioReal)),
            precioRealEsNeto: i.precioRealEsNeto,
            proveedorCompraId: i.proveedorCompraId,
            cuentaPagoId: i.cuentaPagoId,
            compraConFactura: i.compraConFactura,
            nota: i.nota,
            materialReal: i.materialReal,
            cantidadReal: i.cantidadReal === null ? null : String(Number(i.cantidadReal)),
            notaReal: i.notaReal,
          })),
        }}
      />
    </div>
  );
}
