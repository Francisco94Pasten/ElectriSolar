type Fila = { categoria: string; total: number };

export function BarrasCategoria({
  filas,
  color,
}: {
  filas: Fila[];
  color: "ingresos" | "egresos";
}) {
  const max = Math.max(1, ...filas.map((f) => f.total));
  const fill = `var(--chart-${color})`;

  if (filas.length === 0) {
    return <p className="text-sm text-muted">Sin movimientos en el rango.</p>;
  }

  return (
    <div className="space-y-2">
      {filas.map((f) => (
        <div key={f.categoria}>
          <div className="mb-0.5 flex items-baseline justify-between text-xs">
            <span className="text-foreground">{f.categoria}</span>
            <span className="text-muted">${f.total.toLocaleString("es-CL")}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-background">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(2, (f.total / max) * 100)}%`,
                background: fill,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
