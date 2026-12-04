import Link from "next/link";
import { ClienteForm } from "../cliente-form";

export default function NuevoClientePage() {
  return (
    <div>
      <Link
        href="/clientes"
        className="text-sm text-muted hover:text-accent hover:underline"
      >
        &larr; Clientes
      </Link>
      <h1 className="mt-1 mb-4 text-lg font-semibold text-foreground">
        Nuevo cliente
      </h1>
      <ClienteForm />
    </div>
  );
}
