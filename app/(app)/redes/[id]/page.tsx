import Link from "next/link";
import { notFound } from "next/navigation";
import { leerVolver, PARAM_VOLVER } from "@/lib/volver";
import { listarTrabajosParaPublicar, obtenerPublicacion } from "@/lib/services/redes";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PublicacionForm } from "../publicacion-form";
import { ImagenesPublicacion } from "../imagenes-publicacion";
import { cambiarEstadoPublicacionAction, eliminarPublicacionAction } from "../actions";

export default async function PublicacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const atras = leerVolver(sp[PARAM_VOLVER], { href: "/redes", texto: "Publicaciones" });
  const [p, trabajos] = await Promise.all([obtenerPublicacion(id), listarTrabajosParaPublicar()]);
  if (!p) notFound();

  return (
    <div className="space-y-4">
      <Link href={atras.href} className="text-sm text-muted hover:text-accent hover:underline">
        &larr; {atras.texto}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold text-foreground">{p.titulo}</h1>
        <div className="flex flex-wrap gap-2">
          {p.estado !== "publicada" && (
            <form action={cambiarEstadoPublicacionAction.bind(null, id, "publicada")}>
              <button
                type="submit"
                className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
              >
                Marcar como publicada
              </button>
            </form>
          )}
          <form action={eliminarPublicacionAction.bind(null, id)}>
            <ConfirmSubmitButton
              className="rounded-md border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger-bg"
              confirmMessage={`¿Eliminar la publicación "${p.titulo}" y sus imágenes? No se puede deshacer.`}
            >
              Eliminar
            </ConfirmSubmitButton>
          </form>
        </div>
      </div>

      <PublicacionForm
        publicacionId={id}
        trabajos={trabajos.map((t) => ({ id: t.id, numero: t.numero, cliente: t.cliente }))}
        initial={{
          titulo: p.titulo,
          texto: p.texto,
          hashtags: p.hashtags,
          redes: p.redes,
          estado: p.estado,
          fecha: p.fecha,
          hora: p.hora,
          cotizacionId: p.cotizacionId,
          urlPublicacion: p.urlPublicacion,
          alcance: p.alcance,
          interacciones: p.interacciones,
          notas: p.notas,
        }}
      />

      <ImagenesPublicacion
        publicacionId={id}
        imagenes={p.imagenes.map((ruta, i) => ({ ruta, url: p.imagenUrls[i] ?? "" }))}
      />
    </div>
  );
}
