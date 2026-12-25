import { useCallback, useEffect, useState } from "react";
import { apiUrl } from "../api/config";
import { Board } from "./Board/Board";
import type { GameState } from "../types/game";

interface PuzzleData {
  id: number;
  rules: string;
  initialMoves: string[];
  rating: number;
  theme: string;
  title: string;
  description: string;
  solutionLength: number;
}

export function PuzzlesPage() {
  const [puzzle, setPuzzle] = useState<PuzzleData | null>(null);
  const [moves, setMoves] = useState<string[]>([]);
  const [state, setState] = useState<GameState | null>(null);
  const [step, setStep] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [hintSquare, setHintSquare] = useState<string | null>(null);
  const [wrongSquare, setWrongSquare] = useState<string | null>(null);
  const [hintMove, setHintMove] = useState<string | null>(null);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [status, setStatus] = useState<"idle" | "correct" | "wrong" | "solved">("idle");
  const [loading, setLoading] = useState(false);

  const fetchBoardState = useCallback(async (rules: string, moveList: string[]) => {
    const res = await fetch(apiUrl("/api/state"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules, moves: moveList }),
    });
    if (res.ok) {
      const data = await res.json();
      setState(data);
    }
  }, []);

  const loadNextPuzzle = useCallback(
    async (excludeId?: number) => {
      setLoading(true);
      setStatus("idle");
      setSelectedSquare(null);
      setHintSquare(null);
      setWrongSquare(null);
      setHintMove(null);
      setHintLevel(0);
      setStep(0);
      try {
        const qs = excludeId ? `?exclude=${excludeId}` : "";
        const res = await fetch(apiUrl(`/api/puzzles/next${qs}`), { credentials: "include" });
        if (!res.ok) return;
        const data: PuzzleData = await res.json();
        setPuzzle(data);
        setMoves(data.initialMoves);
        await fetchBoardState(data.rules, data.initialMoves);
      } finally {
        setLoading(false);
      }
    },
    [fetchBoardState]
  );

  useEffect(() => {
    loadNextPuzzle();
  }, [loadNextPuzzle]);

  const handleRetry = async () => {
    if (!puzzle) return;
    if (status === "wrong" && moves.length > puzzle.initialMoves.length) {
      const prevMoves = moves.slice(0, -1);
      setStatus("idle");
      setSelectedSquare(null);
      setWrongSquare(null);
      setMoves(prevMoves);
      await fetchBoardState(puzzle.rules, prevMoves);
      return;
    }
    setStatus("idle");
    setSelectedSquare(null);
    setHintSquare(null);
    setHintMove(null);
    setHintLevel(0);
    setWrongSquare(null);
    setStep(0);
    setMoves(puzzle.initialMoves);
    await fetchBoardState(puzzle.rules, puzzle.initialMoves);
  };

  const handleHint = async () => {
    if (!puzzle || status === "solved") return;
    if (hintLevel === 1 && hintMove) {
      setHintLevel(2);
      return;
    }
    const res = await fetch(apiUrl(`/api/puzzles/${puzzle.id}/hint?step=${step}`));
    if (res.ok) {
      const data = await res.json();
      if (data.fromSquare) {
        setHintSquare(data.fromSquare);
        setSelectedSquare(data.fromSquare);
        setHintMove(data.move ?? null);
        setHintLevel(1);
      }
    }
  };

  const handleSquareClick = async (sq: string) => {
    if (!puzzle || !state || status === "solved" || loading) return;

    const size = state.board.length;
    const files = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];
    const c = files.indexOf(sq[0]);
    const r = size - parseInt(sq.slice(1), 10);
    const cell = state.board[r]?.[c];

    if (selectedSquare) {
      const candidate = `${selectedSquare}-${sq}`;
      if (state.legalMoves.includes(candidate)) {
        setSelectedSquare(null);
        setHintSquare(null);
        setHintMove(null);
        setHintLevel(0);
        const res = await fetch(apiUrl(`/api/puzzles/${puzzle.id}/check`), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ move: candidate, step }),
        });
        const data = await res.json();
        if (data.status === "solved") {
          const nextMoves = [...moves, candidate];
          setMoves(nextMoves);
          await fetchBoardState(puzzle.rules, nextMoves);
          setStatus("solved");
        } else if (data.status === "continue") {
          const nextMoves = data.replyMove
            ? [...moves, candidate, data.replyMove]
            : [...moves, candidate];
          setMoves(nextMoves);
          setStep(data.nextStep ?? step + 2);
          await fetchBoardState(puzzle.rules, nextMoves);
          setStatus("correct");
        } else {
          const nextMoves = [...moves, candidate];
          setMoves(nextMoves);
          setWrongSquare(sq);
          await fetchBoardState(puzzle.rules, nextMoves);
          setStatus("wrong");
        }
        return;
      }
    }

    const canSelect =
      (state.sideToMove === "attackers" && cell === "X") ||
      (state.sideToMove === "defenders" && (cell === "O" || cell === "K"));
    if (canSelect) {
      setSelectedSquare(sq);
    } else {
      setSelectedSquare(null);
    }
  };

  return (
    <section
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 16,
        padding: "16px 18px 32px",
        maxWidth: 920,
        margin: "0 auto",
        width: "100%",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 20,
          alignItems: "flex-start",
          justifyContent: "center",
        }}
      >
        <div style={{ flex: "1 1 360px", maxWidth: 520, width: "100%" }}>
          {state ? (
            <Board
              state={state}
              selectedSquare={selectedSquare}
              lastMove={moves[moves.length - 1] ?? null}
              premove={hintSquare ? `${hintSquare}-${hintSquare}` : null}
              reviewBestMove={hintLevel === 2 ? hintMove : null}
              userArrows={[]}
              isReviewMode={false}
              squareBadge={
                wrongSquare
                  ? {
                      square: wrongSquare,
                      symbol: "✕",
                      label: "Wrong move",
                      color: "#ffffff",
                      bg: "#ef4444",
                    }
                  : null
              }
              onSquareClick={handleSquareClick}
              onSquareMouseDown={() => {}}
              onSquareMouseUp={() => {}}
            />
          ) : (
            <div style={{ padding: 32, textAlign: "center", color: "#a8a29e" }}>
              Loading puzzle…
            </div>
          )}
        </div>

        <div
          style={{
            flex: "1 1 260px",
            maxWidth: 320,
            background: "#1c1917",
            border: "1px solid #3c3934",
            borderRadius: 12,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: "#a8a29e", textTransform: "uppercase", letterSpacing: 0.7 }}>
              {puzzle?.rules ?? "copenhagen"} · {puzzle?.theme ?? "tactics"} · Rating {puzzle?.rating ?? 1200}
            </div>
            <h2 style={{ margin: "4px 0 0", fontSize: 20, fontWeight: 700, color: "#f5f5f4" }}>
              {puzzle?.title ?? "Puzzle"}
            </h2>
          </div>

          <p style={{ margin: 0, fontSize: 14, color: "#d6d3d1" }}>
            {puzzle?.description || "Find the best move."}
          </p>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              background:
                status === "solved"
                  ? "rgba(163, 230, 53, 0.16)"
                  : status === "wrong"
                    ? "rgba(239, 68, 68, 0.16)"
                    : "#262320",
              color:
                status === "solved"
                  ? "#a3e635"
                  : status === "wrong"
                    ? "#f87171"
                    : "#e7e5e4",
            }}
          >
            {status === "solved"
              ? "Solved! Great move."
              : status === "wrong"
                ? "Wrong move — try again."
                : status === "correct"
                  ? "Good move! Keep going."
                  : state
                    ? `${state.sideToMove === "attackers" ? "Attackers" : "Defenders"} to move`
                    : "Loading…"}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={handleHint} disabled={status === "solved"}>
              Hint
            </button>
            <button type="button" className="btn" onClick={handleRetry}>
              Retry
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => loadNextPuzzle(puzzle?.id)}
              style={{ flex: 1 }}
            >
              Next Puzzle
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
