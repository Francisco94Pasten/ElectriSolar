import { listarUsuarios } from "@/lib/services/usuarios";
import { CrearUsuarioForm } from "./crear-usuario-form";
import { toggleUsuarioAction, eliminarUsuarioAction } from "./actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

export default async function UsuariosPage() {
  const usuarios = await listarUsuarios();

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-foreground">
          Usuarios y permisos
        </h1>
        <p className="mt-1 text-sm text-muted">
          Solo el administrador puede crear cuentas. No existe auto-registro.
        </p>
      </div>

      <CrearUsuarioForm />

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2">Nombre</th>
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2">Rol</th>
              <th className="px-4 py-2">Estado</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id} className="border-b border-border last:border-0">
                <td className="px-4 py-2 text-foreground">{u.nombre}</td>
                <td className="px-4 py-2 text-muted">{u.email}</td>
                <td className="px-4 py-2 text-foreground capitalize">
                  {u.rol}
                </td>
                <td className="px-4 py-2">
                  <span
                    className={
                      u.activo ? "text-success" : "text-danger"
                    }
                  >
                    {u.activo ? "Activo" : "Inactivo"}
                  </span>
                </td>
                <td className="px-4 py-2 text-right">
                  <div className="flex justify-end gap-3">
                    <form
                      action={toggleUsuarioAction.bind(
                        null,
                        u.id,
                        !u.activo,
                      )}
                    >
                      <button
                        type="submit"
                        className="text-xs text-accent hover:underline"
                      >
                        {u.activo ? "Desactivar" : "Activar"}
                      </button>
                    </form>
                    {u.rol !== "administrador" && (
                      <form action={eliminarUsuarioAction.bind(null, u.id)}>
                        <ConfirmSubmitButton
                          className="text-xs text-danger hover:underline"
                          confirmMessage={`¿Eliminar al usuario "${u.nombre}" (${u.email})? Esta accion no se puede deshacer y perdera acceso al sistema.`}
                        >
                          Eliminar
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {usuarios.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-6 text-center text-sm text-muted"
                >
                  Todavia no hay usuarios.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
