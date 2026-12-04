import Link from "next/link";
import { listarTrabajosParaPublicar } from "@/lib/services/redes";
import { PublicacionForm } from "../publicacion-form";

export default async function NuevaPublicacionPage({
  searchParams,
}: {
  searchParams: Promise<{ cotizacion?: string }>;
}) {
  const { cotizacion } = await searchParams;
  const trabajos = await listarTrabajosParaPublicar();
  // Si se llega desde una cotizacion, se parte con su descripcion como borrador.
  const origen = trabajos.find((t) => t.id === cotizacion);

  return (
    <div>
      <Link href="/redes" className="text-sm text-muted hover:text-accent hover:underline">
        &larr; Publicaciones
      </Link>
      <h1 className="mt-1 mb-4 text-lg font-semibold text-foreground">Nueva publicación</h1>
      <PublicacionForm
        trabajos={trabajos.map((t) => ({ id: t.id, numero: t.numero, cliente: t.cliente }))}
        initial={{
          titulo: origen ? `Trabajo ${origen.numero}` : "",
          texto: origen ? origen.descripcion : "",
          hashtags: null,
          redes: ["Instagram"],
          estado: "borrador",
          fecha: null,
          hora: null,
          cotizacionId: origen?.id ?? null,
          urlPublicacion: null,
          alcance: null,
          interacciones: null,
          notas: null,
        }}
      />
    </div>
  );
}
