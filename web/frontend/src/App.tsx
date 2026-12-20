import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentUser, logoutUser, type AuthUser } from "./api/authApi";
import { analyzePosition, fetchGameReview, fetchState } from "./api/engineApi";
import { AccountBar } from "./components/AccountBar";
import { AppSidebar, type NavSection, type PlaySub, type ProfileSub } from "./components/AppSidebar";
import { Board } from "./components/Board/Board";
import { EvalBar } from "./components/Board/EvalBar";
import { AuthModal } from "./components/Modals/AuthModal";
import { ConfirmModal } from "./components/Modals/ConfirmModal";
import { GameOverModal } from "./components/Modals/GameOverModal";
import { LoadingOverlay } from "./components/Modals/LoadingOverlay";
import { ProfilePage, type ProfileTab } from "./components/ProfilePage";
import { VerifyEmailPage } from "./components/VerifyEmailPage";
import { SetupScreen } from "./components/SetupScreen";
import { Sidebar } from "./components/Sidebar/Sidebar";
import { useBoardArrows } from "./hooks/useBoardArrows";
import { useGameClock } from "./hooks/useGameClock";
import { useRouter } from "./hooks/useRouter";
import { useSocket } from "./hooks/useSocket";
import type { GameConfig, GameState, PlayerInfo, Side } from "./types/game";

