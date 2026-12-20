import type { GameState, RuleVariant, Side } from "../types/game";

export type TheoryTag =
  | "book"
  | "fork"
  | "corner-escape"
  | "corner-leak"
  | "sacrifice"
  | "capture";

export interface ReviewTheoryInfo {
  openingName: string | null;
  isBookMove: boolean;
  tags: TheoryTag[];
  summary: string;
}

interface BookEntry {
  name: string;
  lines: string[][]; // sekvence kanonických tahů (např. ["d11-c11", ...])
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];

function coordToSq(r: number, c: number, size: number): string {
  return `${FILES[c]}${size - r}`;
}

function sqToCoord(sq: string, size: number): [number, number] | null {
  if (!sq || sq.length < 2) return null;
  const c = FILES.indexOf(sq[0]);
  const r = size - parseInt(sq.slice(1), 10);
  if (c < 0 || Number.isNaN(r) || r < 0 || r >= size) return null;
  return [r, c];
}

// D4 symetrie: 0..3 rotace po 90°, 4..7 totéž po horizontálním zrcadlení
function transformCoord(r: number, c: number, size: number, sym: number): [number, number] {
  let nr = r;
  let nc = c;
  if (sym >= 4) {
    nc = size - 1 - nc;
  }
  const rot = sym % 4;
  for (let i = 0; i < rot; i++) {
    const tmpR = nc;
    const tmpC = size - 1 - nr;
    nr = tmpR;
    nc = tmpC;
  }
  return [nr, nc];
}

function transformMove(move: string, size: number, sym: number): string | null {
  const parts = move.split("-");
  if (parts.length !== 2) return null;
  const from = sqToCoord(parts[0], size);
  const to = sqToCoord(parts[1], size);
  if (!from || !to) return null;
  const [r1, c1] = transformCoord(from[0], from[1], size, sym);
  const [r2, c2] = transformCoord(to[0], to[1], size, sym);
  return `${coordToSq(r1, c1, size)}-${coordToSq(r2, c2, size)}`;
}

// Malá D4-normalizovaná knížečka pro 11x11 Copenhagen
const COPENHAGEN_BOOK: BookEntry[] = [
  {
    name: "Millar Gambit",
    lines: [
      ["d11-c11", "d6-d10", "d1-d6", "e7-d7"],
      ["d11-c11", "d6-d10", "h11-i11", "f7-f9"],
    ],
  },
  {
    name: "Edge Escape Setup",
    lines: [
      ["d11-d9", "f7-d7", "h11-h9", "f5-h5"],
    ],
  },
  {
    name: "Corner Guard Clamp",
    lines: [
      ["f10-f9", "a8-c8", "e11-e9", "h6-i6"],
    ],
  },
];

function matchOpening(
  moves: string[],
  plyIndex: number,
  rules: RuleVariant,
  boardSize: number
): { openingName: string | null; isBookMove: boolean } {
  if (rules !== "copenhagen" || boardSize !== 11 || plyIndex < 0) {
    return { openingName: null, isBookMove: false };
  }
  const prefix = moves.slice(0, plyIndex + 1);

  for (const entry of COPENHAGEN_BOOK) {
    for (const line of entry.lines) {
      if (prefix.length > line.length) continue;
      for (let sym = 0; sym < 8; sym++) {
        let ok = true;
        for (let i = 0; i < prefix.length; i++) {
          const canon = transformMove(prefix[i], boardSize, sym);
          if (canon !== line[i]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          return { openingName: entry.name, isBookMove: true };
        }
      }
    }
  }
  return { openingName: null, isBookMove: false };
}

function countPieces(board: string[][] | undefined): {
  attackers: number;
  defenders: number;
  kingPos: [number, number] | null;
} {
  let attackers = 0;
  let defenders = 0;
  let kingPos: [number, number] | null = null;
  if (!board) return { attackers, defenders, kingPos };

  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const cell = board[r][c];
      if (cell === "X") attackers++;
      else if (cell === "O") defenders++;
      else if (cell === "K") kingPos = [r, c];
    }
  }
  return { attackers, defenders, kingPos };
}

function isCornerCoord(r: number, c: number, size: number): boolean {
  const last = size - 1;
  return (r === 0 || r === last) && (c === 0 || c === last);
}

