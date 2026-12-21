import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { getGameDetail, type AuthUser } from "../api/authApi";
import { fetchGameReview } from "../api/engineApi";
import type { NavSection } from "../components/AppSidebar";
import type { CustomRules, GameConfig, GameState, PlayerInfo, RuleVariant, Side } from "../types/game";
import { classifyMoves } from "../utils/moveClassifier";
import { getGuestGameById } from "../utils/guestElo";
import { analyzeReviewTheory } from "../utils/reviewTheory";

interface UseGameReviewParams {
  pathname: string;
  navigate: (path: string) => void;
  config: GameConfig | null;
  moves: string[];
  movesBarRef: RefObject<HTMLDivElement | null>;
  prevBoardRef: MutableRefObject<string[][] | undefined>;
  gameSavedRef: MutableRefObject<boolean>;
  setConfig: (cfg: GameConfig | null) => void;
  setScreen: (s: "setup" | "game" | "profile") => void;
  setNavSection: (s: NavSection) => void;
  setMoves: (m: string[]) => void;
  setMoveNotations: (m: string[] | ((prev: string[]) => string[])) => void;
  setState: (s: GameState | null) => void;
  setBotPaused: (p: boolean) => void;
  setGameOver: (g: { title: string; subtitle: string; showModal: boolean } | null) => void;
  setLoadingText: (t: string | null) => void;
  setIsOnline: (v: boolean) => void;
  setMyOnlineSide: (s: Side | null) => void;
  setOnlinePlayers: (p: { attackers: PlayerInfo; defenders: PlayerInfo } | null) => void;
  user: AuthUser | null;
}

export function useGameReview({
  pathname,
  navigate,
  config,
  moves,
  movesBarRef,
  prevBoardRef,
  gameSavedRef,
  setConfig,
  setScreen,
  setNavSection,
  setMoves,
  setMoveNotations,
  setState,
  setBotPaused,
  setGameOver,
  setLoadingText,
  setIsOnline,
  setMyOnlineSide,
  setOnlinePlayers,
}: UseGameReviewParams) {
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewPositions, setReviewPositions] = useState<GameState[]>([]);
  const [reviewPly, setReviewPly] = useState(0);

  const pendingReviewRef = useRef<boolean>(
    typeof window !== "undefined" && /^\/game-review\/[^/]+$/.test(window.location.pathname)
  );
  const autoLoadedReviewRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isReviewMode && movesBarRef.current) {
      movesBarRef.current.scrollLeft = movesBarRef.current.scrollWidth;
    }
  }, [moves.length, reviewPly, isReviewMode, movesBarRef]);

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
  }, [isReviewMode, reviewPly, movesBarRef]);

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

  const handleEnterReview = useCallback(async () => {
    if (!config || !moves.length) return;
    setGameOver(null);
    setLoadingText(`Pre-computing Game Review (depth ${config.depth})...`);
    try {
      const data = await fetchGameReview(moves, config.rules, config.customRules, config.depth);
      setReviewPositions(data.positions);
      setIsReviewMode(true);
      setReviewPly(0);
    } finally {
      setLoadingText(null);
    }
  }, [config, moves, setGameOver, setLoadingText]);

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
  }, [gameSavedRef, navigate, prevBoardRef, setBotPaused, setConfig, setGameOver, setIsOnline, setLoadingText, setMoveNotations, setMoves, setMyOnlineSide, setNavSection, setOnlinePlayers, setScreen, setState]);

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

  return {
    isReviewMode,
    setIsReviewMode,
    reviewPositions,
    reviewPly,
    setReviewPly,
    pendingReviewRef,
    moveAnnotations,
    activeAnnotation,
    activeTheory,
    handleEnterReview,
    handleOpenSavedReview,
  };
}