function sampleBotThinkMs(remainingSec: number, unlimited: boolean): number {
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

function formatMoveWithCaptures(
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

function formatClock(sec: number, unlimited: boolean) {
  if (unlimited) return "∞";
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function RoleIcon({ side }: { side: Side }) {
  const isAtt = side === "attackers";
  return (
    <span
      title={isAtt ? "Attackers" : "Defenders"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 26,
        height: 26,
        borderRadius: "50%",
        background: isAtt ? "#1c1917" : "#f5f5f4",
        color: isAtt ? "#f5f5f4" : "#1c1917",
        border: isAtt ? "1.5px solid #57534e" : "1.5px solid #a8a29e",
        fontSize: 14,
        lineHeight: 1
      }}
    >
      {isAtt ? "⚔" : "🛡"}
    </span>
  );
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [prevScreen, setPrevScreen] = useState<"setup" | "game">("setup");
  const [confirmAction, setConfirmAction] = useState<"resign" | "draw" | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(() => new URLSearchParams(window.location.search).get("verify"));

  const { pathname, navigate } = useRouter();
  const [navSection, setNavSection] = useState<NavSection>(() =>
    window.location.pathname.startsWith("/player") || window.location.pathname.startsWith("/profile")
      ? "profile"
      : window.location.pathname.startsWith("/game-history")
        ? "history"
        : "play"
  );
  const [playSub, setPlaySub] = useState<PlaySub>("online");
  const [profileSub, setProfileSub] = useState<ProfileSub>("elo");
  const [profileTarget, setProfileTarget] = useState<string | null>(() => {
    const m = window.location.pathname.match(/^\/player\/([^/]+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  });

  const [incomingFriendsCount, setIncomingFriendsCount] = useState(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false
  );
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? !window.matchMedia("(max-width: 767px)").matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const onChange = () => {
      setIsMobile(mq.matches);
      setSidebarOpen(!mq.matches);
    };
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const [screen, setScreen] = useState<"setup" | "game" | "profile">(() => {
    if (window.location.pathname === "/player" || window.location.pathname === "/profile") return "profile";
    if (window.location.pathname.startsWith("/game")) return "game";
    return "setup";
  });
  const [config, setConfig] = useState<GameConfig | null>(null);

  const openPlayerProfile = useCallback((username: string) => {
    setProfileTarget(username);
    setNavSection("profile");
    setProfileSub("elo");
    setIsReviewMode(false);
    if (screen !== "profile") setPrevScreen(screen);
    setScreen("profile");
    navigate(`/player/${encodeURIComponent(username)}`);
  }, [navigate, screen]);

  const [moves, setMoves] = useState<string[]>([]);
  const [moveNotations, setMoveNotations] = useState<string[]>([]);
  const prevBoardRef = useRef<string[][] | undefined>(undefined);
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
  const [onlinePlayers, setOnlinePlayers] = useState<{ attackers: PlayerInfo; defenders: PlayerInfo } | null>(null);

  const { arrows, onSquareMouseDown, onSquareMouseUp, clearArrows } = useBoardArrows();

  // Sync screen/review -> URL
  useEffect(() => {
    const target = isReviewMode
      ? "/game-review"
      : screen === "profile"
        ? (navSection === "history" ? "/game-history" : "/player")
        : screen === "game"
          ? "/game"
          : "/";
    if (window.location.pathname !== target && !window.location.pathname.startsWith(target + "/")) {
      navigate(target);
    }
  }, [screen, navSection, isReviewMode, navigate]);

  // Sync browser Back/Forward (popstate) -> screen
  useEffect(() => {
    if (pathname === "/player" || pathname === "/profile") {
      setProfileTarget(null);
      setNavSection("profile");
      setScreen("profile");
    } else if (pathname.startsWith("/player/")) {
      const uname = decodeURIComponent(pathname.slice("/player/".length));
      setProfileTarget(uname || null);
      setNavSection("profile");
      setScreen("profile");
    } else if (pathname === "/game-history") {
      setProfileTarget(null);
      setNavSection("history");
      setScreen("profile");
    } else if (pathname === "/") {
      setProfileTarget(null);
      setNavSection("play");
      setScreen("setup");
    }
  }, [pathname]);

  const movesBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (movesBarRef.current) {
      movesBarRef.current.scrollLeft = movesBarRef.current.scrollWidth;
    }
  }, [moves.length, reviewPly]);

  const handleGoHome = useCallback(() => {
    setNavSection("play");
    setPlaySub("online");
    setProfileTarget(null);
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }, []);

  const refreshUser = useCallback(() => {
    getCurrentUser().then(setUser).catch(() => {});
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const finishGame = useCallback((title: string, subtitle: string) => {
    setBotPaused(true);
    setPremove(null);
    setStatusText(`${title} — ${subtitle}`);
    setGameOver((prev) => prev ?? { title, subtitle, showModal: true });
    refreshUser();
  }, [refreshUser]);

  const socket = useSocket({
    onWaiting: () => setLoadingText("Searching for an opponent with closest ELO..."),
    onError: (msg) => {
      setLoadingText(null);
      alert(msg);
      setScreen("setup");
    },
    onMatchFound: (data) => {
      setLoadingText(null);
      setIsOnline(true);
      setMyOnlineSide(data.side);
      setOnlinePlayers(data.players);
      setMoves(data.moves);
      setMoveNotations(data.moves);
      prevBoardRef.current = data.state.board;
      setState(data.state);
      setSelectedSquare(null);
      setPremove(null);
      setGameOver(null);
      setStatusText(
        `${data.rated ? "Rated" : "Casual"} match started!`
      );
    },
    onGameUpdate: (data) => {
      const notation = formatMoveWithCaptures(data.lastMove, prevBoardRef.current, data.state.board);
      prevBoardRef.current = data.state.board;
      setMoves(data.moves);
      setMoveNotations((prev) => [...prev, notation]);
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
    if (nextMoves.length > 0 && prevBoardRef.current) {
      const last = nextMoves[nextMoves.length - 1];
      const notation = formatMoveWithCaptures(last, prevBoardRef.current, s.board);
      setMoveNotations((prev) =>
        prev.length === nextMoves.length - 1 ? [...prev, notation] : prev.slice(0, nextMoves.length)
      );
    } else if (nextMoves.length === 0) {
      setMoveNotations([]);
    }
    prevBoardRef.current = s.board;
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
    const rem = state?.sideToMove === "attackers" ? attackersTime : defendersTime;
    const minThinkMs = sampleBotThinkMs(rem, config.timeSec === 0);
    const startTs = Date.now();
    analyzePosition(moves, config.rules, config.customRules, config.depth, config.noise)
      .then(async (res) => {
        const elapsed = Date.now() - startTs;
        if (elapsed < minThinkMs) {
          await new Promise((resolve) => setTimeout(resolve, minThinkMs - elapsed));
        }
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
    setMoveNotations([]);
    prevBoardRef.current = undefined;
    setSelectedSquare(null);
    setPremove(null);
    setGameOver(null);
    setIsReviewMode(false);
    setBotPaused(false);
    setOnlinePlayers(null);
    setStatusText("Game in progress.");
    clearArrows();
    resetClock(cfg.timeSec);

    if (cfg.mode === "online-random") {
      setIsOnline(false);
      setMyOnlineSide(null);
      socket.findMatch(cfg.rules, cfg.rated);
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

  const attLabel = isOnline && onlinePlayers
    ? `${onlinePlayers.attackers.username} (${onlinePlayers.attackers.elo})`
    : config?.mode === "human-vs-bot-def" && user
      ? `${user.username} (${user.elo})`
      : config?.mode === "human-vs-bot-att"
        ? "Bot"
        : "Player 1";

  const defLabel = isOnline && onlinePlayers
    ? `${onlinePlayers.defenders.username} (${onlinePlayers.defenders.elo})`
    : config?.mode === "human-vs-bot-att" && user
      ? `${user.username} (${user.elo})`
      : config?.mode === "human-vs-bot-def"
        ? "Bot"
        : "Player 2";

  return (
    <>
      <div style={{ display: "flex", width: "100vw", height: "100dvh", overflow: "hidden", background: "#141312" }}>
        <AppSidebar
          isOpen={sidebarOpen}
          isMobile={isMobile}
          onClose={() => setSidebarOpen(false)}
          activeSection={navSection}
          playSub={playSub}
          profileSub={profileSub}
          isLoggedIn={Boolean(user)}
          incomingFriendsCount={incomingFriendsCount}
          onSelectPlay={(sub) => {
            if (sub) setPlaySub(sub);
            setNavSection("play");
            setIsReviewMode(false);
            setScreen("setup");
            navigate("/");
          }}
          onSelectProfile={(sub) => {
            setProfileTarget(null);
            if (!user) {
              setAuthOpen(true);
              return;
            }
            if (sub) setProfileSub(sub);
            if (screen !== "profile") setPrevScreen(screen);
            setNavSection("profile");
            setIsReviewMode(false);
            setScreen("profile");
            navigate("/player");
          }}
          onSelectHistory={() => {
            if (!user) {
              setAuthOpen(true);
              return;
            }
            setProfileTarget(null);
            setNavSection("history");
            setIsReviewMode(false);
            setScreen("profile");
            navigate("/game-history");
          }}
          onOpenPlayerProfile={openPlayerProfile}
        />

        <div style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", background: "#211f1d", borderBottom: "1px solid #3c3934", paddingLeft: isMobile ? 10 : 14 }}>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? "Hide menu" : "Show menu"}
              style={{ flexShrink: 0 }}
            >
              ☰
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
          <AccountBar
            onGoHome={handleGoHome}
            user={user}
            onOpenAuth={() => setAuthOpen(true)}
            onOpenProfile={() => {
              if (screen !== "profile") setPrevScreen(screen);
              setNavSection("profile");
              setProfileSub("elo");
              setScreen("profile");
              navigate("/player");
            }}
            onLogout={handleLogout}
          />
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      {verifyToken ? (
        <VerifyEmailPage
          token={verifyToken}
          onVerified={(u) => setUser(u)}
          onContinue={() => {
            window.history.replaceState({}, "", "/");
            setVerifyToken(null);
            setScreen("setup");
          }}
        />
      ) : screen === "profile" && (user || profileTarget) ? (
        <ProfilePage
          user={user}
          targetUsername={profileTarget}
          activeTab={(navSection === "history" ? "history" : profileSub) as ProfileTab}
          onBack={() => { setNavSection("play"); setScreen(prevScreen); navigate("/"); }}
          onOpenPlayerProfile={openPlayerProfile}
          onFriendsCountChange={setIncomingFriendsCount}
        />
      ) : screen === "setup" || !config ? (
        <SetupScreen category={playSub} isLoggedIn={Boolean(user)} onStart={handleStart} />
      ) : (
        <section className="app">
          <main className="board-area">
            <EvalBar score={displayState?.evalScore ?? 0} visible={isReviewMode} />
            <div className="board-wrapper">
              {/* Horní player banner s rolí (meč) a jménem/ELO */}
              <div className="player-banner">
                <div className="player-info" style={{ gap: 10 }}>
                  <RoleIcon side="attackers" />
                  <span className="player-name">{attLabel}</span>
                  {displayState?.sideToMove === "attackers" && <span className="turn-badge">TO MOVE</span>}
                </div>
                <div className={`clock${displayState?.sideToMove === "attackers" && !isGameEnded ? " active-clock" : ""}`}>{formatClock(attackersTime, config.timeSec === 0)}</div>
              </div>

              {/* Scrollovatelný bar s tahy nad herní deskou */}
              <div
                ref={movesBarRef}
                style={{
                  display: "flex",
                  gap: 8,
                  width: 0,
                  minWidth: "100%",
                  boxSizing: "border-box",
                  overflowX: "auto",
                  whiteSpace: "nowrap",
                  padding: "6px 10px",
                  marginBottom: 8,
                  background: "#211f1d",
                  border: "1px solid #3c3934",
                  borderRadius: 6,
                  fontSize: 13
                }}
              >
                {moves.length === 0 ? (
                  <span style={{ color: "#78716c" }}>No moves yet</span>
                ) : (
                  moveNotations.map((m, idx) => (
                    <span
                      key={idx}
                      onClick={() => isReviewMode && setReviewPly(idx + 1)}
                      style={{
                        cursor: isReviewMode ? "pointer" : "default",
                        padding: "2px 6px",
                        borderRadius: 4,
                        background:
                          (isReviewMode ? reviewPly : moves.length) === idx + 1
                            ? "#4d7c0f"
                            : "transparent",
                        color: "#e7e5e4"
                      }}
                    >
                      {idx % 2 === 0 && (
                        <span style={{ color: "#a8a29e", marginRight: 4 }}>{idx / 2 + 1}.</span>
                      )}
                      {m}
                    </span>
                  ))
                )}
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

              {/* Dolní player banner s rolí (štít) a jménem/ELO */}
              <div className="player-banner">
                <div className="player-info" style={{ gap: 10 }}>
                  <RoleIcon side="defenders" />
                  <span className="player-name">{defLabel}</span>
                  {displayState?.sideToMove === "defenders" && <span className="turn-badge">TO MOVE</span>}
                </div>
                <div className={`clock${displayState?.sideToMove === "defenders" && !isGameEnded ? " active-clock" : ""}`}>{formatClock(defendersTime, config.timeSec === 0)}</div>
              </div>
                  <ConfirmModal
        visible={confirmAction !== null}
        title={confirmAction === "resign" ? "Resign game?" : "Offer a draw?"}
        message={
          confirmAction === "resign"
            ? "Are you sure you want to resign? This counts as a loss."
            : "Are you sure you want to offer a draw to your opponent?"
        }
        confirmLabel={confirmAction === "resign" ? "Resign" : "Offer Draw"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction === "resign") {
            if (isOnline) socket.resign();
            else finishGame("Resigned", "Match ended by resignation.");
          }
          if (confirmAction === "draw") {
            finishGame("Draw!", "Draw by agreement.");
          }
          setConfirmAction(null);
        }}
      />
    </div>
          </main>

          <Sidebar
            variantTitle={config.rules.replace("_", " ")}
            matchSubtitle={`${config.rated ? "Rated" : "Casual"} · ${config.timeSec === 0 ? "Unlimited" : `${config.timeSec / 60} min`}`}
            statusText={
              isReviewMode && displayState
                ? `Review | Eval ${displayState.evalScore} | Best: ${displayState.bestMove ?? "none"}`
                : statusText
            }
            pvText={displayState?.pv.length ? `PV: ${displayState.pv.join(" ")}` : ""}
            reviewBadge={null}
            movesCount={moves.length}
            activePly={isReviewMode ? reviewPly : moves.length}
            isReviewMode={isReviewMode}
            isGameEnded={isGameEnded}
            isBotVsBot={config.mode === "bot-vs-bot"}
            isCasual={!config.rated}
            botPaused={botPaused}
            onAbandon={() => {
              if (!isGameEnded && !confirm("Abandon this game?")) return;
              if (!isGameEnded && isOnline) socket.resign();
              socket.cancelMatchmaking();
              setLoadingText(null);
              setScreen("setup");
            }}
            onReview={handleEnterReview}
            onExitReview={() => setIsReviewMode(false)}
            onExportPgn={() => alert(`Moves:\n${moveNotations.join(" ")}`)}
            onOfferDraw={() => setConfirmAction("draw")}
            onResign={() => {
              setConfirmAction("resign");
            }}
            onToggleBot={() => setBotPaused((p) => !p)}
            onOfferTakeback={() => {
              if (isOnline || !moves.length) return;
              const next = moves.slice(0, -1);
              setMoves(next);
              setMoveNotations((prev) => prev.slice(0, next.length));
              setGameOver(null);
              loadState(next, config);
            }}
            onRematch={() => handleStart(config)}
            onJumpPly={(ply) => setReviewPly(Math.max(0, Math.min(reviewPositions.length - 1, ply)))}
          />
        </section>
      )}

          </div>
        </div>
      </div>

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
