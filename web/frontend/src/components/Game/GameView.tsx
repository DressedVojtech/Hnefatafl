import type { MutableRefObject, RefObject } from "react";
import type { GameConfig, GameState, Side } from "../../types/game";
import type { MoveAnnotation } from "../../utils/moveClassifier";
import { formatClock } from "../../utils/gameFormatters";
import { Board } from "../Board/Board";
import { EvalBar } from "../Board/EvalBar";
import { RoleIcon } from "../Board/RoleIcon";
import { ConfirmModal } from "../Modals/ConfirmModal";
import { Sidebar } from "../Sidebar/Sidebar";
import { MovesBar } from "./MovesBar";

interface TheorySummary {
  summary: string;
}

interface GameViewProps {
  config: GameConfig;
  state: GameState | null;
  displayState: GameState | null;
  lastMove: string | null;
  moves: string[];
  moveNotations: string[];
  movesBarRef: RefObject<HTMLDivElement | null>;
  moveAnnotations: (MoveAnnotation | null)[];
  activeAnnotation: MoveAnnotation | null;
  activeTheory: TheorySummary | null;
  isReviewMode: boolean;
  reviewPly: number;
  reviewPositionsCount: number;
  selectedSquare: string | null;
  premove: string | null;
  arrows: string[];
  attackersTime: number;
  defendersTime: number;
  attLabel: string;
  defLabel: string;
  statusText: string;
  isGameEnded: boolean;
  isOnline: boolean;
  botPaused: boolean;
  confirmAction: "resign" | "draw" | null;
  configRef: MutableRefObject<GameConfig | null>;
  gameSavedRef: MutableRefObject<boolean>;
  onSelectPly: (ply: number) => void;
  onSquareClick: (sq: string) => void;
  onSquareMouseDown: (sq: string, button: number) => void;
  onSquareMouseUp: (sq: string, button: number) => void;
  onSetConfirmAction: (action: "resign" | "draw" | null) => void;
  onResignOnline: () => void;
  onCancelMatchmaking: () => void;
  onPersistFinishedGame: (title: string, subtitle: string, finalMovesOverride?: string[]) => void;
  onEnterReview: () => void;
  onExitReview: () => void;
  onSetLoadingText: (t: string | null) => void;
  onSetScreen: (s: "setup" | "game" | "profile") => void;
  onSetBotPaused: (p: boolean | ((prev: boolean) => boolean)) => void;
  onSetMoves: (m: string[]) => void;
  onSetMoveNotations: (m: string[] | ((prev: string[]) => string[])) => void;
  onSetGameOver: (g: { title: string; subtitle: string; showModal: boolean } | null) => void;
  onLoadState: (nextMoves: string[], cfg: GameConfig) => void;
  onStart: (cfg: GameConfig) => void;
}

