import { verifySession } from "@/lib/auth/dal";
import { CambiarPasswordForm } from "./cambiar-password-form";

const LABEL_ROL: Record<string, string> = {
  administrador: "Administrador",
  oficina: "Oficina",
  taller: "Taller",
};

export default async function MiCuentaPage() {
  const session = await verifySession();

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Mi cuenta</h1>
        <p className="mt-1 text-sm text-muted">
          {session.nombre} · {session.email} · {LABEL_ROL[session.rol] ?? session.rol}
        </p>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold text-foreground">
          Cambiar contrasena
        </h2>
        <CambiarPasswordForm />
      </div>
    </div>
  );
}