function countKingEscapeRoutes(board: string[][] | undefined): {
  directCorners: number;
  edgeLanes: number;
} {
  if (!board || board.length === 0) return { directCorners: 0, edgeLanes: 0 };
  const size = board.length;
  const last = size - 1;
  let kr = -1;
  let kc = -1;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] === "K") {
        kr = r;
        kc = c;
      }
    }
  }
  if (kr < 0) return { directCorners: 0, edgeLanes: 0 };

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  let directCorners = 0;
  let edgeLanes = 0;

  for (const [dr, dc] of dirs) {
    let r = kr + dr;
    let c = kc + dc;
    while (r >= 0 && r < size && c >= 0 && c < size) {
      const cell = board[r][c];
      if (cell !== ".") break;
      if (isCornerCoord(r, c, size)) {
        directCorners++;
        break;
      }
      if (r === 0 || r === last || c === 0 || c === last) {
        const hasLeft =
          r === 0 || r === last
            ? (() => {
                for (let cc = c - 1; cc >= 0; cc--) {
                  if (board[r][cc] !== ".") return false;
                  if (cc === 0) return true;
                }
                return false;
              })()
            : (() => {
                for (let rr = r - 1; rr >= 0; rr--) {
                  if (board[rr][c] !== ".") return false;
                  if (rr === 0) return true;
                }
                return false;
              })();

        const hasRight =
          r === 0 || r === last
            ? (() => {
                for (let cc = c + 1; cc < size; cc++) {
                  if (board[r][cc] !== ".") return false;
                  if (cc === last) return true;
                }
                return false;
              })()
            : (() => {
                for (let rr = r + 1; rr < size; rr++) {
                  if (board[rr][c] !== ".") return false;
                  if (rr === last) return true;
                }
                return false;
              })();

        if (hasLeft) edgeLanes++;
        if (hasRight) edgeLanes++;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return { directCorners, edgeLanes };
}

function countOpenCorners(board: string[][] | undefined): number {
  if (!board || board.length === 0) return 0;
  const size = board.length;
  const last = size - 1;
  const laneLen = Math.max(2, Math.floor(size / 2) - 1);
  const corners: Array<[number, number, number, number]> = [
    [0, 0, 1, 1],
    [0, last, 1, -1],
    [last, 0, -1, 1],
    [last, last, -1, -1],
  ];

  let openCount = 0;
  for (const [cr, cc, dr, dc] of corners) {
    let hGuard = false;
    let vGuard = false;
    for (let s = 1; s <= laneLen; s++) {
      if (board[cr]?.[cc + s * dc] === "X") hGuard = true;
      if (board[cr + s * dr]?.[cc] === "X") vGuard = true;
    }
    if (!hGuard && !vGuard) openCount++;
  }
  return openCount;
}

export function analyzeReviewTheory(
  positions: GameState[],
  moves: string[],
  rules: RuleVariant
): ReviewTheoryInfo[] {
  const total = Math.min(moves.length, Math.max(0, positions.length - 1));
  const out: ReviewTheoryInfo[] = [];
  const boardSize = positions[0]?.board?.length ?? 11;

  for (let i = 0; i < total; i++) {
    const before = positions[i];
    const after = positions[i + 1];
    const mover: Side = before.sideToMove ?? (i % 2 === 0 ? "attackers" : "defenders");

    const beforeCnt = countPieces(before.board);
    const afterCnt = countPieces(after.board);
    const nextCnt = i + 2 < positions.length ? countPieces(positions[i + 2].board) : null;

    const tags: TheoryTag[] = [];
    const notes: string[] = [];

    // 1. Knížečka zahájení (D4 symetrie)
    const book = matchOpening(moves, i, rules, boardSize);
    if (book.isBookMove && book.openingName) {
      tags.push("book");
      notes.push(`Book: ${book.openingName}`);
    }

    // 2. Braní a oběti
    const capturedByMover =
      mover === "attackers"
        ? Math.max(0, beforeCnt.defenders - afterCnt.defenders)
        : Math.max(0, beforeCnt.attackers - afterCnt.attackers);
    if (capturedByMover > 0) {
      tags.push("capture");
      notes.push(`Captured ${capturedByMover} ${mover === "attackers" ? "defender" : "attacker"}${capturedByMover > 1 ? "s" : ""}`);
    }

    const lostByMoverNext =
      nextCnt
        ? mover === "attackers"
          ? Math.max(0, afterCnt.attackers - nextCnt.attackers)
          : Math.max(0, afterCnt.defenders - nextCnt.defenders)
        : 0;
    const moverBeforeEval = mover === "defenders" ? before.evalScore : -before.evalScore;
    const moverAfterEval = mover === "defenders" ? after.evalScore : -after.evalScore;
    if (lostByMoverNext > 0 && moverAfterEval >= moverBeforeEval - 60) {
      tags.push("sacrifice");
      notes.push("Tempo / piece sacrifice");
    }

    // 3. Vidličky a únikové cesty krále
    const escapeAfter = countKingEscapeRoutes(after.board);
    const escapeBefore = countKingEscapeRoutes(before.board);
    if (escapeAfter.directCorners >= 2 || escapeAfter.edgeLanes >= 2) {
      tags.push("fork");
      notes.push("King corner fork / double threat");
    } else if (escapeAfter.directCorners > escapeBefore.directCorners && mover === "defenders") {
      tags.push("corner-escape");
      notes.push("Direct corner escape threat");
    }

    // 4. Otevřené rohy / únik rohových pruhů
    const openBefore = countOpenCorners(before.board);
    const openAfter = countOpenCorners(after.board);
    if (openAfter > openBefore && mover === "attackers") {
      tags.push("corner-leak");
      notes.push(`Left ${openAfter} corner${openAfter > 1 ? "s" : ""} unguarded`);
    }

    out.push({
      openingName: book.openingName,
      isBookMove: book.isBookMove,
      tags,
      summary: notes.length > 0 ? notes.join(" · ") : "Positional move",
    });
  }

  return out;
}
