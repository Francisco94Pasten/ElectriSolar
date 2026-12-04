import Link from "next/link";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { notFound } from "next/navigation";
import { obtenerCliente } from "@/lib/services/clientes";
import { ClienteForm } from "../cliente-form";
import { eliminarClienteYVolverAction } from "../actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

export default async function EditarClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // De donde se llego, para que la flecha de vuelta no pierda la lista ni
  // sus filtros (la aplicacion de escritorio no tiene boton atras).
  const atras = leerVolver(sp[PARAM_VOLVER], {
    href: "/clientes",
    texto: "Clientes",
  });
  const cliente = await obtenerCliente(id);
  if (!cliente) notFound();

  return (
    <div>
      <Link
        href={atras.href}
        className="text-sm text-muted hover:text-accent hover:underline"
      >
        &larr; {atras.texto}
      </Link>
      <div className="mt-1 mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">{cliente.nombre}</h1>
        <form action={eliminarClienteYVolverAction.bind(null, id)}>
          <ConfirmSubmitButton
            className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
            confirmMessage={`¿Eliminar al cliente "${cliente.nombre}"? Esta accion no se puede deshacer.`}
          >
            Eliminar
          </ConfirmSubmitButton>
        </form>
      </div>
      <ClienteForm clienteId={id} initial={cliente} />
    </div>
  );
}