export function GameView({
  config,
  state,
  displayState,
  lastMove,
  moves,
  moveNotations,
  movesBarRef,
  moveAnnotations,
  activeAnnotation,
  activeTheory,
  isReviewMode,
  reviewPly,
  reviewPositionsCount,
  selectedSquare,
  premove,
  arrows,
  attackersTime,
  defendersTime,
  attLabel,
  defLabel,
  statusText,
  isGameEnded,
  isOnline,
  botPaused,
  confirmAction,
  configRef,
  gameSavedRef,
  onSelectPly,
  onSquareClick,
  onSquareMouseDown,
  onSquareMouseUp,
  onSetConfirmAction,
  onResignOnline,
  onCancelMatchmaking,
  onPersistFinishedGame,
  onEnterReview,
  onExitReview,
  onSetLoadingText,
  onSetScreen,
  onSetBotPaused,
  onSetMoves,
  onSetMoveNotations,
  onSetGameOver,
  onLoadState,
  onStart,
}: GameViewProps) {
  return (
    <section className="app">
      <main className="board-area">
        <EvalBar score={displayState?.evalScore ?? 0} visible={isReviewMode} />
        <div className="board-wrapper">
          <div className="player-banner">
            <div className="player-info" style={{ gap: 10 }}>
              <RoleIcon side="attackers" />
              <span className="player-name">{attLabel}</span>
              {displayState?.sideToMove === "attackers" && <span className="turn-badge">TO MOVE</span>}
            </div>
            <div className={`clock${displayState?.sideToMove === "attackers" && !isGameEnded ? " active-clock" : ""}`}>
              {formatClock(attackersTime, config.timeSec === 0)}
            </div>
          </div>

          <MovesBar
            movesBarRef={movesBarRef}
            moves={moves}
            moveNotations={moveNotations}
            moveAnnotations={moveAnnotations}
            activeAnnotation={activeAnnotation}
            activeTheory={activeTheory}
            isReviewMode={isReviewMode}
            reviewPly={reviewPly}
            onSelectPly={onSelectPly}
          />

          {displayState && (
            <Board
              state={displayState}
              lastMove={lastMove}
              selectedSquare={selectedSquare}
              premove={premove}
              reviewBestMove={displayState.bestMove}
              userArrows={arrows as never}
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
              onSquareClick={onSquareClick}
              onSquareMouseDown={onSquareMouseDown}
              onSquareMouseUp={onSquareMouseUp}
            />
          )}

          <div className="player-banner">
            <div className="player-info" style={{ gap: 10 }}>
              <RoleIcon side="defenders" />
              <span className="player-name">{defLabel}</span>
              {displayState?.sideToMove === "defenders" && <span className="turn-badge">TO MOVE</span>}
            </div>
            <div className={`clock${displayState?.sideToMove === "defenders" && !isGameEnded ? " active-clock" : ""}`}>
              {formatClock(defendersTime, config.timeSec === 0)}
            </div>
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
            onCancel={() => onSetConfirmAction(null)}
            onConfirm={() => {
              if (confirmAction === "resign") {
                if (isOnline) {
                  onResignOnline();
                } else {
                  const cfg = configRef.current;
                  const loser: Side =
                    cfg?.mode === "human-vs-bot-def"
                      ? "attackers"
                      : cfg?.mode === "human-vs-bot-att"
                        ? "defenders"
                        : (state?.sideToMove ?? "attackers");
                  if (loser === "attackers") {
                    onSetBotPaused(true);
                    onSetGameOver({ title: "Defenders Win!", subtitle: "Attackers resigned.", showModal: true });
                    onPersistFinishedGame("Defenders Win!", "Attackers resigned.");
                  } else {
                    onSetBotPaused(true);
                    onSetGameOver({ title: "Attackers Win!", subtitle: "Defenders resigned.", showModal: true });
                    onPersistFinishedGame("Attackers Win!", "Defenders resigned.");
                  }
                }
              }
              if (confirmAction === "draw") {
                onSetBotPaused(true);
                onSetGameOver({ title: "Draw!", subtitle: "Draw by agreement.", showModal: true });
                onPersistFinishedGame("Draw!", "Draw by agreement.");
              }
              onSetConfirmAction(null);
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
          if (!isGameEnded && isOnline) onResignOnline();
          onCancelMatchmaking();
          onSetLoadingText(null);
          onSetScreen("setup");
        }}
        onReview={onEnterReview}
        onExitReview={onExitReview}
        onExportPgn={() => alert(`Moves:\n${moveNotations.join(" ")}`)}
        onOfferDraw={() => onSetConfirmAction("draw")}
        onResign={() => onSetConfirmAction("resign")}
        onToggleBot={() => onSetBotPaused((p) => !p)}
        onOfferTakeback={() => {
          if (isOnline || !moves.length) return;
          const next = moves.slice(0, -1);
          onSetMoves(next);
          onSetMoveNotations((prev) => prev.slice(0, next.length));
          gameSavedRef.current = false;
          onSetGameOver(null);
          onLoadState(next, config);
        }}
        onRematch={() => onStart(config)}
        onJumpPly={(ply) => onSelectPly(Math.max(0, Math.min(reviewPositionsCount - 1, ply)))}
      />
    </section>
  );
}
