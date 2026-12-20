import { Fragment } from "react";

interface Props {
  moves: string[];
  activePly: number;
  isReviewMode: boolean;
  onSelectPly: (ply: number) => void;
}

export function MovesList({ moves, activePly, isReviewMode, onSelectPly }: Props) {
  const pairs: Array<[number, string, string | undefined]> = [];
  for (let i = 0; i < moves.length; i += 2) {
    pairs.push([i / 2 + 1, moves[i], moves[i + 1]]);
  }

  return (
    <div className="moves-panel">
      <div className="moves-title">Moves</div>
      <div className="moves-list">
        {pairs.map(([num, m1, m2]) => {
          const p1 = (num - 1) * 2 + 1;
          const p2 = p1 + 1;
          return (
            <Fragment key={num}>
              <span className="move-num">{num}.</span>
              <span
                className={`move-item ${activePly === p1 ? "active" : ""}`}
                onClick={() => isReviewMode && onSelectPly(p1)}
              >
                {m1}
              </span>
              <span
                className={`move-item ${m2 && activePly === p2 ? "active" : ""}`}
                onClick={() => isReviewMode && m2 && onSelectPly(p2)}
              >
                {m2 ?? ""}
              </span>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
