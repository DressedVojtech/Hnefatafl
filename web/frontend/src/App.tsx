import { OfflineGame } from "./components/OfflineGame";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentUser, logoutUser, type AuthUser } from "./api/authApi";
import { analyzePosition, fetchState } from "./api/engineApi";
import { AccountBar } from "./components/AccountBar";
import { AppSidebar } from "./components/AppSidebar";
import { GameView } from "./components/Game/GameView";
import { GuestConsentBanner } from "./components/GuestConsentBanner";
import { AuthModal } from "./components/Modals/AuthModal";
import { GameOverModal } from "./components/Modals/GameOverModal";
import { LoadingOverlay } from "./components/Modals/LoadingOverlay";
import { ProfilePage, type ProfileTab } from "./components/ProfilePage";
import { PuzzlesPage } from "./components/PuzzlesPage";
import { HomePage } from "./components/HomePage";
import { SetupScreen } from "./components/SetupScreen";
import { VerifyEmailPage } from "./components/VerifyEmailPage";
import { useAppNavigation } from "./hooks/useAppNavigation";
import { useBoardArrows } from "./hooks/useBoardArrows";
import { useGameClock } from "./hooks/useGameClock";
import { useGamePersistence } from "./hooks/useGamePersistence";
import { useGameReview } from "./hooks/useGameReview";
import { useSocket, type IncomingChallenge } from "./hooks/useSocket";
import { FriendChallengeModal } from "./components/Modals/FriendChallengeModal";
import { ChallengeToasts } from "./components/ChallengeToasts";
import type { GameConfig, GameState, PlayerInfo, Side } from "./types/game";
import { formatMoveWithCaptures, sampleBotThinkMs } from "./utils/gameFormatters";

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"resign" | "draw" | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("verify")
  );
  const [incomingFriendsCount, setIncomingFriendsCount] = useState(0);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [sockEpoch, setSockEpoch] = useState(0);
  const [onlineFriendIds, setOnlineFriendIds] = useState<number[]>([]);
  const [friendChallengeOpts, setFriendChallengeOpts] = useState<{
    rules: GameConfig["rules"]; timeSec: number;
    side: "attackers" | "defenders" | "random" } | null>(null);
  const [outgoingChallenge, setOutgoingChallenge] = useState<{
    challengeId: string | null; targetUsername: string } | null>(null);
  const [incomingChallenges, setIncomingChallenges] = useState<IncomingChallenge[]>([]);

  const [config, setConfig] = useState<GameConfig | null>(null);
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

  const [isOnline, setIsOnline] = useState(false);
  const [myOnlineSide, setMyOnlineSide] = useState<Side | null>(null);
  const [onlinePlayers, setOnlinePlayers] = useState<{ attackers: PlayerInfo; defenders: PlayerInfo } | null>(null);

  const movesBarRef = useRef<HTMLDivElement | null>(null);
  const moveNotationsRef = useRef<string[]>(moveNotations);
  useEffect(() => { moveNotationsRef.current = moveNotations; }, [moveNotations]);

  const pendingReviewRef = useRef<boolean>(
    typeof window !== "undefined" && /^\/game-review\/[^/]+$/.test(window.location.pathname)
  );
  const [isReviewModeRefBridge, setIsReviewModeRefBridge] = useState(false);

  const nav = useAppNavigation({
    isReviewMode: isReviewModeRefBridge,
    setIsReviewMode: setIsReviewModeRefBridge,
    pendingReviewRef,
  });

  const refreshUser = useCallback(() => {
    getCurrentUser().then(setUser).catch(() => {});
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const { configRef, movesRef, gameSavedRef, persistFinishedGame } = useGamePersistence({
    user,
    config,
    moves,
    moveNotations,
    myOnlineSide,
    onlinePlayers,
    refreshUser,
  });

  const finishGame = useCallback(
    (title: string, subtitle: string, finalMovesOverride?: string[]) => {
      setBotPaused(true);
      setPremove(null);
      setStatusText(`${title} — ${subtitle}`);
      setGameOver((prev) => prev ?? { title, subtitle, showModal: true });
      persistFinishedGame(title, subtitle, finalMovesOverride);
    },
    [persistFinishedGame]
  );

  const { arrows, onSquareMouseDown, onSquareMouseUp, clearArrows } = useBoardArrows();

  const review = useGameReview({
    pathname: nav.pathname,
    navigate: nav.navigate,
    config,
    moves,
    movesBarRef,
    prevBoardRef,
    gameSavedRef,
    setConfig,
    setScreen: nav.setScreen,
    setNavSection: nav.setNavSection,
    setMoves,
    setMoveNotations,
    setState,
    setBotPaused,
    setGameOver,
    setLoadingText,
    setIsOnline,
    setMyOnlineSide,
    setOnlinePlayers,
    user,
  });

  useEffect(() => {
    setIsReviewModeRefBridge(review.isReviewMode);
  }, [review.isReviewMode]);

  const socket = useSocket({
    onWaiting: () => setLoadingText("Searching for an opponent with closest ELO..."),
    onOnlineFriends: setOnlineFriendIds,
    onChallengeSent: (d) =>
      setOutgoingChallenge({ challengeId: d.challenge_id, targetUsername: d.target_username }),
    onIncomingChallenge: (d) =>
      setIncomingChallenges((pr) => [...pr.filter((c) => c.challenge_id !== d.challenge_id), d]),
    onChallengeClosed: (cid) =>
      setIncomingChallenges((pr) => pr.filter((c) => c.challenge_id !== cid)),
    onChallengeDeclined: (d) => {
      setOutgoingChallenge(null); alert(`${d.by_username} declined your invite.`); },
    onChallengeError: (msg) => {
      setLoadingText(null); setOutgoingChallenge(null); alert(msg); },
    onFriendRoomCreated: (d) => { setLoadingText(null); setInviteCopied(false); setInviteLink(`${window.location.origin}/?invite=${encodeURIComponent(d.token)}`); },
    onError: (msg) => {
      setLoadingText(null);
      setInviteLink(null);
      alert(msg);
      nav.setScreen("setup");
    },
    onMatchFound: (data) => {
      const ts = data.time_sec ?? 0;
      setLoadingText(null);
      setInviteLink(null);
      setOutgoingChallenge(null);
      setIncomingChallenges([]);
      setFriendChallengeOpts(null);
      setConfig((prev) => ({ mode: "online-random", rules: data.rules, timeSec: ts, depth: prev?.depth ?? 3, noise: prev?.noise ?? 0, rated: Boolean(data.rated), customRules: null }));
      resetClock(ts); clearArrows(); review.setIsReviewMode(false); setBotPaused(false); nav.setScreen("game");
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
      setStatusText(`${data.rated ? "Rated" : "Casual"} match started!`);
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
    },
  }, sockEpoch);


  useEffect(() => {
    const tok = new URLSearchParams(window.location.search).get("invite");
    if (!tok) return;
    window.history.replaceState({}, "", "/");
    setLoadingText("Joining invite game...");
    fetch("/api/auth/me", { credentials: "include" }).catch(() => {}).finally(() => socket.joinFriendRoom(tok));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isGameEnded = Boolean(gameOver) || Boolean(state && state.result !== "ongoing");

  const { attackersTime, defendersTime, reset: resetClock } = useGameClock(
    config?.timeSec ?? 0,
    state?.sideToMove ?? null,
    nav.screen === "game" && !review.isReviewMode && !isGameEnded && !botPaused,
    (loser) => {
      if (loser === "attackers") finishGame("Defenders Win!", "Attackers ran out of time.");
      else finishGame("Attackers Win!", "Defenders ran out of time.");
    }
  );

  const loadState = useCallback(
    async (nextMoves: string[], cfg: GameConfig) => {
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
    },
    [finishGame, gameSavedRef, movesRef]
  );

  const isBotTurn =
    Boolean(config && state && !review.isReviewMode && !isGameEnded && !botPaused && !isOnline) &&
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
        if (res.bestMove && !botPaused && !review.isReviewMode) {
          const next = [...moves, res.bestMove];
          setMoves(next);
          return loadState(next, config);
        }
      })
      .finally(() => setIsThinking(false));
  }, [isBotTurn, config, moves, isThinking, botPaused, review.isReviewMode, loadState, attackersTime, defendersTime, state?.sideToMove]);

  const handleStart = (cfg: GameConfig) => {
    setConfig(cfg);
    nav.setScreen("game");
    setMoves([]);
    setMoveNotations([]);
    prevBoardRef.current = undefined;
    setSelectedSquare(null);
    setPremove(null);
    setGameOver(null);
    review.setIsReviewMode(false);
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

  const mySide: Side | null = isOnline
    ? myOnlineSide
    : config?.mode === "human-vs-bot-att"
      ? "attackers"
      : config?.mode === "human-vs-bot-def"
        ? "defenders"
        : null;

  useEffect(() => {
    if (!mySide || !state || !config || !premove || isGameEnded || review.isReviewMode) return;
    if (state.sideToMove !== mySide || isThinking) return;
    const candidate = premove;
    setPremove(null);
    if (state.legalMoves.includes(candidate)) {
      if (isOnline) {
        socket.sendMove(candidate);
      } else {
        const next = [...moves, candidate];
        setMoves(next);
        loadState(next, config);
      }
    }
  }, [isOnline, mySide, state, config, premove, isGameEnded, isThinking, review.isReviewMode, socket, moves]);

  const handleSquareClick = (sq: string) => {
    clearArrows();
    if (!state || !config || review.isReviewMode || isGameEnded) return;

    const size = state.board.length;
    const files = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];
    const c = files.indexOf(sq[0]);
    const r = size - parseInt(sq.slice(1), 10);
    const cell = state.board[r]?.[c];

    if (mySide && (state.sideToMove !== mySide || isThinking)) {
      const isMyPiece =
        (mySide === "attackers" && cell === "X") ||
        (mySide === "defenders" && (cell === "O" || cell === "K"));
      if (selectedSquare && selectedSquare !== sq) {
        setPremove(`${selectedSquare}-${sq}`);
        setSelectedSquare(null);
      } else if (selectedSquare === sq) {
        setSelectedSquare(null);
        setPremove(null);
      } else if (isMyPiece) {
        setSelectedSquare(sq);
      } else {
        setPremove(null);
      }
      return;
    }

    if (isThinking) return;

    if (selectedSquare) {
      const candidate = `${selectedSquare}-${sq}`;
      if (state.legalMoves.includes(candidate)) {
        setSelectedSquare(null);
        if (isOnline) socket.sendMove(candidate);
        else {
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

  const handleLogout = async () => {
    await logoutUser();
    setUser(null); setSockEpoch((e) => e + 1);
  };

  const openOwnProfile = () => {
    nav.setProfileTarget(null);
    if (nav.screen !== "profile") nav.setPrevScreen(nav.screen);
    nav.setNavSection("profile");
    nav.setProfileSub("elo");
    review.setIsReviewMode(false);
    nav.setScreen("profile");
    nav.navigate("/player");
  };

  const displayState = review.isReviewMode ? review.reviewPositions[review.reviewPly] ?? state : state;
  const lastMove = review.isReviewMode
    ? review.reviewPly > 0
      ? moves[review.reviewPly - 1]
      : null
    : moves.length
      ? moves[moves.length - 1]
      : null;

  const attLabel =
    isOnline && onlinePlayers
      ? `${onlinePlayers.attackers.username} (${onlinePlayers.attackers.elo})`
      : config?.mode === "human-vs-bot-def" && user
        ? `${user.username} (${user.elo})`
        : config?.mode === "human-vs-bot-att"
          ? "Bot"
          : "Player 1";

  const defLabel =
    isOnline && onlinePlayers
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
          isOpen={nav.sidebarOpen}
          isMobile={nav.isMobile}
          onClose={() => nav.setSidebarOpen(false)}
          activeSection={nav.navSection}
          playSub={nav.playSub}
          profileSub={nav.profileSub}
          isLoggedIn={Boolean(user)}
          incomingFriendsCount={incomingFriendsCount}
          onSelectHome={nav.handleGoHome}
          onSelectPuzzles={() => {
            nav.setNavSection("puzzles");
            review.setIsReviewMode(false);
            nav.setScreen("puzzles");
            nav.navigate("/puzzles");
          }}
          onSelectPlay={(sub) => {
            if (sub) nav.setPlaySub(sub);
            nav.setNavSection("play");
            review.setIsReviewMode(false);
            nav.setScreen("setup");
            nav.navigate("/");
          }}
          onSelectProfile={(sub) => {
            nav.setProfileTarget(null);
            if (sub) nav.setProfileSub(sub);
            if (nav.screen !== "profile") nav.setPrevScreen(nav.screen);
            nav.setNavSection("profile");
            review.setIsReviewMode(false);
            nav.setScreen("profile");
            nav.navigate("/player");
          }}
          onSelectHistory={() => {
            nav.setProfileTarget(null);
            nav.setNavSection("history");
            review.setIsReviewMode(false);
            nav.setScreen("profile");
            nav.navigate("/game-history");
          }}
          onOpenPlayerProfile={nav.openPlayerProfile}
        />

        <div style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", background: "#211f1d", borderBottom: "1px solid #3c3934", paddingLeft: nav.isMobile ? 10 : 14 }}>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => nav.setSidebarOpen((prev) => !prev)}
              aria-label={nav.sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={nav.sidebarOpen}
              title={nav.sidebarOpen ? "Hide menu" : "Show menu"}
              style={{ flexShrink: 0 }}
            >
              ☰
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <AccountBar
                onGoHome={nav.handleGoHome}
                user={user}
                onOpenAuth={() => setAuthOpen(true)}
                onOpenProfile={openOwnProfile}
                onLogout={handleLogout}
                isMobile={nav.isMobile}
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
                  nav.setScreen("setup");
                }}
              />
            ) : nav.screen === "profile" ? (
              <ProfilePage
                user={user}
                targetUsername={nav.profileTarget}
                activeTab={(nav.navSection === "history" ? "history" : nav.profileSub) as ProfileTab}
                onBack={() => { nav.setNavSection("play"); nav.setScreen(nav.prevScreen); nav.navigate("/"); }}
                onOpenAuth={() => setAuthOpen(true)}
                onOpenReview={review.handleOpenSavedReview}
                onOpenPlayerProfile={nav.openPlayerProfile}
                onFriendsCountChange={setIncomingFriendsCount}
              />
            ) : nav.screen === "puzzles" ? (
              <PuzzlesPage />
            ) : nav.screen === "home" ? (
              <HomePage
                user={user}
                onOpenAuth={() => setAuthOpen(true)}
                onSelectPlay={(sub) => {
                  nav.setPlaySub(sub);
                  nav.setNavSection("play");
                  review.setIsReviewMode(false);
                  nav.setScreen("setup");
                  nav.navigate("/");
                }}
                onOpenPlayerProfile={nav.openPlayerProfile}
                onOpenProfile={openOwnProfile}
                onOpenPuzzles={() => {
                  nav.setNavSection("puzzles");
                  review.setIsReviewMode(false);
                  nav.setScreen("puzzles");
                  nav.navigate("/puzzles");
                }}
              />
            ) : nav.playSub === "offline" ? (
            <OfflineGame onExit={() => { nav.setPlaySub("online"); nav.setScreen("setup"); }} />
          ) : nav.screen === "setup" || !config ? (
              <SetupScreen category={nav.playSub} isLoggedIn={Boolean(user)} onStart={handleStart}
  onOpenFriendChallenge={(o) => { if (!user) { setAuthOpen(true); return; } setFriendChallengeOpts(o); }}
  onCreateInvite={(o) => { setLoadingText("Creating invite link..."); socket.createFriendRoom({ rules: o.rules, time_sec: o.timeSec, side: o.side }); }} />
            ) : (
              <GameView
                config={config}
                state={state}
                displayState={displayState}
                lastMove={lastMove}
                moves={moves}
                moveNotations={moveNotations}
                movesBarRef={movesBarRef}
                moveAnnotations={review.moveAnnotations}
                activeAnnotation={review.activeAnnotation}
                activeTheory={review.activeTheory}
                isReviewMode={review.isReviewMode}
                reviewPly={review.reviewPly}
                reviewPositionsCount={review.reviewPositions.length}
                selectedSquare={selectedSquare}
                premove={premove}
                arrows={arrows}
                attackersTime={attackersTime}
                defendersTime={defendersTime}
                attLabel={attLabel}
                defLabel={defLabel}
                statusText={statusText}
                isGameEnded={isGameEnded}
                isOnline={isOnline}
                botPaused={botPaused}
                confirmAction={confirmAction}
                configRef={configRef}
                gameSavedRef={gameSavedRef}
                onSelectPly={review.setReviewPly}
                onSquareClick={handleSquareClick}
                onSquareMouseDown={onSquareMouseDown}
                onSquareMouseUp={onSquareMouseUp}
                onSetConfirmAction={setConfirmAction}
                onResignOnline={socket.resign}
                onCancelMatchmaking={socket.cancelMatchmaking}
                onPersistFinishedGame={persistFinishedGame}
                onEnterReview={review.handleEnterReview}
                onExitReview={() => review.setIsReviewMode(false)}
                onSetLoadingText={setLoadingText}
                onSetScreen={nav.setScreen}
                onSetBotPaused={setBotPaused}
                onSetMoves={setMoves}
                onSetMoveNotations={setMoveNotations}
                onSetGameOver={setGameOver}
                onLoadState={loadState}
                onStart={handleStart}
              />
            )}
          </div>
        </div>
      </div>

      {config && (
        <GameOverModal
          visible={Boolean(gameOver?.showModal)}
          title={gameOver?.title ?? "Game Over"}
          subtitle={gameOver?.subtitle ?? ""}
          onReview={review.handleEnterReview}
          onNewGame={() => handleStart(config)}
          onClose={() => setGameOver((p) => (p ? { ...p, showModal: false } : null))}
        />
      )}
      {inviteLink && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
          <div style={{ background: "#211f1d", border: "1px solid #3c3934", borderRadius: 10, padding: 20, maxWidth: 480, width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0 }}>Invite a Friend</h3>
            <p style={{ margin: 0, fontSize: 13, color: "#b5b0a6" }}>Share this link. Keep this tab open until your opponent joins (account or Guest).</p>
            <input readOnly value={inviteLink} onFocus={(e) => e.currentTarget.select()} style={{ width: "100%", padding: 8, background: "#141312", color: "#eee", border: "1px solid #3c3934", borderRadius: 6 }} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setInviteLink(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={() => navigator.clipboard?.writeText(inviteLink).then(() => setInviteCopied(true)).catch(() => {})}>{inviteCopied ? "Copied!" : "Copy Link"}</button>
            </div>
          </div>
        </div>
      )}
      <FriendChallengeModal visible={Boolean(friendChallengeOpts)} onlineIds={onlineFriendIds}
  onRefreshOnline={() => socket.getOnlineFriends()}
  onClose={() => setFriendChallengeOpts(null)}
  onInvite={(f) => {
    if (!friendChallengeOpts) return;
    const o = friendChallengeOpts;
    setFriendChallengeOpts(null);
    setOutgoingChallenge({ challengeId: null, targetUsername: f.username });
    socket.challengeFriend({ target_user_id: f.id, rules: o.rules, time_sec: o.timeSec, side: o.side });
  }} />
      {outgoingChallenge && (<div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1050, padding: 16 }}>
        <div style={{ background: "#211f1d", border: "1px solid #3c3934", borderRadius: 10,
          padding: 20, maxWidth: 360, width: "100%", display: "flex", flexDirection: "column",
          gap: 14, textAlign: "center" }}>
          <h3 style={{ margin: 0 }}>{outgoingChallenge.challengeId
            ? `Waiting for ${outgoingChallenge.targetUsername}...`
            : `Sending invite to ${outgoingChallenge.targetUsername}...`}</h3>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <button type="button" className="btn" onClick={() => {
              if (outgoingChallenge.challengeId) socket.cancelFriendChallenge(outgoingChallenge.challengeId);
              setOutgoingChallenge(null);
            }}>Cancel</button>
          </div></div></div>)}
      <ChallengeToasts challenges={incomingChallenges}
        onAccept={(id) => { setLoadingText("Starting match..."); socket.acceptFriendChallenge(id); }}
        onDecline={(id) => socket.declineFriendChallenge(id)} />
      <LoadingOverlay visible={Boolean(loadingText)} text={loadingText ?? ""} />
      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} onSuccess={(u) => { setUser(u); setSockEpoch((e) => e + 1); }} />
    </>
  );
}
