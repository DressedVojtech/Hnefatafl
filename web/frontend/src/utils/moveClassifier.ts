import type { GameState, Side } from "../types/game";

export type MoveGrade =
  | "brilliant"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder"
  | "forced";

export interface MoveAnnotation {
  grade: MoveGrade;
  symbol: string;
  label: string;
  color: string;
  bg: string;
  delta: number;
  loss: number;
  mover: Side;
  bestMove: string | null;
}

const META: Record<MoveGrade, { symbol: string; label: string; color: string; bg: string }> = {
  brilliant: { symbol: "!!", label: "Brilliant", color: "#22d3ee", bg: "rgba(34, 211, 238, 0.16)" },
  best: { symbol: "★", label: "Best", color: "#a3e635", bg: "rgba(163, 230, 53, 0.16)" },
  excellent: { symbol: "!", label: "Excellent", color: "#86efac", bg: "rgba(134, 239, 172, 0.14)" },
  good: { symbol: "✓", label: "Good", color: "#bef264", bg: "rgba(190, 242, 100, 0.12)" },
  inaccuracy: { symbol: "?!", label: "Inaccuracy", color: "#facc15", bg: "rgba(250, 204, 21, 0.16)" },
  mistake: { symbol: "?", label: "Mistake", color: "#fb923c", bg: "rgba(251, 146, 60, 0.18)" },
  miss: { symbol: "×", label: "Miss", color: "#f87171", bg: "rgba(248, 113, 113, 0.18)" },
  blunder: { symbol: "??", label: "Blunder", color: "#ef4444", bg: "rgba(239, 68, 68, 0.22)" },
  forced: { symbol: "□", label: "Forced", color: "#a8a29e", bg: "rgba(168, 162, 158, 0.14)" },
};

function countSidePieces(board: string[][] | undefined, side: Side): number {
  if (!board) return 0;
  let total = 0;
  for (const row of board) {
    for (const cell of row) {
      if (side === "attackers" && cell === "X") total += 1;
      else if (side === "defenders" && (cell === "O" || cell === "K")) total += 1;
    }
  }
  return total;
}

export function classifyMoves(positions: GameState[], moves: string[], analyzedMask?: boolean[]): (MoveAnnotation | null)[] {
  const out: (MoveAnnotation | null)[] = [];
  const totalMoves = Math.min(moves.length, Math.max(0, positions.length - 1));

  for (let i = 0; i < totalMoves; i++) {
    if (analyzedMask && (!analyzedMask[i] || !analyzedMask[i + 1])) {
      out.push(null);
      continue;
    }
    const before = positions[i];
    const after = positions[i + 1];
    const played = moves[i];
    const mover: Side = before.sideToMove ?? (i % 2 === 0 ? "attackers" : "defenders");

    const moverBefore = mover === "defenders" ? before.evalScore : -before.evalScore;
    const moverAfter = mover === "defenders" ? after.evalScore : -after.evalScore;
    const delta = moverAfter - moverBefore;
    const loss = Math.max(0, -delta);
    const isBest = Boolean(before.bestMove && played === before.bestMove);
    const wonImmediately =
      (mover === "defenders" && after.result === "defenders_win") ||
      (mover === "attackers" && after.result === "attackers_win");

    let grade: MoveGrade;
    if (wonImmediately) {
      grade = "best";
    } else if (before.legalMoves && before.legalMoves.length === 1) {
      grade = "forced";
    } else if (moverBefore <= -12000 && moverAfter <= -12000) {
      grade = isBest ? "best" : "good";
    } else if (
      (isBest || loss <= 25) &&
      moverBefore < 10000 &&
      moverAfter >= 150 &&
      i + 2 < positions.length &&
      countSidePieces(positions[i + 2].board, mover) < countSidePieces(before.board, mover)
    ) {
      grade = "brilliant";
    } else if (isBest || loss <= 10) {
      grade = "best";
    } else if (moverBefore >= 10000 && moverAfter < 3000) {
      grade = "miss";
    } else if (loss > 550 || (moverBefore > -2000 && moverAfter <= -2500)) {
      grade = "blunder";
    } else if (loss > 240) {
      grade = "mistake";
    } else if (loss > 110) {
      grade = "inaccuracy";
    } else if (loss > 45) {
      grade = "good";
    } else {
      grade = "excellent";
    }

    const meta = META[grade];
    out.push({
      grade,
      symbol: meta.symbol,
      label: meta.label,
      color: meta.color,
      bg: meta.bg,
      delta,
      loss,
      mover,
      bestMove: before.bestMove,
    });
  }

  return out;
}
