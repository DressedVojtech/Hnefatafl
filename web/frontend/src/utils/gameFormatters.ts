export function sampleBotThinkMs(remainingSec: number, unlimited: boolean): number {
  const u1 = Math.max(1e-6, Math.random());
  const u2 = Math.random();
  const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  // Log-normální: medián ~1400 ms, pravý ocas občas až ~5500 ms
  const rawMs = Math.exp(Math.log(1400) + 0.58 * z);
  const clamped = Math.max(500, Math.min(6000, rawMs));
  if (!unlimited && remainingSec < 15) return Math.min(clamped, 750);
  if (!unlimited && remainingSec < 40) return Math.min(clamped, 1800);
  return clamped;
}

export function formatMoveWithCaptures(
  moveStr: string,
  prevBoard: string[][] | undefined,
  nextBoard: string[][] | undefined
): string {
  if (!prevBoard || !nextBoard || !moveStr.includes("-")) return moveStr;
  const files = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];
  const size = prevBoard.length;
  const [fromSq] = moveStr.split("-");
  const captured: string[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const sq = `${files[c]}${size - r}`;
      if (sq === fromSq) continue;
      const before = prevBoard[r]?.[c];
      const after = nextBoard[r]?.[c];
      const wasPiece = before === "X" || before === "O" || before === "K";
      const isPiece = after === "X" || after === "O" || after === "K";
      if (wasPiece && !isPiece) captured.push(sq);
    }
  }
  return captured.length ? `${moveStr}x${captured.join("/")}` : moveStr;
}

export function formatClock(sec: number, unlimited: boolean): string {
  if (unlimited) return "∞";
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
