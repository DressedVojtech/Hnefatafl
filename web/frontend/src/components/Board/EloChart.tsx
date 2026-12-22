import type { EloHistoryPoint } from "../../api/authApi";

export interface EloChartProps {
  points: EloHistoryPoint[];
  currentElo?: number;
  gamesPlayed?: number;
  provisionalLimit?: number;
}

function fmtDate(raw?: string): string {
  if (!raw) return "";
  const d = new Date(raw.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString();
}

export function EloChart({
  points,
  currentElo = 1200,
  gamesPlayed = 0,
  provisionalLimit = 10,
}: EloChartProps) {
  const w = 680;
  const h = 258;
  const padL = 50;
  const padR = 28;
  const padT = 34;
  const padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const isSingle = points.length <= 1;
  const data: EloHistoryPoint[] = isSingle
    ? [{ elo: points[0]?.elo ?? currentElo, createdAt: points[0]?.createdAt ?? "" }]
    : points;

  const elos = data.map((d) => d.elo);
  const rawMin = Math.min(...elos);
  const rawMax = Math.max(...elos);
  const rawSpan = Math.max(50, rawMax - rawMin + 30);
  const yStep = rawSpan <= 120 ? 25 : rawSpan <= 250 ? 50 : rawSpan <= 600 ? 100 : 200;
  const minE = Math.floor((rawMin - 15) / yStep) * yStep;
  const maxE = Math.ceil((rawMax + 15) / yStep) * yStep;
  const span = Math.max(yStep, maxE - minE);

  const yTicks: number[] = [];
  for (let v = minE; v <= maxE; v += yStep) yTicks.push(v);

  const yOf = (elo: number) => padT + plotH - ((elo - minE) / span) * plotH;
  const endGame = Math.max(gamesPlayed, data.length - 1);
  const gameNum = (i: number) => endGame - (data.length - 1 - i);
  const xOf = (i: number) =>
    data.length <= 1 ? padL + plotW : padL + (i / (data.length - 1)) * plotW;
  const xTicks: { x: number; label: string }[] = [];
  if (isSingle) {
    for (let k = 0; k <= 4; k++) {
      const x = padL + (k / 4) * plotW;
      xTicks.push({ x, label: k === 0 ? "Start" : k === 4 ? "Now" : "" });
    }
  } else {
    const count = Math.min(data.length, 7);
    const idxs = new Set<number>();
    for (let k = 0; k < count; k++) {
      idxs.add(Math.round((k / (count - 1)) * (data.length - 1)));
    }
    for (const i of Array.from(idxs).sort((a, b) => a - b)) {
      const g = gameNum(i);
      xTicks.push({ x: xOf(i), label: g === 0 ? "Start" : `#${g}` });
    }
  }

  const showDivider =
    !isSingle && gameNum(0) < provisionalLimit && endGame >= provisionalLimit;
  const divX = showDivider
    ? padL + ((provisionalLimit - gameNum(0)) / (data.length - 1)) * plotW
    : 0;
  const isProvNow = gamesPlayed < provisionalLimit;
  const lastIdx = data.length - 1;
  const lastY = yOf(data[lastIdx].elo);
  const lastLabelY = lastY - 12 > padT ? lastY - 10 : lastY + 18;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{
        width: "100%",
        height: 260,
        background: "#191715",
        borderRadius: 8,
        border: "1px solid #3c3934",
        display: "block",
      }}
    >
      {yTicks.map((v) => {
        const y = yOf(v);
        return (
          <g key={`y-${v}`}>
            <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#2f2c27" strokeWidth={1} />
            <text x={padL - 8} y={y + 4} textAnchor="end" fill="#a8a29e" fontSize={11}>
              {v}
            </text>
          </g>
        );
      })}
      {xTicks.map((t, idx) => (
        <g key={`x-${idx}`}>
          <line x1={t.x} y1={padT} x2={t.x} y2={padT + plotH} stroke="#2f2c27" strokeWidth={1} />
          {t.label && (
            <text x={t.x} y={padT + plotH + 17} textAnchor="middle" fill="#a8a29e" fontSize={11}>
              {t.label}
            </text>
          )}
        </g>
      ))}
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#4b4741" strokeWidth={1} />
      <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#4b4741" strokeWidth={1} />
      <text x={padL + plotW / 2} y={h - 9} textAnchor="middle" fill="#a8a29e" fontSize={11.5}>
        Games played
      </text>
      <g fontSize={10.5} fill="#a8a29e">
        <line x1={w - 224} y1={11} x2={w - 200} y2={11} stroke="#a3e635" strokeWidth={2} strokeDasharray="5 4" />
        <text x={w - 195} y={14.5}>Provisional (?)</text>
        <line x1={w - 110} y1={11} x2={w - 86} y2={11} stroke="#a3e635" strokeWidth={2} />
        <text x={w - 81} y={14.5}>Established</text>
      </g>
      {showDivider && (
        <g>
          <line x1={divX} y1={padT} x2={divX} y2={padT + plotH} stroke="#78716c" strokeWidth={1} strokeDasharray="3 3" />
          <text
            x={divX}
            y={padT - 5}
            textAnchor={divX > padL + plotW - 36 ? "end" : divX < padL + 36 ? "start" : "middle"}
            fill="#a8a29e"
            fontSize={10}
          >
            {provisionalLimit} games
          </text>
        </g>
      )}
      {isSingle ? (
        <g>
          <line
            x1={padL}
            y1={lastY}
            x2={padL + plotW}
            y2={lastY}
            stroke="#a3e635"
            strokeWidth={2.5}
            strokeDasharray={isProvNow ? "6 5" : undefined}
          />
          <circle
            cx={padL + plotW}
            cy={lastY}
            r={4}
            fill={isProvNow ? "#191715" : "#a3e635"}
            stroke="#a3e635"
            strokeWidth={2}
          >
            <title>{`Now: ${data[0].elo}${isProvNow ? "?" : ""}`}</title>
          </circle>
          <text x={padL + plotW - 6} y={lastLabelY} textAnchor="end" fill="#a3e635" fontSize={11} fontWeight={600}>
            {`${data[0].elo}${isProvNow ? "?" : ""}`}
          </text>
        </g>
      ) : (
        <g>
          {data.slice(0, -1).map((d, i) => (
            <line
              key={`s-${i}`}
              x1={xOf(i)}
              y1={yOf(d.elo)}
              x2={xOf(i + 1)}
              y2={yOf(data[i + 1].elo)}
              stroke="#a3e635"
              strokeWidth={2.5}
              strokeDasharray={gameNum(i) < provisionalLimit ? "6 5" : undefined}
              strokeLinecap="round"
            />
          ))}
          {data.map((d, i) => {
            const g = gameNum(i);
            const prov = g < provisionalLimit;
            const dateStr = fmtDate(d.createdAt);
            const title = `${g === 0 ? "Start" : `Game #${g}`}: ${d.elo}${prov ? "?" : ""}${dateStr ? ` (${dateStr})` : ""}`;
            return (
              <circle
                key={`c-${i}`}
                cx={xOf(i)}
                cy={yOf(d.elo)}
                r={i === lastIdx ? 4 : 3.2}
                fill={prov ? "#191715" : "#a3e635"}
                stroke="#a3e635"
                strokeWidth={2}
              >
                <title>{title}</title>
              </circle>
            );
          })}
          <text x={xOf(lastIdx) - 4} y={lastLabelY} textAnchor="end" fill="#a3e635" fontSize={11} fontWeight={600}>
            {`${data[lastIdx].elo}${isProvNow ? "?" : ""}`}
          </text>
        </g>
      )}
    </svg>
  );
}
