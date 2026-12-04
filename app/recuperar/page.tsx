import { MARCA } from "@/lib/marca";
import Image from "next/image";
import { Suspense } from "react";
import { RecuperarForm } from "./recuperar-form";

export default function RecuperarPage() {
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
          <p className="mt-2 text-sm text-muted">Recuperar contrasena</p>
        </div>

        <Suspense fallback={null}>
          <RecuperarForm />
        </Suspense>
      </div>
    </div>
  );
}
