import { formatClock } from "../utils/gameFormatters";
import { ConfirmModal } from "./Modals/ConfirmModal";
import { RoleIcon } from "./Board/RoleIcon";
import { useCallback, useEffect, useState } from "react";
import { Board } from "./Board/Board";
import type { GameState, Side } from "../types/game";
import {
  getOfflineBestMove,
  getOfflineEval,
  getOfflineLegalMoves,
  playOfflineMove,
  runEngineCommand,
  setOfflinePosition,
  setOfflineRules,
  type OfflineResult,
  type OfflineRuleSet,
} from "../api/offlineEngine";
import { addOfflineGame, syncOfflineGames } from "../api/offlineGames";

function parseAsciiBoard(ascii: string): string[][] {
  const rows: string[][] = [];
  for (const line of ascii.split("\n")) {
    const m = line.match(/^\s*\d+\s+(.+)$/);
    if (!m) continue;
    const tokens = m[1].trim().split(/\s+/);
    if (tokens.length !== 11 && tokens.length !== 9 && tokens.length !== 7) continue;
    rows.push(
      tokens.map((c) => {
        if (c === "X" || c === "O" || c === "K") return c;
        return "";
      })
    );
  }
  return rows;
}

function emptyBoard(size = 11): string[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => ""));
}

interface Props {
  onExit: () => void;
}

