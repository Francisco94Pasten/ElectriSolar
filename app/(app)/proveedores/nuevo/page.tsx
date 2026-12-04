import Link from "next/link";
import { ProveedorForm } from "../proveedor-form";

export default function NuevoProveedorPage() {
  return (
    <div>
      <Link href="/proveedores" className="text-sm text-muted hover:text-accent hover:underline">
        &larr; Proveedores
      </Link>
      <h1 className="mt-1 mb-4 text-lg font-semibold text-foreground">Nuevo proveedor</h1>
      <ProveedorForm />
    </div>
  );
}
