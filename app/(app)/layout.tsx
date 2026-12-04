import { verifySession } from "@/lib/auth/dal";
import { listarMisNotificaciones } from "@/lib/services/notificaciones";
import { AppShell } from "@/components/app-shell";
import { LogoutButton } from "@/components/logout-button";
import { NotificacionesCampana } from "@/components/notificaciones-campana";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await verifySession();
  // La campanita se alimenta aca (server) en vez de consultar sola desde
  // el navegador: se refresca en cada navegacion y al marcar leidas, sin
  // agregar polling.
  const avisos = await listarMisNotificaciones();

  return (
    <AppShell
      rol={session.rol}
      nombre={session.nombre}
      logoutSlot={<LogoutButton />}
      notificacionesSlot={
        <NotificacionesCampana
          notificaciones={avisos.notificaciones}
          noLeidas={avisos.noLeidas}
        />
      }
    >
      {children}
    </AppShell>
  );
}