export function OfflineGame({ onExit }: Props) {
  const [phase, setPhase] = useState<"setup" | "playing">("setup");
  const [rules, setRules] = useState<OfflineRuleSet>("copenhagen");
  const [sideChoice, setSideChoice] = useState<Side | "random">("random");
  const [playerSide, setPlayerSide] = useState<Side>("attackers");
  const [depth, setDepth] = useState<number>(3);

  const [board, setBoard] = useState<string[][]>(() => emptyBoard(11));
  const [sideToMove, setSideToMove] = useState<Side>("attackers");
  const [legalMoves, setLegalMoves] = useState<string[]>([]);
  const [moves, setMoves] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<string | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [evalScore, setEvalScore] = useState<number>(0);
  const [result, setResult] = useState<OfflineResult>("ongoing");
  const [thinking, setThinking] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [saved, setSaved] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<"resign" | "draw" | "abandon" | null>(null);

  const refreshFromEngine = useCallback(async (nextMoves: string[], nextResult?: OfflineResult) => {
    const [ascii, legal, ev] = await Promise.all([
      runEngineCommand("d"),
      getOfflineLegalMoves(),
      getOfflineEval(),
    ]);
    const parsed = parseAsciiBoard(ascii);
    if (parsed.length > 0) {
      setBoard(parsed);
    }
    setLegalMoves(legal);
    if (ev.score !== null) setEvalScore(ev.score);
    const turn: Side = nextMoves.length % 2 === 0 ? "attackers" : "defenders";
    setSideToMove(turn);
    setResult(nextResult ?? ev.result);
    return nextResult ?? ev.result;
  }, []);

  const startGame = useCallback(async () => {
    const chosenSide: Side =
      sideChoice === "random"
        ? Math.random() < 0.5
          ? "attackers"
          : "defenders"
        : sideChoice;
    setPlayerSide(chosenSide);
    setPhase("playing");
    setThinking(true);
    setStatusMsg("Starting offline game…");
    setSelectedSquare(null);
    setLastMove(null);
    setMoves([]);
    setSaved(false);
    try {
      await setOfflineRules(rules);
      await setOfflinePosition([]);
      const res = await refreshFromEngine([], "ongoing");
      if (chosenSide === "defenders" && res === "ongoing") {
        setStatusMsg("Bot is thinking…");
        const go = await getOfflineBestMove(depth);
        if (go.bestMove) {
          const mv = await playOfflineMove(go.bestMove);
          const updated = [go.bestMove];
          setMoves(updated);
          setLastMove(go.bestMove);
          await refreshFromEngine(updated, mv.result);
        }
      }
      setStatusMsg("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Engine error");
    } finally {
      setThinking(false);
    }
  }, [depth, refreshFromEngine, rules, sideChoice]);

  useEffect(() => {
    if (phase === "playing" && result !== "ongoing" && moves.length > 0 && !saved) {
      addOfflineGame({
        rules,
        moves,
        result,
        playerSide,
        botDepth: depth,
      });
      setSaved(true);
      void syncOfflineGames().then((n) => {
        if (n > 0) setStatusMsg(`Game saved & synced (${n}).`);
        else setStatusMsg("Game saved locally (will sync when online).");
      });
    }
  }, [depth, moves, phase, playerSide, result, rules, saved]);

  const handleSquareClick = useCallback(
    async (sq: string) => {
      if (thinking || result !== "ongoing" || sideToMove !== playerSide) return;

      if (!selectedSquare) {
        const hasMoveFrom = legalMoves.some((m) => m.startsWith(`${sq}-`));
        if (hasMoveFrom) setSelectedSquare(sq);
        return;
      }

      if (selectedSquare === sq) {
        setSelectedSquare(null);
        return;
      }

      const candidate = `${selectedSquare}-${sq}`;
      if (!legalMoves.includes(candidate)) {
        const hasMoveFrom = legalMoves.some((m) => m.startsWith(`${sq}-`));
        setSelectedSquare(hasMoveFrom ? sq : null);
        return;
      }

      setSelectedSquare(null);
      setThinking(true);
      try {
        const played = await playOfflineMove(candidate);
        if (!played.ok) {
          setStatusMsg(`Illegal move: ${candidate}`);
          return;
        }
        const afterPlayer = [...moves, candidate];
        setMoves(afterPlayer);
        setLastMove(candidate);
        const resAfterPlayer = await refreshFromEngine(afterPlayer, played.result);

        if (resAfterPlayer === "ongoing") {
          setStatusMsg("Bot is thinking…");
          const go = await getOfflineBestMove(depth);
          if (go.bestMove) {
            const botMove = await playOfflineMove(go.bestMove);
            const afterBot = [...afterPlayer, go.bestMove];
            setMoves(afterBot);
            setLastMove(go.bestMove);
            await refreshFromEngine(afterBot, botMove.result);
          }
        }
        setStatusMsg("");
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : "Engine error");
      } finally {
        setThinking(false);
      }
    },
    [depth, legalMoves, moves, playerSide, refreshFromEngine, result, selectedSquare, sideToMove, thinking]
  );

  if (phase === "setup") {
    return (
      <div className="setup-screen">
        <div className="setup-card">
          <div className="setup-header">
            <h1>Offline vs Bot</h1>
            <p>Configure your match before starting</p>
          </div>

          <div className="setup-grid">
            <div className="setup-form">
              <div className="field">
                <span>Choose Your Side</span>
                <div className="btn-row">
                  <button
                    type="button"
                    className={`btn ${sideChoice === "attackers" ? "btn-primary" : ""}`}
                    onClick={() => setSideChoice("attackers")}
                  >
                    Attackers
                  </button>
                  <button
                    type="button"
                    className={`btn ${sideChoice === "random" ? "btn-primary" : ""}`}
                    onClick={() => setSideChoice("random")}
                  >
                    Random
                  </button>
                  <button
                    type="button"
                    className={`btn ${sideChoice === "defenders" ? "btn-primary" : ""}`}
                    onClick={() => setSideChoice("defenders")}
                  >
                    Defenders
                  </button>
                </div>
              </div>

              <label className="field">
                <span>Rule Variant</span>
                <select
                  value={rules}
                  onChange={(e) => setRules(e.target.value as OfflineRuleSet)}
                >
                  <option value="copenhagen">Copenhagen (11x11)</option>
                  <option value="fetlar">Fetlar (11x11)</option>
                  <option value="edge_escape">Edge Escape (11x11)</option>
                </select>
              </label>

              <label className="field">
                <span>Bot Strength (Depth {depth})</span>
                <select
                  value={depth}
                  onChange={(e) => setDepth(Number(e.target.value))}
                >
                  <option value={2}>Depth 2 (Fast)</option>
                  <option value={3}>Depth 3 (Normal)</option>
                  <option value={4}>Depth 4 (Strong)</option>
                </select>
              </label>

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", marginTop: 4 }}
                onClick={() => void startGame()}
              >
                Start Game
              </button>

              <button
                type="button"
                className="btn"
                style={{ width: "100%" }}
                onClick={onExit}
              >
                Back
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }


  const gameState: GameState = {
    board,
    sideToMove,
    legalMoves,
    evalScore,
    bestMove: null,
    pv: [],
    nodes: 0,
    timeMs: 0,
    result,
  };

  const isGameEnded = result !== "ongoing";
  const attLabel = playerSide === "attackers" ? "You" : `Bot (D${depth})`;
  const defLabel = playerSide === "defenders" ? "You" : `Bot (D${depth})`;
  const ruleLabel = rules === "copenhagen" ? "Copenhagen" : rules === "fetlar" ? "Fetlar" : "Edge Escape";

  return (
    <section className="unified-game-app">
      <div className="moves-bar-compact" style={{ display: "flex", alignItems: "center", gap: 6, color: "#d6d3cd" }}>
        {moves.length === 0 ? (
          <span style={{ opacity: 0.6 }}>No moves yet</span>
        ) : (
          moves.map((m, i) => (
            <span key={i} style={{ marginRight: 4 }}>
              {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ""}
              {m}
            </span>
          ))
        )}
      </div>

      <div className="unified-game-meta">
        {ruleLabel} · Offline · Depth {depth}
        {statusMsg ? ` · ${statusMsg}` : ""}
        {isGameEnded ? ` · ${result.replace("_", " ")}` : ""}
      </div>

      <div className="player-banner">
        <div className="player-info" style={{ gap: 10 }}>
          <RoleIcon side="attackers" />
          <span className="player-name">{attLabel}</span>
          {sideToMove === "attackers" && !isGameEnded && <span className="turn-badge">TO MOVE</span>}
        </div>
        <div className={`clock${sideToMove === "attackers" && !isGameEnded ? " active-clock" : ""}`}>
          {formatClock(0, true)}
        </div>
      </div>

      <div className="unified-board-slot">
        <Board
          state={gameState}
          lastMove={lastMove}
          selectedSquare={selectedSquare}
          premove={null}
          reviewBestMove={null}
          userArrows={[]}
          isReviewMode={false}
          onSquareClick={(sq) => void handleSquareClick(sq)}
          onSquareMouseDown={() => {}}
          onSquareMouseUp={() => {}}
        />
      </div>

      <div className="player-banner">
        <div className="player-info" style={{ gap: 10 }}>
          <RoleIcon side="defenders" />
          <span className="player-name">{defLabel}</span>
          {sideToMove === "defenders" && !isGameEnded && <span className="turn-badge">TO MOVE</span>}
        </div>
        <div className={`clock${sideToMove === "defenders" && !isGameEnded ? " active-clock" : ""}`}>
          {formatClock(0, true)}
        </div>
      </div>

      <div className="unified-game-actions">
        <button
          type="button"
          className="btn"
          disabled={isGameEnded}
          onClick={() => setConfirmAction("draw")}
        >
          Offer draw
        </button>
        <button
          type="button"
          className="btn"
          disabled={isGameEnded}
          onClick={() => setConfirmAction("resign")}
        >
          Resign
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (isGameEnded) {
              setPhase("setup");
            } else {
              setConfirmAction("abandon");
            }
          }}
        >
          {isGameEnded ? "Setup" : "Abandon"}
        </button>
      </div>

      <ConfirmModal
        visible={confirmAction !== null}
        title={
          confirmAction === "resign"
            ? "Resign game?"
            : confirmAction === "draw"
              ? "Offer a draw?"
              : "Abandon game?"
        }
        message={
          confirmAction === "resign"
            ? "Are you sure you want to resign? This counts as a loss."
            : confirmAction === "draw"
              ? "Are you sure you want to declare this game a draw?"
              : "Are you sure you want to abandon this game and return to setup?"
        }
        confirmLabel={
          confirmAction === "resign"
            ? "Resign"
            : confirmAction === "draw"
              ? "Offer Draw"
              : "Abandon"
        }
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (action === "resign") {
            setResult(playerSide === "attackers" ? "defenders_win" : "attackers_win");
          } else if (action === "draw") {
            setResult("draw");
          } else if (action === "abandon") {
            setPhase("setup");
          }
        }}
      />
    </section>
  );
}