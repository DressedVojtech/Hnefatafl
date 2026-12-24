import { useState, type MutableRefObject, type RefObject } from "react";
import type { GameConfig, GameState, Side } from "../../types/game";
import type { MoveAnnotation } from "../../utils/moveClassifier";
import { formatClock } from "../../utils/gameFormatters";
import { apiUrl } from "../../api/config";
import { Board } from "../Board/Board";
import { RoleIcon } from "../Board/RoleIcon";
import { ConfirmModal } from "../Modals/ConfirmModal";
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
  attAvatarUrl?: string | null;
  defAvatarUrl?: string | null;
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
  attAvatarUrl,
  defAvatarUrl,
  isGameEnded,
  isOnline,
  confirmAction,
  configRef,
  onSelectPly,
  onSquareClick,
  onSquareMouseDown,
  onSquareMouseUp,
  onSetConfirmAction,
  onResignOnline,
  onCancelMatchmaking,
  onPersistFinishedGame,
  onExitReview,
  onSetLoadingText,
  onSetScreen,
  onSetBotPaused,
  onSetGameOver,
}: GameViewProps) {
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  const variantTitle = config.rules.replace("_", " ");
  const metaLine = `${variantTitle.charAt(0).toUpperCase() + variantTitle.slice(1)} · ${
    config.rated ? "Rated" : "Casual"
  } · ${config.timeSec === 0 ? "Unlimited" : `${config.timeSec / 60} min`}`;

  const activeModal: "resign" | "draw" | "abandon" | null = confirmAbandon
    ? "abandon"
    : confirmAction;

  const maxPly = Math.max(0, reviewPositionsCount - 1);

  return (
    <section className="unified-game-app">
      <div className="moves-bar-compact">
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
      </div>

      {isReviewMode && (activeAnnotation || activeTheory) ? (
        <div className="unified-review-info">
          {activeAnnotation && (
            <span
              className="unified-review-badge"
              style={{ color: activeAnnotation.color, background: activeAnnotation.bg }}
            >
              {activeAnnotation.symbol} {activeAnnotation.label}
            </span>
          )}
          {activeTheory?.summary && <span>{activeTheory.summary}</span>}
        </div>
      ) : (
        <div className="unified-game-meta">{metaLine}</div>
      )}

      <div className="player-banner">
        <div className="player-info" style={{ gap: 8 }}>
          <span title="Attackers" style={{ fontSize: 16, lineHeight: 1, width: 20, textAlign: "center" }}>⚔</span>
          <div style={{ width: 32, height: 32, borderRadius: 6, overflow: "hidden", background: "#292524", border: "1px solid #44403c", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 14, fontWeight: 600, color: "#d6d3d1" }}>
            {attAvatarUrl ? (
              <img src={apiUrl(attAvatarUrl)} alt={attLabel} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              attLabel.slice(0, 1).toUpperCase()
            )}
          </div>
          <span className="player-name">{attLabel}</span>
          {displayState?.sideToMove === "attackers" && <span className="turn-badge">TO MOVE</span>}
        </div>
        <div className={`clock${displayState?.sideToMove === "attackers" && !isGameEnded ? " active-clock" : ""}`}>
          {formatClock(attackersTime, config.timeSec === 0)}
        </div>
      </div>

      <div className="unified-board-slot">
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
      </div>

      <div className="player-banner">
        <div className="player-info" style={{ gap: 8 }}>
          <span title="Defenders" style={{ fontSize: 16, lineHeight: 1, width: 20, textAlign: "center" }}>🛡</span>
          <div style={{ width: 32, height: 32, borderRadius: 6, overflow: "hidden", background: "#292524", border: "1px solid #44403c", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 14, fontWeight: 600, color: "#d6d3d1" }}>
            {defAvatarUrl ? (
              <img src={apiUrl(defAvatarUrl)} alt={defLabel} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              defLabel.slice(0, 1).toUpperCase()
            )}
          </div>
          <span className="player-name">{defLabel}</span>
          {displayState?.sideToMove === "defenders" && <span className="turn-badge">TO MOVE</span>}
        </div>
        <div className={`clock${displayState?.sideToMove === "defenders" && !isGameEnded ? " active-clock" : ""}`}>
          {formatClock(defendersTime, config.timeSec === 0)}
        </div>
      </div>

      {isReviewMode ? (
        <div className="unified-review-controls">
          <div className="unified-review-nav">
            <button
              type="button"
              className="btn"
              disabled={reviewPly <= 0}
              onClick={() => onSelectPly(0)}
              aria-label="First move"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="6" y1="5" x2="6" y2="19" />
                <polyline points="18 18 11 12 18 6" />
              </svg>
            </button>
            <button
              type="button"
              className="btn"
              disabled={reviewPly <= 0}
              onClick={() => onSelectPly(Math.max(0, reviewPly - 1))}
              aria-label="Previous move"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              className="btn"
              disabled={reviewPly >= maxPly}
              onClick={() => onSelectPly(Math.min(maxPly, reviewPly + 1))}
              aria-label="Next move"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
            <button
              type="button"
              className="btn"
              disabled={reviewPly >= maxPly}
              onClick={() => onSelectPly(maxPly)}
              aria-label="Last move"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 18 13 12 6 6" />
                <line x1="18" y1="5" x2="18" y2="19" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary unified-review-finish"
            onClick={() => {
              onExitReview();
              onCancelMatchmaking();
              onSetLoadingText(null);
              onSetScreen("setup");
            }}
          >
            Finish Review
          </button>
        </div>
      ) : (
        <div className="unified-game-actions">
          <button
            type="button"
            className="btn"
            disabled={isGameEnded}
            onClick={() => onSetConfirmAction("draw")}
          >
            Offer draw
          </button>
          <button
            type="button"
            className="btn"
            disabled={isGameEnded}
            onClick={() => onSetConfirmAction("resign")}
          >
            Resign
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (isGameEnded) {
                onCancelMatchmaking();
                onSetLoadingText(null);
                onSetScreen("setup");
              } else {
                setConfirmAbandon(true);
              }
            }}
          >
            {isGameEnded ? "Setup" : "Abandon"}
          </button>
        </div>
      )}

      <ConfirmModal
        visible={activeModal !== null}
        title={
          activeModal === "resign"
            ? "Resign game?"
            : activeModal === "draw"
              ? "Offer a draw?"
              : "Abandon game?"
        }
        message={
          activeModal === "resign"
            ? "Are you sure you want to resign? This counts as a loss."
            : activeModal === "draw"
              ? "Are you sure you want to offer a draw to your opponent?"
              : "Are you sure you want to abandon this game and return to setup?"
        }
        confirmLabel={
          activeModal === "resign"
            ? "Resign"
            : activeModal === "draw"
              ? "Offer Draw"
              : "Abandon"
        }
        onCancel={() => {
          setConfirmAbandon(false);
          onSetConfirmAction(null);
        }}
        onConfirm={() => {
          if (activeModal === "abandon") {
            setConfirmAbandon(false);
            if (!isGameEnded && isOnline) onResignOnline();
            onCancelMatchmaking();
            onSetLoadingText(null);
            onSetScreen("setup");
            return;
          }
          if (activeModal === "resign") {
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
          if (activeModal === "draw") {
            onSetBotPaused(true);
            onSetGameOver({ title: "Draw!", subtitle: "Draw by agreement.", showModal: true });
            onPersistFinishedGame("Draw!", "Draw by agreement.");
          }
          onSetConfirmAction(null);
        }}
      />
    </section>
  );
}
