import type { GameState, Side } from "../types/game";

export type MoveGrade = "brilliant" | "best" | "good" | "inaccuracy" | "mistake" | "blunder";

export interface MoveAnnotation {
  ply: number;
  move: string;
  side: Side;
  evalBefore: number;
  evalAfter: number;
  delta: number;
  bestMove: string | null;
  grade: MoveGrade;
  symbol: string;
  label: string;
  color: string;
  bg: string;
}

const GRADE_META: Record<
  MoveGrade,
  { symbol: string; label: string; color: string; bg: string }
> = {
  brilliant: { symbol: "!!", label: "Brilliant", color: "#2dd4bf", bg: "rgba(45, 212, 191, 0.14)" },
  best: { symbol: "★", label: "Best", color: "#84cc16", bg: "rgba(132, 204, 22, 0.14)" },
  good: { symbol: "✓", label: "Good", color: "#d6d3d1", bg: "rgba(214, 211, 209, 0.10)" },
  inaccuracy: { symbol: "?!", label: "Inaccuracy", color: "#facc15", bg: "rgba(250, 204, 21, 0.14)" },
  mistake: { symbol: "?", label: "Mistake", color: "#fb923c", bg: "rgba(251, 146, 60, 0.16)" },
  blunder: { symbol: "??", label: "Blunder", color: "#f87171", bg: "rgba(248, 113, 113, 0.18)" },
};

function countSidePieces(board: string[][], side: Side): number {
  let count = 0;
  for (const row of board) {
    for (const cell of row) {
      if (side === "attackers" && cell === "X") count += 1;
      if (side === "defenders" && (cell === "O" || cell === "K")) count += 1;
    }
  }
  return count;
}

export function classifyMoves(positions: GameState[], moves: string[]): MoveAnnotation[] {
  const annotations: MoveAnnotation[] = [];

  for (let i = 0; i < moves.length; i += 1) {
    const before = positions[i];
    const after = positions[i + 1];
    if (!before || !after) continue;

    const played = moves[i];
    const mover: Side = before.sideToMove ?? (i % 2 === 0 ? "attackers" : "defenders");

    const evalBefore = before.evalScore ?? 0;
    const evalAfter = after.evalScore ?? 0;
    const moverBefore = mover === "defenders" ? evalBefore : -evalBefore;
    const moverAfter = mover === "defenders" ? evalAfter : -evalAfter;
    const delta = Math.round(moverAfter - moverBefore);

    const bestMove = before.bestMove ?? null;
    const isBest = Boolean(bestMove && played === bestMove);
    const isMateOrWin =
      (mover === "defenders" && after.result === "defenders_win") ||
      (mover === "attackers" && after.result === "attackers_win");

    const lostPieceNextTurn =
      i + 2 < positions.length &&
      countSidePieces(positions[i + 2].board, mover) < countSidePieces(before.board, mover);

    let grade: MoveGrade = "good";
    if (isMateOrWin || (isBest && delta >= 80 && !lostPieceNextTurn)) {
      grade = "brilliant";
    } else if (isBest || delta >= -15) {
      grade = "best";
    } else if (delta >= -45) {
      grade = "good";
    } else if (delta >= -110) {
      grade = "inaccuracy";
    } else if (delta >= -240) {
      grade = "mistake";
    } else {
      grade = "blunder";
    }

    if (grade === "best" && lostPieceNextTurn) {
      grade = "good";
    }

    const meta = GRADE_META[grade];
    annotations.push({
      ply: i + 1,
      move: played,
      side: mover,
      evalBefore,
      evalAfter,
      delta,
      bestMove,
      grade,
      symbol: meta.symbol,
      label: meta.label,
      color: meta.color,
      bg: meta.bg,
    });
  }

  return annotations;
}