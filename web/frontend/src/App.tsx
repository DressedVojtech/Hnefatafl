import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentUser, getGameDetail, logoutUser, saveGameRecord, type AuthUser } from "./api/authApi";
import { analyzePosition, fetchGameReview, fetchState } from "./api/engineApi";
import { AccountBar } from "./components/AccountBar";
import { GuestConsentBanner } from "./components/GuestConsentBanner";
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
import { useSocket, type IncomingFriendChallenge } from "./hooks/useSocket";
import type { CustomRules, GameConfig, GameState, PlayerInfo, RuleVariant, Side } from "./types/game";
import { classifyMoves } from "./utils/moveClassifier";
import { analyzeReviewTheory } from "./utils/reviewTheory";
import { estimateBotElo, getGuestGameById, recordGuestGame } from "./utils/guestElo";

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
    if (window.location.pathname === "/player" || window.location.pathname === "/profile" || window.location.pathname.startsWith("/game-history")) return "profile";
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
  const [friendInviteUrl, setFriendInviteUrl] = useState<string | null>(null);
  const [friendWaiting, setFriendWaiting] = useState(false);
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingFriendChallenge | null>(null);
  const [friendStatusMsg, setFriendStatusMsg] = useState<string | null>(null);

  const configRef = useRef<GameConfig | null>(config);
  const movesRef = useRef<string[]>(moves);
  const moveNotationsRef = useRef<string[]>(moveNotations);
  const userRef = useRef<AuthUser | null>(user);
  const myOnlineSideRef = useRef<Side | null>(myOnlineSide);
  const onlinePlayersRef = useRef<{ attackers: PlayerInfo; defenders: PlayerInfo } | null>(onlinePlayers);
  const gameSavedRef = useRef(false);

  useEffect(() => { configRef.current = config; }, [config]);
  useEffect(() => { movesRef.current = moves; }, [moves]);
  useEffect(() => { moveNotationsRef.current = moveNotations; }, [moveNotations]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { myOnlineSideRef.current = myOnlineSide; }, [myOnlineSide]);
  useEffect(() => { onlinePlayersRef.current = onlinePlayers; }, [onlinePlayers]);
  useEffect(() => {
    if (moves.length === 0) gameSavedRef.current = false;
  }, [moves.length]);

  const { arrows, onSquareMouseDown, onSquareMouseUp, clearArrows } = useBoardArrows();

  const pendingReviewRef = useRef<boolean>(
    typeof window !== "undefined" && /^\/game-review\/[^/]+$/.test(window.location.pathname)
  );
  const autoLoadedReviewRef = useRef<string | null>(null);

  // Sync screen/review -> URL
  useEffect(() => {
    if (window.location.pathname.startsWith("/game-review/") && pendingReviewRef.current) {
      return;
    }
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
    if (!isReviewMode && movesBarRef.current) {
      movesBarRef.current.scrollLeft = movesBarRef.current.scrollWidth;
    }
  }, [moves.length, reviewPly, isReviewMode]);

  // Review keyboard navigation (Left/Right, Home/Up, End/Down)
  useEffect(() => {
    if (!isReviewMode || reviewPositions.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const maxPly = reviewPositions.length - 1;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setReviewPly((p) => Math.max(0, p - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setReviewPly((p) => Math.min(maxPly, p + 1));
      } else if (e.key === "Home" || e.key === "ArrowUp") {
        e.preventDefault();
        setReviewPly(0);
      } else if (e.key === "End" || e.key === "ArrowDown") {
        e.preventDefault();
        setReviewPly(maxPly);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isReviewMode, reviewPositions.length]);

  useEffect(() => {
    if (!isReviewMode || !movesBarRef.current) return;
    const el = movesBarRef.current.querySelector(`[data-review-ply="${reviewPly}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [isReviewMode, reviewPly]);

  const moveAnnotations = useMemo(
    () => (isReviewMode ? classifyMoves(reviewPositions, moves) : []),
    [isReviewMode, reviewPositions, moves]
  );
  const activeAnnotation = isReviewMode && reviewPly > 0 ? (moveAnnotations[reviewPly - 1] ?? null) : null;
  const reviewTheory = useMemo(
    () => (isReviewMode && config ? analyzeReviewTheory(reviewPositions, moves, config.rules) : []),
    [isReviewMode, config, reviewPositions, moves]
  );
  const activeTheory = isReviewMode && reviewPly > 0 ? (reviewTheory[reviewPly - 1] ?? null) : null;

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

  const finishGame = useCallback((title: string, subtitle: string, finalMovesOverride?: string[]) => {
    setBotPaused(true);
    setPremove(null);
    setStatusText(`${title} — ${subtitle}`);
    setGameOver((prev) => prev ?? { title, subtitle, showModal: true });

    if (!gameSavedRef.current) {
      const cfg = configRef.current;
      const finalMoves = finalMovesOverride ?? movesRef.current;
      if (cfg && finalMoves.length > 0) {
        const result: "attackers_win" | "defenders_win" | "draw" =
          title.includes("Attackers")
            ? "attackers_win"
            : title.includes("Defenders")
              ? "defenders_win"
              : "draw";
        const botElo = estimateBotElo(cfg.depth, cfg.noise);

        if (!userRef.current) {
          gameSavedRef.current = true;
          const op = onlinePlayersRef.current;
          const mySide = myOnlineSideRef.current;

          let guestSide: "attackers" | "defenders" = "attackers";
          let opponentName = "Player 2";
          let opponentElo = 1200;
          let affectsElo = false;
          let attackersName: string | undefined;
          let defendersName: string | undefined;
          let attackersElo: number | null | undefined;
          let defendersElo: number | null | undefined;

          if (cfg.mode === "human-vs-bot-def") {
            guestSide = "attackers";
            opponentName = `Bot (${botElo})`;
            opponentElo = botElo;
            affectsElo = true;
          } else if (cfg.mode === "human-vs-bot-att") {
            guestSide = "defenders";
            opponentName = `Bot (${botElo})`;
            opponentElo = botElo;
            affectsElo = true;
          } else if (cfg.mode === "online-random" && op && mySide) {
            guestSide = mySide;
            const opp = mySide === "attackers" ? op.defenders : op.attackers;
            opponentName = opp.username;
            opponentElo = opp.elo ?? 1200;
            affectsElo = true;
          } else if (cfg.mode === "bot-vs-bot") {
            attackersName = `Bot (${botElo})`;
            defendersName = `Bot (${botElo})`;
            attackersElo = botElo;
            defendersElo = botElo;
            affectsElo = false;
          } else if (cfg.mode === "human-vs-human") {
            attackersName = "Player 1";
            defendersName = "Player 2";
            attackersElo = null;
            defendersElo = null;
            affectsElo = false;
          }

          recordGuestGame({
            rules: cfg.rules,
            timeSec: cfg.timeSec,
            mode: cfg.mode,
            result,
            reason: subtitle,
            moves: finalMoves,
            pgn: moveNotationsRef.current.length ? moveNotationsRef.current.join(" ") : finalMoves.join(" "),
            opponentName,
            opponentElo,
            guestSide,
            affectsElo,
            attackersName,
            defendersName,
            attackersElo,
            defendersElo,
            customRules: cfg.customRules,
          });
        } else if (cfg.mode !== "online-random") {
          gameSavedRef.current = true;
          if (cfg.mode === "human-vs-bot-def" || cfg.mode === "human-vs-bot-att") {
            void saveGameRecord({
              rules: cfg.rules,
              time_sec: cfg.timeSec,
              is_rated: false,
              mode: "vs_bot",
              side: cfg.mode === "human-vs-bot-def" ? "attackers" : "defenders",
              opponent_name: `Bot (${botElo})`,
              opponent_elo: botElo,
              result,
              reason: subtitle,
              moves: finalMoves,
            }).catch(() => {});
          } else if (cfg.mode === "human-vs-human") {
            void saveGameRecord({
              rules: cfg.rules,
              time_sec: cfg.timeSec,
              is_rated: false,
              mode: "local",
              attackers_name: "Player 1",
              defenders_name: "Player 2",
              attackers_elo: null,
              defenders_elo: null,
              result,
              reason: subtitle,
              moves: finalMoves,
            }).catch(() => {});
          } else if (cfg.mode === "bot-vs-bot") {
            void saveGameRecord({
              rules: cfg.rules,
              time_sec: cfg.timeSec,
              is_rated: false,
              mode: "bot_vs_bot",
              attackers_name: `Bot (${botElo})`,
              defenders_name: `Bot (${botElo})`,
              attackers_elo: botElo,
              defenders_elo: botElo,
              result,
              reason: subtitle,
              moves: finalMoves,
            }).catch(() => {});
          }
        }
      }
    }

    refreshUser();
  }, [refreshUser]);

  const socket = useSocket({
    onWaiting: () => setLoadingText("Searching for an opponent with closest ELO..."),
    onError: (msg) => {
      setFriendStatusMsg(msg);

      setLoadingText(null);
      alert(msg);
      setScreen("setup");
    },
    onMatchFound: (data) => {
      setLoadingText(null);
      setFriendWaiting(false);
      setFriendInviteUrl(null);
      setScreen("game");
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
        onFriendRoomCreated: (data) => {
      const url = `${window.location.origin}/play/${encodeURIComponent(data.code)}`;
      setFriendInviteUrl(url);
      setFriendWaiting(true);
      setLoadingText(null);
      window.history.replaceState({}, "", `/play/${encodeURIComponent(data.code)}`);
    },
    onWaitingForFriend: (data) => {
      const url = `${window.location.origin}/play/${encodeURIComponent(data.code)}`;
      setFriendInviteUrl(url);
      setFriendWaiting(true);
      setLoadingText(null);
    },
onFriendChallengeReceived: (data) => {
      setIncomingChallenge(data);
    },
    onFriendChallengeDeclined: (data) => {
      setFriendStatusMsg(data?.message ?? "Friend declined the invite.");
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
    movesRef.current = nextMoves;
    const s = await fetchState(nextMoves, cfg.rules, cfg.customRules);
    if (nextMoves.length > 0 && prevBoardRef.current) {
      const last = nextMoves[nextMoves.length - 1];
      const notation = formatMoveWithCaptures(last, prevBoardRef.current, s.board);
      setMoveNotations((prev) =>
        prev.length === nextMoves.length - 1 ? [...prev, notation] : prev.slice(0, nextMoves.length)
      );
    } else if (nextMoves.length === 0) {
      moveNotationsRef.current = [];
      gameSavedRef.current = false;
      setMoveNotations([]);
    }
    prevBoardRef.current = s.board;
    setState(s);
    if (s.result === "attackers_win") finishGame("Attackers Win!", "The King has been captured.", nextMoves);
    else if (s.result === "defenders_win") finishGame("Defenders Win!", "The King has escaped.", nextMoves);
    else if (s.result === "draw") finishGame("Draw!", "Draw by repetition.", nextMoves);
    else if (s.result === "gameover") finishGame("Game Over", "The match has ended.", nextMoves);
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

  const handleOpenSavedReview = useCallback(async (gameId: string, fromUrl = false) => {
    pendingReviewRef.current = true;
    autoLoadedReviewRef.current = gameId;

    const isLocal = gameId.startsWith("local-");
    const localGame = isLocal ? getGuestGameById(gameId) : null;
    const saved = isLocal ? localGame : await getGameDetail(gameId).catch(() => null);
    if (!saved) {
      alert("Could not load saved game.");
      pendingReviewRef.current = false;
      if (fromUrl) {
        autoLoadedReviewRef.current = null;
        setIsReviewMode(false);
        setScreen("setup");
        navigate("/");
      }
      return;
    }

    const movesList = saved.moves_list?.length
      ? saved.moves_list
      : saved.moves.split(/\s+/).filter(Boolean);
    if (!movesList.length) {
      alert("This game has no moves to review.");
      pendingReviewRef.current = false;
      if (fromUrl) {
        autoLoadedReviewRef.current = null;
        setIsReviewMode(false);
        setScreen("setup");
        navigate("/");
      }
      return;
    }

    const customRules: CustomRules | null = localGame?.custom_rules ?? null;
    const reviewCfg: GameConfig = {
      mode: "human-vs-human",
      rules: saved.rules as RuleVariant,
      timeSec: saved.time_sec,
      depth: 3,
      noise: 0,
      rated: Boolean(saved.is_rated),
      customRules,
    };

    setLoadingText("Pre-computing Game Review (depth 3)...");
    try {
      const data = await fetchGameReview(movesList, reviewCfg.rules, reviewCfg.customRules, reviewCfg.depth);
      gameSavedRef.current = true;
      setConfig(reviewCfg);
      setIsOnline(false);
      setMyOnlineSide(null);
      setOnlinePlayers(null);
      setMoves(movesList);
      setMoveNotations(
        saved.pgn && !saved.pgn.trimStart().startsWith("[")
          ? saved.pgn.split(/\s+/).filter(Boolean)
          : movesList
      );
      prevBoardRef.current = undefined;
      setState(data.positions[data.positions.length - 1] ?? null);
      setReviewPositions(data.positions);
      setIsReviewMode(true);
      setReviewPly(0);
      setBotPaused(true);
      setGameOver(null);
      setNavSection("play");
      setScreen("game");
      const reviewPath = `/game-review/${encodeURIComponent(gameId)}`;
      if (window.location.pathname !== reviewPath) {
        navigate(reviewPath);
      }
    } catch {
      alert("Failed to build game review.");
      if (fromUrl) {
        autoLoadedReviewRef.current = null;
        setIsReviewMode(false);
        setScreen("setup");
        navigate("/");
      }
    } finally {
      pendingReviewRef.current = false;
      setLoadingText(null);
    }
  }, [navigate]);

  useEffect(() => {
    const m = pathname.match(/^\/game-review\/([^/]+)$/);
    if (m) {
      const rid = decodeURIComponent(m[1]);
      if (autoLoadedReviewRef.current !== rid) {
        void handleOpenSavedReview(rid, true);
      }
    } else {
      autoLoadedReviewRef.current = null;
    }
  }, [pathname, handleOpenSavedReview]);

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
      <GuestConsentBanner isGuest={!user} />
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
            if (sub) setProfileSub(sub);
            if (screen !== "profile") setPrevScreen(screen);
            setNavSection("profile");
            setIsReviewMode(false);
            setScreen("profile");
            navigate("/player");
          }}
          onSelectHistory={() => {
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
              setProfileTarget(null);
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
setVerifyToken(null);
            setScreen("setup");
          }}
        />
      ) : screen === "profile" ? (
        <ProfilePage
          user={user}
          targetUsername={profileTarget}
          activeTab={(navSection === "history" ? "history" : profileSub) as ProfileTab}
          onBack={() => { setNavSection("play"); setScreen(prevScreen); navigate("/"); }}
          onOpenAuth={() => setAuthOpen(true)}
          onOpenReview={handleOpenSavedReview}
          onOpenPlayerProfile={openPlayerProfile}
          onFriendsCountChange={setIncomingFriendsCount}
        />
      ) : screen === "setup" || !config ? (
        <SetupScreen category={playSub} isLoggedIn={Boolean(user)} onStart={handleStart} 
          friendInviteUrl={friendInviteUrl}
          friendWaiting={friendWaiting}
          friendStatusMsg={friendStatusMsg}
          onChallengeFriend={({ friendId, rules, timeSec, rated }) => {
            setFriendStatusMsg(null);
            socket.challengeFriend({ friendId, rules, timeSec, rated });
          }}
          onCreateFriendInvite={({ config: cfg, side }) => {
            setIsOnline(false);
            setConfig(cfg);
            setFriendWaiting(true);
            setLoadingText("Creating invite link...");
            socket.createFriendRoom({
              rules: cfg.rules,
              time_sec: cfg.timeSec,
              side,
              custom_rules: cfg.customRules,
            });
          }}
        />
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
                  moveNotations.map((m, idx) => {
                    const ann = isReviewMode ? moveAnnotations[idx] : undefined;
                    const isActive = (isReviewMode ? reviewPly : moves.length) === idx + 1;
                    return (
                      <span
                        key={idx}
                        data-review-ply={idx + 1}
                        onClick={() => isReviewMode && setReviewPly(idx + 1)}
                        title={
                          ann
                            ? `${ann.label} (${ann.delta >= 0 ? `+${ann.delta}` : ann.delta})${ann.bestMove && ann.grade !== "best" && ann.grade !== "brilliant" ? ` · Best: ${ann.bestMove}` : ""}`
                            : undefined
                        }
                        style={{
                          cursor: isReviewMode ? "pointer" : "default",
                          padding: "2px 6px",
                          borderRadius: 4,
                          background: isActive ? "#4d7c0f" : "transparent",
                          color: "#e7e5e4",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4
                        }}
                      >
                        {idx % 2 === 0 && (
                          <span style={{ color: "#a8a29e" }}>{idx / 2 + 1}.</span>
                        )}
                        <span>{m}</span>
                        {ann && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              lineHeight: 1,
                              padding: "2px 4px",
                              borderRadius: 4,
                              color: ann.color,
                              background: ann.bg
                            }}
                          >
                            {ann.symbol}
                          </span>
                        )}
                      </span>
                    );
                  })
                )}
              </div>

              {isReviewMode && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "5px 10px",
                    marginBottom: 8,
                    background: activeAnnotation ? activeAnnotation.bg : "#191715",
                    border: `1px solid ${activeAnnotation ? activeAnnotation.color : "#3c3934"}`,
                    borderRadius: 6,
                    fontSize: 12.5,
                    color: "#e7e5e4",
                    minHeight: 28,
                    boxSizing: "border-box"
                  }}
                >
                  {activeAnnotation ? (
                    <>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <strong style={{ color: activeAnnotation.color }}>
                          {activeAnnotation.symbol} {activeAnnotation.label}
                        </strong>
                        <span style={{ color: "#d6d3cd" }}>
                          {moveNotations[reviewPly - 1]} ({activeAnnotation.delta >= 0 ? `+${activeAnnotation.delta}` : activeAnnotation.delta})
                        </span>
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        {activeTheory && (
                          <span style={{ color: "#d6d3cd" }}>{activeTheory.summary}</span>
                        )}
                        {activeAnnotation.bestMove &&
                          activeAnnotation.grade !== "best" &&
                          activeAnnotation.grade !== "brilliant" && (
                            <span style={{ color: "#a8a29e" }}>
                              Best: <strong style={{ color: "#a3e635" }}>{activeAnnotation.bestMove}</strong>
                            </span>
                          )}
                      </span>
                    </>
                  ) : (
                    <span style={{ color: "#a8a29e" }}>
                      Start position — navigate with ← / → arrows (Home / End) or click a move
                    </span>
                  )}
                </div>
              )}

              {displayState && (
                <Board
                  state={displayState}
                  lastMove={lastMove}
                  selectedSquare={selectedSquare}
                  premove={premove}
                  reviewBestMove={displayState.bestMove ?? null}
                  userArrows={arrows}
                  isReviewMode={isReviewMode}
                  squareBadge={
                    isReviewMode && activeAnnotation && lastMove
                      ? {
                          square: lastMove.split("-")[1] ?? "",
                          symbol: activeAnnotation.symbol,
                          label: activeAnnotation.label,
                          color: activeAnnotation.color,
                          bg: activeAnnotation.bg,
                        }
                      : null
                  }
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
            else {
              const cfg = configRef.current;
              const loser: Side =
                cfg?.mode === "human-vs-bot-def"
                  ? "attackers"
                  : cfg?.mode === "human-vs-bot-att"
                    ? "defenders"
                    : (state?.sideToMove ?? "attackers");
              if (loser === "attackers") {
                finishGame("Defenders Win!", "Attackers resigned.");
              } else {
                finishGame("Attackers Win!", "Defenders resigned.");
              }
            }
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
              gameSavedRef.current = false;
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
      
      {incomingChallenge && (
              <div
                className="friend-challenge-toast"
                style={{
                  position: "fixed",
                  right: 20,
                  bottom: 20,
                  width: 320,
                  maxWidth: "calc(100vw - 32px)",
                  background: "#262320",
                  border: "1px solid #84cc16",
                  borderRadius: 12,
                  padding: 16,
                  boxShadow: "0 14px 36px rgba(0, 0, 0, 0.6)",
                  zIndex: 1200,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  Match invite from {incomingChallenge.fromUsername}
                </div>
                <div style={{ fontSize: 12, color: "#a8a29e" }}>
                  {incomingChallenge.rules} · {incomingChallenge.timeSec ? `${Math.round(incomingChallenge.timeSec / 60)} min` : "Unlimited"}
                  {incomingChallenge.rated ? " · Rated" : " · Casual"}
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => { socket.declineFriendChallenge(incomingChallenge.fromId); setIncomingChallenge(null); }}
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      socket.acceptFriendChallenge({
                        fromId: incomingChallenge.fromId,
                        rules: incomingChallenge.rules,
                        timeSec: incomingChallenge.timeSec,
                        rated: incomingChallenge.rated,
                      });
                      setIncomingChallenge(null);
                    }}
                  >
                    Accept
                  </button>
                </div>
              </div>
            )}
    </>
  );
}
