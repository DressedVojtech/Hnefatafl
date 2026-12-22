import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { getGameDetail, type AuthUser } from "../api/authApi";
import { analyzePosition, fetchGameReview } from "../api/engineApi";
import type { NavSection } from "../components/AppSidebar";
import type { CustomRules, GameConfig, GameState, PlayerInfo, RuleVariant, Side } from "../types/game";
import { classifyMoves } from "../utils/moveClassifier";
import { getGuestGameById } from "../utils/guestElo";
import { analyzeReviewTheory } from "../utils/reviewTheory";

const REVIEW_DEPTH = 5;
const PREFETCH_PLIES = 5;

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
  const [analyzedMask, setAnalyzedMask] = useState<boolean[]>([]);
  const [reviewPly, setReviewPly] = useState(0);

  const pendingReviewRef = useRef<boolean>(
    typeof window !== "undefined" && /^\/game-review\/[^/]+$/.test(window.location.pathname)
  );
  const autoLoadedReviewRef = useRef<string | null>(null);
  const reviewSessionRef = useRef(0);
  const reviewPlyRef = useRef(0);
  reviewPlyRef.current = reviewPly;

  useEffect(() => {
    if (!isReviewMode || reviewPositions.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      const maxPly = reviewPositions.length - 1;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setReviewPly((p) => Math.max(0, p - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setReviewPly((p) => Math.min(maxPly, p + 1));
      } else if (e.key === "Home") {
        e.preventDefault();
        setReviewPly(0);
      } else if (e.key === "End") {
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
    if (el && movesBarRef.current) {
      const bar = movesBarRef.current;
      const targetLeft = el.offsetLeft - bar.clientWidth / 2 + el.clientWidth / 2;
      bar.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
    }
  }, [isReviewMode, reviewPly, movesBarRef]);

  const startProgressiveAnalysis = useCallback(
    async (
      sessionId: number,
      movesList: string[],
      rules: RuleVariant,
      customRules: CustomRules | null,
      skeleton: GameState[],
      initialAnalyzed: boolean[]
    ) => {
      const done = [...initialAnalyzed];
      const total = skeleton.length;

      const pickNext = (): number => {
        const cur = reviewPlyRef.current;
        const candidates = [cur, cur - 1, cur + 1, cur - 2, cur + 2];
        for (const c of candidates) {
          if (c >= 0 && c < total && !done[c]) return c;
        }
        for (let i = 0; i < total; i++) {
          if (!done[i]) return i;
        }
        return -1;
      };

      while (reviewSessionRef.current === sessionId) {
        const idx = pickNext();
        if (idx === -1) break;
        try {
          const analyzed = await analyzePosition(movesList.slice(0, idx), rules, customRules, REVIEW_DEPTH, 0);
          if (reviewSessionRef.current !== sessionId) break;
          done[idx] = true;
          setReviewPositions((prev) => {
            if (prev.length !== total) return prev;
            const next = [...prev];
            next[idx] = analyzed;
            return next;
          });
          setAnalyzedMask((prev) => {
            if (prev.length !== total) return prev;
            const next = [...prev];
            next[idx] = true;
            return next;
          });
        } catch {
          done[idx] = true;
        }
      }
    },
    []
  );

  const moveAnnotations = useMemo(
    () => (isReviewMode ? classifyMoves(reviewPositions, moves, analyzedMask) : []),
    [isReviewMode, reviewPositions, moves, analyzedMask]
  );
  const activeAnnotation = isReviewMode && reviewPly > 0 ? (moveAnnotations[reviewPly - 1] ?? null) : null;

  const reviewTheory = useMemo(
    () => (isReviewMode && config ? analyzeReviewTheory(reviewPositions, moves, config.rules) : []),
    [isReviewMode, config, reviewPositions, moves]
  );
  const activeTheory = isReviewMode && reviewPly > 0 ? (reviewTheory[reviewPly - 1] ?? null) : null;

  const handleEnterReview = useCallback(async () => {
    if (!config || !moves.length) return;
    const sessionId = ++reviewSessionRef.current;
    setGameOver(null);
    setLoadingText(`Preparing Game Review (depth ${REVIEW_DEPTH})...`);
    try {
      const data = await fetchGameReview(moves, config.rules, config.customRules, REVIEW_DEPTH, true);
      if (reviewSessionRef.current !== sessionId) return;
      const positions = [...data.positions];
      const mask = new Array(positions.length).fill(false);
      const preCount = Math.min(positions.length, PREFETCH_PLIES + 1);
      for (let i = 0; i < preCount; i++) {
        setLoadingText(`Analyzing opening moves ${i + 1}/${preCount} (depth ${REVIEW_DEPTH})...`);
        const a = await analyzePosition(moves.slice(0, i), config.rules, config.customRules, REVIEW_DEPTH, 0);
        if (reviewSessionRef.current !== sessionId) return;
        positions[i] = a;
        mask[i] = true;
      }
      setReviewPositions(positions);
      setAnalyzedMask(mask);
      setIsReviewMode(true);
      setReviewPly(0);
      setLoadingText(null);
      void startProgressiveAnalysis(sessionId, moves, config.rules, config.customRules, positions, mask);
    } finally {
      setLoadingText(null);
    }
  }, [config, moves, setGameOver, setLoadingText, startProgressiveAnalysis]);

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
      depth: REVIEW_DEPTH,
      noise: 0,
      rated: Boolean(saved.is_rated),
      customRules,
    };

    const sessionId = ++reviewSessionRef.current;
    setLoadingText(`Preparing Game Review (depth ${REVIEW_DEPTH})...`);
    try {
      const data = await fetchGameReview(movesList, reviewCfg.rules, reviewCfg.customRules, REVIEW_DEPTH, true);
      if (reviewSessionRef.current !== sessionId) return;
      const positions = [...data.positions];
      const mask = new Array(positions.length).fill(false);
      const preCount = Math.min(positions.length, PREFETCH_PLIES + 1);
      for (let i = 0; i < preCount; i++) {
        setLoadingText(`Analyzing opening moves ${i + 1}/${preCount} (depth ${REVIEW_DEPTH})...`);
        const a = await analyzePosition(movesList.slice(0, i), reviewCfg.rules, reviewCfg.customRules, REVIEW_DEPTH, 0);
        if (reviewSessionRef.current !== sessionId) return;
        positions[i] = a;
        mask[i] = true;
      }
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
      setState(positions[positions.length - 1] ?? null);
      setReviewPositions(positions);
      setAnalyzedMask(mask);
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
      setLoadingText(null);
      void startProgressiveAnalysis(sessionId, movesList, reviewCfg.rules, reviewCfg.customRules, positions, mask);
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
  }, [gameSavedRef, navigate, prevBoardRef, setBotPaused, setConfig, setGameOver, setIsOnline, setLoadingText, setMoveNotations, setMoves, setMyOnlineSide, setNavSection, setOnlinePlayers, setScreen, setState, startProgressiveAnalysis]);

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

  useEffect(() => {
    if (!isReviewMode) {
      reviewSessionRef.current += 1;
    }
  }, [isReviewMode]);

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
