import { MARCA } from "@/lib/marca";
import Image from "next/image";
import { RestablecerForm } from "./restablecer-form";

export default function RestablecerPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/logo-blanco.png"
            alt={MARCA.negocio}
            width={220}
            height={123}
            className="h-24 w-auto"
            priority
          />
          <p className="mt-2 text-sm text-muted">Definir nueva contrasena</p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-6 shadow-sm">
          <RestablecerForm />
        </div>
      </div>
    </div>
  );
}
