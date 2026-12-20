import { useEffect, useState } from "react";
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
  squareBadge?: {
    square: string;
    symbol: string;
    label: string;
    color: string;
    bg: string;
  } | null;
  onSquareClick: (sq: string) => void;
  onSquareMouseDown: (sq: string, button: number) => void;
  onSquareMouseUp: (sq: string, button: number) => void;
}

function sqToRC(sq: string, size: number): [number, number] {
  const c = FILES.indexOf(sq[0]);
  const r = size - parseInt(sq.slice(1), 10);
  return [r, c];
}

export function Board({
  state,
  lastMove,
  selectedSquare,
  premove,
  reviewBestMove,
  userArrows,
  isReviewMode,
  squareBadge = null,
  onSquareClick,
  onSquareMouseDown,
  onSquareMouseUp
}: Props) {
  const size = state.board.length || 11;
  const lastIdx = size - 1;
  const midIdx = Math.floor(size / 2);

  const [anim, setAnim] = useState<{
    from: string;
    to: string;
    piece: string;
    dx: number;
    dy: number;
    started: boolean;
  } | null>(null);

  useEffect(() => {
    if (!lastMove || isReviewMode) return;
    const [from, to] = lastMove.split("-");
    if (!from || !to) return;
    const [r1, c1] = sqToRC(from, size);
    const [r2, c2] = sqToRC(to, size);
    const piece = state.board[r2]?.[c2];
    if (piece !== "X" && piece !== "O" && piece !== "K") return;

    const dx = (c2 - c1) * 100;
    const dy = (r2 - r1) * 100;
    setAnim({ from, to, piece, dx, dy, started: false });

    const raf = requestAnimationFrame(() => {
      setAnim((prev) => (prev && prev.to === to ? { ...prev, started: true } : prev));
    });
    const timer = setTimeout(() => setAnim(null), 220);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [lastMove, isReviewMode, size, state.board]);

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
          gridTemplateRows: `repeat(${size}, 1fr)`,
          position: "relative"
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

            const isPiece = cell === "X" || cell === "O" || cell === "K";
            const hideForAnim = anim?.to === sq;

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
                {isPiece && !hideForAnim && (
                  <div
                    className={`piece ${
                      cell === "X" ? "attacker" : cell === "O" ? "defender" : "king"
                    }`}
                  >
                    {cell === "K" ? "♔" : ""}
                  </div>
                )}
                {squareBadge && squareBadge.square === sq && (
                  <span
                    title={squareBadge.label}
                    style={{
                      position: "absolute",
                      top: -5,
                      right: -5,
                      minWidth: 18,
                      height: 18,
                      padding: "0 4px",
                      borderRadius: 999,
                      background: squareBadge.color,
                      color: "#141312",
                      fontSize: 10,
                      fontWeight: 800,
                      lineHeight: 1,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 2px 6px rgba(0, 0, 0, 0.55)",
                      border: "1.5px solid #191715",
                      pointerEvents: "none",
                      zIndex: 15,
                    }}
                  >
                    {squareBadge.symbol}
                  </span>
                )}
              </div>
            );
          })
        )}

        {anim && (() => {
          const [r1, c1] = sqToRC(anim.from, size);
          const pct = 100 / size;
          return (
            <div
              style={{
                position: "absolute",
                top: `${r1 * pct}%`,
                left: `${c1 * pct}%`,
                width: `${pct}%`,
                height: `${pct}%`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                zIndex: 10,
                transform: anim.started ? `translate(${anim.dx}%, ${anim.dy}%)` : "translate(0%, 0%)",
                transition: "transform 180ms ease-out"
              }}
            >
              <div
                className={`piece ${
                  anim.piece === "X" ? "attacker" : anim.piece === "O" ? "defender" : "king"
                }`}
              >
                {anim.piece === "K" ? "♔" : ""}
              </div>
            </div>
          );
        })()}
      </div>
      <ArrowOverlay
        boardSize={size}
        bestMove={isReviewMode ? reviewBestMove : null}
        userArrows={userArrows}
      />
    </div>
  );
}
