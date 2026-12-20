import type { GameState } from "../../types/game";
import { ArrowOverlay } from "./ArrowOverlay";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];

interface Props {
  state: GameState;
  lastMove: string | null;
  selectedSquare: string | null;
  premove: string | null;
  reviewBestMove: string | null;
  userArrows: string[];
  isReviewMode: boolean;
  onSquareClick: (sq: string) => void;
  onSquareMouseDown: (sq: string, button: number) => void;
  onSquareMouseUp: (sq: string, button: number) => void;
}

export function Board({
  state,
  lastMove,
  selectedSquare,
  premove,
  reviewBestMove,
  userArrows,
  isReviewMode,
  onSquareClick,
  onSquareMouseDown,
  onSquareMouseUp
}: Props) {
  const size = state.board.length || 11;
  const lastIdx = size - 1;
  const midIdx = Math.floor(size / 2);

  const [lastFrom, lastTo] = lastMove ? lastMove.split("-") : [null, null];
  const [preFrom, preTo] = premove ? premove.split("-") : [null, null];

  const targets = new Set<string>();
  if (!isReviewMode && selectedSquare) {
    for (const m of state.legalMoves) {
      const [from, to] = m.split("-");
      if (from === selectedSquare) targets.add(to);
    }
  }

  return (
    <div className="board-container" onContextMenu={(e) => e.preventDefault()}>
      <div
        className="board"
        style={{
          gridTemplateColumns: `repeat(${size}, 1fr)`,
          gridTemplateRows: `repeat(${size}, 1fr)`
        }}
      >
        {state.board.map((row, r) =>
          row.map((cell, c) => {
            const sq = `${FILES[c]}${size - r}`;
            const isCorner = (r === 0 || r === lastIdx) && (c === 0 || c === lastIdx);
            const isThrone = r === midIdx && c === midIdx;
            const isSelected = !isReviewMode && sq === selectedSquare;
            const isLast = sq === lastFrom || sq === lastTo;
            const isTarget = targets.has(sq);
            const isPremove = !isReviewMode && (sq === preFrom || sq === preTo);

            const cls = [
              "square",
              (r + c) % 2 === 0 ? "light" : "dark",
              isCorner ? "corner" : "",
              isThrone ? "throne" : "",
              isSelected ? "selected" : "",
              isLast ? "last-move" : "",
              isTarget ? "legal-target" : ""
            ]
              .filter(Boolean)
              .join(" ");

            // Pouze X, O a K jsou figurky (vyřeší žluté žetony v rozích!)
            const isPiece = cell === "X" || cell === "O" || cell === "K";

            return (
              <div
                key={sq}
                className={cls}
                style={
                  isPremove
                    ? { boxShadow: "inset 0 0 0 999px rgba(202, 52, 49, 0.38)" }
                    : undefined
                }
                onClick={() => onSquareClick(sq)}
                onMouseDown={(e) => onSquareMouseDown(sq, e.button)}
                onMouseUp={(e) => onSquareMouseUp(sq, e.button)}
              >
                {c === 0 && <span className="coord-rank">{size - r}</span>}
                {r === lastIdx && <span className="coord-file">{FILES[c]}</span>}
                {isTarget && <div className="move-dot" />}
                {isPiece && (
                  <div
                    className={`piece ${
                      cell === "X" ? "attacker" : cell === "O" ? "defender" : "king"
                    }`}
                  >
                    {cell === "K" ? "♔" : ""}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      <ArrowOverlay
        boardSize={size}
        bestMove={isReviewMode ? reviewBestMove : null}
        userArrows={userArrows}
      />
    </div>
  );
}
