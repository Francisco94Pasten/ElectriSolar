const MESES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

type Fila = { mes: number; ingresos: number; egresos: number };

export function FlujoMensualChart({ datos }: { datos: Fila[] }) {
  const width = 760;
  const height = 240;
  const padLeft = 56;
  const padBottom = 28;
  const padTop = 12;
  const innerW = width - padLeft - 12;
  const innerH = height - padTop - padBottom;

  const max = Math.max(1, ...datos.flatMap((d) => [d.ingresos, d.egresos]));
  const niceMax = Math.ceil(max / 4) * 4 || 4;
  const y = (v: number) => padTop + innerH - (v / niceMax) * innerH;

  const groupW = innerW / 12;
  const barW = Math.min(16, groupW * 0.32);
  const gap = 3;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

  const fmt = (n: number) =>
    n >= 1000000
      ? `${(n / 1000000).toFixed(1)}M`
      : n >= 1000
        ? `${Math.round(n / 1000)}k`
        : String(n);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      role="img"
      aria-label="Flujo de ingresos y egresos mes a mes"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={padLeft}
            x2={width - 12}
            y1={y(t)}
            y2={y(t)}
            stroke="var(--chart-grid)"
            strokeWidth={1}
          />
          <text
            x={padLeft - 8}
            y={y(t)}
            textAnchor="end"
            dominantBaseline="middle"
            fontSize={10}
            fill="var(--muted)"
          >
            {fmt(t)}
          </text>
        </g>
      ))}

      {datos.map((d, i) => {
        const gx = padLeft + i * groupW + groupW / 2;
        const xIngresos = gx - gap / 2 - barW;
        const xEgresos = gx + gap / 2;
        return (
          <g key={d.mes}>
            <rect
              x={xIngresos}
              y={y(d.ingresos)}
              width={barW}
              height={Math.max(0, padTop + innerH - y(d.ingresos))}
              rx={3}
              fill="var(--chart-ingresos)"
            >
              <title>{`${MESES[i]}: Ingresos $${d.ingresos.toLocaleString("es-CL")}`}</title>
            </rect>
            <rect
              x={xEgresos}
              y={y(d.egresos)}
              width={barW}
              height={Math.max(0, padTop + innerH - y(d.egresos))}
              rx={3}
              fill="var(--chart-egresos)"
            >
              <title>{`${MESES[i]}: Egresos $${d.egresos.toLocaleString("es-CL")}`}</title>
            </rect>
            <text
              x={gx}
              y={height - padBottom + 16}
              textAnchor="middle"
              fontSize={10}
              fill="var(--muted)"
            >
              {MESES[i]}
            </text>
          </g>
        );
      })}

      <line
        x1={padLeft}
        x2={width - 12}
        y1={padTop + innerH}
        y2={padTop + innerH}
        stroke="var(--border)"
        strokeWidth={1}
      />
    </svg>
  );
}
