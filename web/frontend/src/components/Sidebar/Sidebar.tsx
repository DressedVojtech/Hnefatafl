import { MovesList } from "./MovesList";
import { ReviewControls } from "./ReviewControls";

interface Props {
  variantLabel: string;
  statusText: string;
  pvText: string;
  reviewBadge: { text: string; cls: string } | null;
  moves: string[];
  activePly: number;
  isReviewMode: boolean;
  isGameEnded: boolean;
  isBotVsBot: boolean;
  botPaused: boolean;
  onSetup: () => void;
  onReview: () => void;
  onExitReview: () => void;
  onExportPgn: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onToggleBot: () => void;
  onUndo: () => void;
  onReset: () => void;
  onJumpPly: (ply: number) => void;
}

export function Sidebar(p: Props) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div>
          <h1>Hnefatafl</h1>
          <span className="variant-tag">{p.variantLabel}</span>
        </div>
        <button className="btn btn-small" onClick={p.onSetup}>
          Setup
        </button>
      </div>

      <div className="engine-box">
        <div className="engine-stats">{p.statusText}</div>
        {p.isReviewMode && p.pvText && <div className="engine-pv">{p.pvText}</div>}
        {p.isReviewMode && p.reviewBadge && (
          <div className={`review-badge ${p.reviewBadge.cls}`}>{p.reviewBadge.text}</div>
        )}
      </div>

      {p.isReviewMode && (
        <ReviewControls ply={p.activePly} total={p.moves.length} onJump={p.onJumpPly} />
      )}

      <MovesList
        moves={p.moves}
        activePly={p.activePly}
        isReviewMode={p.isReviewMode}
        onSelectPly={p.onJumpPly}
      />

      <div className="controls">
        <div className="btn-row">
          {p.isGameEnded && !p.isReviewMode && (
            <button className="btn btn-primary" onClick={p.onReview}>
              Game Review
            </button>
          )}
          <button className="btn" onClick={p.onExportPgn}>
            Export PGN
          </button>
        </div>

        {!p.isReviewMode && !p.isGameEnded && (
          <div className="btn-row">
            <button className="btn" onClick={p.onOfferDraw}>
              Offer Draw
            </button>
            <button className="btn" onClick={p.onResign}>
              Resign
            </button>
          </div>
        )}

        {!p.isReviewMode ? (
          <div className="btn-row">
            {p.isBotVsBot && (
              <button className="btn" onClick={p.onToggleBot}>
                {p.botPaused ? "Resume Bot" : "Pause Bot"}
              </button>
            )}
            <button className="btn" onClick={p.onUndo}>
              Undo
            </button>
            <button className="btn" onClick={p.onReset}>
              New Game
            </button>
          </div>
        ) : (
          <div className="btn-row">
            <button className="btn" onClick={p.onExitReview}>
              Back to Board
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
