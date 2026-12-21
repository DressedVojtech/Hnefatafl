import type { EloHistoryPoint } from "../../api/authApi";

interface EloChartProps {
  points: EloHistoryPoint[];
}

export function EloChart({ points }: EloChartProps) {
  if (!points.length) {
    return <div style={{ color: "var(--muted)", fontSize: 13 }}>No ELO history points yet.</div>;
  }

  const width = 560;
  const height = 180;
  const pad = 24;
  const values = points.map((p) => p.elo);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((p.elo - minVal) / span) * (height - pad * 2);
    return { x, y, elo: p.elo, label: p.created_at ?? `#${idx + 1}` };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: "100%", height: "auto", display: "block", background: "#191715", borderRadius: 8 }}
    >
      <polyline
        fill="none"
        stroke="#84cc16"
        strokeWidth="2.5"
        points={polyline}
      />
      {coords.map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r="3" fill="#a3e635">
          <title>{`${c.label}: ${c.elo}`}</title>
        </circle>
      ))}
    </svg>
  );
}
