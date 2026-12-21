import type { GameState, Side } from "../types/game";

export interface MoveAnnotation {
  ply: number;
  move: string;
  side: Side;
  evalBefore: number;
  evalAfter: number;
  bestMove: string | null;
  classification: "best" | "good" | "inaccuracy" | "mistake" | "blunder";
}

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

export function classifyMoves(moves: string[], positions: GameState[]): MoveAnnotation[] {
  const annotations: MoveAnnotation[] = [];

  for (let i = 0; i < moves.length; i += 1) {
    const before = positions[i];
    const after = positions[i + 1];
    if (!before || !after) continue;

    const played = moves[i];
    const mover: Side = before.sideToMove ?? (i % 2 === 0 ? "attackers" : "defenders");

    const moverBefore = mover === "defenders" ? before.evalScore : -before.evalScore;
    const moverAfter = mover === "defenders" ? after.evalScore : -after.evalScore;
    const delta = moverAfter - moverBefore;

    const isBest = Boolean(before.bestMove && played === before.bestMove);
    const isMateOrWin =
      (mover === "defenders" && after.result === "defenders_win") ||
      (mover === "attackers" && after.result === "attackers_win");

    let classification: MoveAnnotation["classification"] = "good";
    if (isBest || isMateOrWin || delta >= -15) {
      classification = "best";
    } else if (delta >= -45) {
      classification = "good";
    } else if (delta >= -110) {
      classification = "inaccuracy";
    } else if (delta >= -240) {
      classification = "mistake";
    } else {
      classification = "blunder";
    }

    const lostPieceNextTurn =
      i + 2 < positions.length &&
      countSidePieces(positions[i + 2].board, mover) < countSidePieces(before.board, mover);

    if (lostPieceNextTurn && classification === "best" && !isMateOrWin) {
      classification = "good";
    }

    annotations.push({
      ply: i + 1,
      move: played,
      side: mover,
      evalBefore: before.evalScore,
      evalAfter: after.evalScore,
      bestMove: before.bestMove ?? null,
      classification,
    });
  }

  return annotations;
}