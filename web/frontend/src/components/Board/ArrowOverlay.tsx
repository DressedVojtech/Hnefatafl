const FILES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];

interface Props {
  boardSize: number;
  bestMove: string | null;
  userArrows: string[];
}

function nameToCoord(name: string, boardSize: number): [number, number] {
  const c = FILES.indexOf(name[0]);
  const r = boardSize - parseInt(name.slice(1), 10);
  return [r, c];
}

export function ArrowOverlay({ boardSize, bestMove, userArrows }: Props) {
  const drawArrow = (
    moveStr: string,
    color: string,
    markerId: string,
    opacity: number,
    width: number,
    key: string
  ) => {
    const [fromName, toName] = moveStr.split("-");
    const [r1, c1] = nameToCoord(fromName, boardSize);
    const [r2, c2] = nameToCoord(toName, boardSize);
    if (r1 === r2 && c1 === c2) return null;

    const cell = 100;
    const x1 = c1 * cell + cell / 2;
    const y1 = r1 * cell + cell / 2;
    const x2 = c2 * cell + cell / 2;
    const y2 = r2 * cell + cell / 2;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 18;

    return (
      <line
        key={key}
        x1={x1}
        y1={y1}
        x2={x2 - headLen * 0.7 * Math.cos(angle)}
        y2={y2 - headLen * 0.7 * Math.sin(angle)}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeOpacity={opacity}
        markerEnd={`url(#${markerId})`}
      />
    );
  };

  return (
    <svg className="arrow-overlay" viewBox={`0 0 ${boardSize * 100} ${boardSize * 100}`}>
      <defs>
        <marker id="arrow-orange" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto">
          <polygon points="0 0, 4 2, 0 4" fill="#f59e0b" />
        </marker>
        <marker id="arrow-blue" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto">
          <polygon points="0 0, 4 2, 0 4" fill="#38bdf8" />
        </marker>
      </defs>
      {bestMove && drawArrow(bestMove, "#f59e0b", "arrow-orange", 0.9, 12, `best-${bestMove}`)}
      {userArrows.map((a) => drawArrow(a, "#38bdf8", "arrow-blue", 0.8, 11, `u-${a}`))}
    </svg>
  );
}
