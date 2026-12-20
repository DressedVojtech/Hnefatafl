import { useCallback, useEffect, useState } from "react";
import { getCurrentUser, logoutUser, type AuthUser } from "./api/authApi";
import { analyzePosition, fetchGameReview, fetchState } from "./api/engineApi";
import { AccountBar } from "./components/AccountBar";
import { Board } from "./components/Board/Board";
import { EvalBar } from "./components/Board/EvalBar";
import { AuthModal } from "./components/Modals/AuthModal";
import { GameOverModal } from "./components/Modals/GameOverModal";
import { LoadingOverlay } from "./components/Modals/LoadingOverlay";
import { SetupScreen } from "./components/SetupScreen";
import { Sidebar } from "./components/Sidebar/Sidebar";
import { useBoardArrows } from "./hooks/useBoardArrows";
import { useGameClock } from "./hooks/useGameClock";
import { useSocket } from "./hooks/useSocket";
import type { GameConfig, GameState, Side } from "./types/game";

function formatClock(sec: number, unlimited: boolean) {
  if (unlimited) return "∞";
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [screen, setScreen] = useState<"setup" | "game">("setup");
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [moves, setMoves] = useState<string[]>([]);
  const [state, setState] = useState<GameState | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [premove, setPremove] = useState<string | null>(null);
  const [botPaused, setBotPaused] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [statusText, setStatusText] = useState("Game in progress.");
  const [loadingText, setLoadingText] = useState<string | null>(null);

  const [gameOver, setGameOver] = useState<{ title: string; subtitle: string; showModal: boolean } | null>(null);

  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewPositions, setReviewPositions] = useState<GameState[]>([]);
  const [reviewPly, setReviewPly] = useState(0);

  const [isOnline, setIsOnline] = useState(false);
  const [myOnlineSide, setMyOnlineSide] = useState<Side | null>(null);

  const { arrows, onSquareMouseDown, onSquareMouseUp, clearArrows } = useBoardArrows();

  useEffect(() => {
    getCurrentUser().then(setUser).catch(() => {});
  }, []);

  const finishGame = useCallback((title: string, subtitle: string) => {
    setBotPaused(true);
    setPremove(null);
    setStatusText(`${title} — ${subtitle}`);
    setGameOver((prev) => prev ?? { title, subtitle, showModal: true });
  }, []);

  const socket = useSocket({
    onWaiting: () => setLoadingText("Searching for an opponent with the same rules..."),
    onError: (msg) => {
      setLoadingText(null);
      alert(msg);
      setScreen("setup");
    },
    onMatchFound: (data) => {
      setLoadingText(null);
      setIsOnline(true);
      setMyOnlineSide(data.side);
      setMoves(data.moves);
      setState(data.state);
      setSelectedSquare(null);
      setPremove(null);
      setGameOver(null);
      setStatusText(`Online match! You are ${data.side === "attackers" ? "Attackers (Black)" : "Defenders (White)"}.`);
    },
    onGameUpdate: (data) => {
      setMoves(data.moves);
      setState(data.state);
      setSelectedSquare(null);
      if (data.state.result === "attackers_win") finishGame("Attackers Win!", "The King has been captured.");
      else if (data.state.result === "defenders_win") finishGame("Defenders Win!", "The King has escaped.");
      else if (data.state.result === "draw" || data.state.result === "gameover") finishGame("Game Over", "The match has ended.");
    },
    onGameOver: (data) => {
      finishGame(data.winner === "attackers" ? "Attackers Win!" : "Defenders Win!", data.reason);
    }
  });

  const isGameEnded = Boolean(gameOver) || Boolean(state && state.result !== "ongoing");

  const { attackersTime, defendersTime, reset: resetClock } = useGameClock(
    config?.timeSec ?? 0,
    state?.sideToMove ?? null,
    screen === "game" && !isReviewMode && !isGameEnded && !botPaused,
    (loser) => {
      if (loser === "attackers") finishGame("Defenders Win!", "Attackers ran out of time.");
      else finishGame("Attackers Win!", "Defenders ran out of time.");
    }
  );

  const loadState = useCallback(async (nextMoves: string[], cfg: GameConfig) => {
    const s = await fetchState(nextMoves, cfg.rules, cfg.customRules);
    setState(s);
    if (s.result === "attackers_win") finishGame("Attackers Win!", "The King has been captured.");
    else if (s.result === "defenders_win") finishGame("Defenders Win!", "The King has escaped.");
    else if (s.result === "draw") finishGame("Draw!", "Draw by repetition.");
    else if (s.result === "gameover") finishGame("Game Over", "The match has ended.");
  }, [finishGame]);

  const isBotTurn =
    Boolean(config && state && !isReviewMode && !isGameEnded && !botPaused && !isOnline) &&
    (config?.mode === "bot-vs-bot" ||
      (config?.mode === "human-vs-bot-def" && state?.sideToMove === "defenders") ||
      (config?.mode === "human-vs-bot-att" && state?.sideToMove === "attackers"));

  useEffect(() => {
    if (!isBotTurn || !config || isThinking) return;
    setIsThinking(true);
    setStatusText("Bot is thinking...");
    analyzePosition(moves, config.rules, config.customRules, config.depth, config.noise)
      .then((res) => {
        setStatusText("Game in progress.");
        if (res.bestMove && !botPaused && !isReviewMode) {
          const next = [...moves, res.bestMove];
          setMoves(next);
          return loadState(next, config);
        }
      })
      .finally(() => setIsThinking(false));
  }, [isBotTurn, config, moves, isThinking, botPaused, isReviewMode, loadState]);

  const handleStart = (cfg: GameConfig) => {
    setConfig(cfg);
    setScreen("game");
    setMoves([]);
    setSelectedSquare(null);
    setPremove(null);
    setGameOver(null);
    setIsReviewMode(false);
    setBotPaused(false);
    setStatusText("Game in progress.");
    clearArrows();
    resetClock(cfg.timeSec);

    if (cfg.mode === "online-random") {
      setIsOnline(false);
      setMyOnlineSide(null);
      socket.findMatch(cfg.rules);
    } else {
      setIsOnline(false);
      loadState([], cfg);
    }
  };

  const handleSquareClick = (sq: string) => {
    clearArrows();
    if (!state || !config || isReviewMode || isGameEnded || isThinking) return;

    const size = state.board.length;
    const files = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];
    const c = files.indexOf(sq[0]);
    const r = size - parseInt(sq.slice(1), 10);
    const cell = state.board[r]?.[c];

    if (isOnline && myOnlineSide && state.sideToMove !== myOnlineSide) {
      if (selectedSquare && selectedSquare !== sq) {
        setPremove(`${selectedSquare}-${sq}`);
        setSelectedSquare(null);
      } else {
        setSelectedSquare(sq);
      }
      return;
    }

    if (selectedSquare) {
      const candidate = `${selectedSquare}-${sq}`;
      if (state.legalMoves.includes(candidate)) {
        setSelectedSquare(null);
        if (isOnline) {
          socket.sendMove(candidate);
        } else {
          const next = [...moves, candidate];
          setMoves(next);
          loadState(next, config);
        }
        return;
      }
    }

    const canSelect =
      (state.sideToMove === "attackers" && cell === "X") ||
      (state.sideToMove === "defenders" && (cell === "O" || cell === "K"));
    setSelectedSquare(canSelect ? sq : null);
  };

  const handleEnterReview = async () => {
    if (!config || !moves.length) return;
    setGameOver((prev) => (prev ? { ...prev, showModal: false } : null));
    setLoadingText(`Pre-computing Game Review (depth ${config.depth})...`);
    try {
      const data = await fetchGameReview(moves, config.rules, config.customRules, config.depth);
      setReviewPositions(data.positions);
      setIsReviewMode(true);
      setReviewPly(0);
    } finally {
      setLoadingText(null);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
  };

  const displayState = isReviewMode ? reviewPositions[reviewPly] ?? state : state;
  const lastMove = isReviewMode
    ? reviewPly > 0
      ? moves[reviewPly - 1]
      : null
    : moves.length
      ? moves[moves.length - 1]
      : null;

  return (
    <>
      <AccountBar user={user} onOpenAuth={() => setAuthOpen(true)} onLogout={handleLogout} />

      {screen === "setup" || !config ? (
        <SetupScreen onStart={handleStart} />
      ) : (
        <section className="app">
          <main className="board-area">
            <EvalBar score={displayState?.evalScore ?? 0} visible={isReviewMode} />
            <div className="board-wrapper">
              <div className="player-banner">
                <div className="player-info">
                  <span className="piece-dot attacker-dot" />
                  <span className="player-name">Attackers (Black)</span>
                  {displayState?.sideToMove === "attackers" && <span className="turn-badge">TO MOVE</span>}
                </div>
                <div className="clock">{formatClock(attackersTime, config.timeSec === 0)}</div>
              </div>

              {displayState && (
                <Board
                  state={displayState}
                  lastMove={lastMove}
                  selectedSquare={selectedSquare}
                  premove={premove}
                  reviewBestMove={displayState.bestMove}
                  userArrows={arrows}
                  isReviewMode={isReviewMode}
                  onSquareClick={handleSquareClick}
                  onSquareMouseDown={onSquareMouseDown}
                  onSquareMouseUp={onSquareMouseUp}
                />
              )}

              <div className="player-banner">
                <div className="player-info">
                  <span className="piece-dot defender-dot" />
                  <span className="player-name">Defenders (White / King)</span>
                  {displayState?.sideToMove === "defenders" && <span className="turn-badge">TO MOVE</span>}
                </div>
                <div className="clock">{formatClock(defendersTime, config.timeSec === 0)}</div>
              </div>
            </div>
          </main>

          <Sidebar
            variantLabel={config.rules}
            statusText={
              isReviewMode && displayState
                ? `Review | Eval ${displayState.evalScore} | Best: ${displayState.bestMove ?? "none"}`
                : statusText
            }
            pvText={displayState?.pv.length ? `PV: ${displayState.pv.join(" ")}` : ""}
            reviewBadge={null}
            moves={moves}
            activePly={isReviewMode ? reviewPly : moves.length}
            isReviewMode={isReviewMode}
            isGameEnded={isGameEnded}
            isBotVsBot={config.mode === "bot-vs-bot"}
            botPaused={botPaused}
            onSetup={() => {
              socket.cancelMatchmaking();
              setLoadingText(null);
              setScreen("setup");
            }}
            onReview={handleEnterReview}
            onExitReview={() => setIsReviewMode(false)}
            onExportPgn={() => alert(`Moves:\n${moves.join(" ")}`)}
            onOfferDraw={() => finishGame("Draw!", "Draw by agreement.")}
            onResign={() => {
              if (isOnline) socket.resign();
              else finishGame("Resigned", "Match ended by resignation.");
            }}
            onToggleBot={() => setBotPaused((p) => !p)}
            onUndo={() => {
              if (isOnline || !moves.length) return;
              const next = moves.slice(0, -1);
              setMoves(next);
              setGameOver(null);
              loadState(next, config);
            }}
            onReset={() => handleStart(config)}
            onJumpPly={(ply) => setReviewPly(Math.max(0, Math.min(reviewPositions.length - 1, ply)))}
          />
        </section>
      )}

      {config && (
        <GameOverModal
          visible={Boolean(gameOver?.showModal)}
          title={gameOver?.title ?? "Game Over"}
          subtitle={gameOver?.subtitle ?? ""}
          onReview={handleEnterReview}
          onNewGame={() => handleStart(config)}
          onClose={() => setGameOver((p) => (p ? { ...p, showModal: false } : null))}
        />
      )}
      <LoadingOverlay visible={Boolean(loadingText)} text={loadingText ?? ""} />
      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} onSuccess={setUser} />
    </>
  );
}
