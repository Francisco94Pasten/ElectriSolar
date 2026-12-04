export function LogoutButton() {
  return (
    <form action="/api/logout" method="post">
      <button
        type="submit"
        className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-surface-hover"
      >
        Cerrar sesion
      </button>
    </form>
  );
}
