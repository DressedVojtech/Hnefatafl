import { ReviewControls } from "./ReviewControls";

interface Props {
  variantTitle: string;
  matchSubtitle: string;
  statusText: string;
  pvText: string;
  reviewBadge: { text: string; cls: string } | null;
  movesCount: number;
  activePly: number;
  isReviewMode: boolean;
  isGameEnded: boolean;
  isBotVsBot: boolean;
  isCasual: boolean;
  botPaused: boolean;
  onAbandon: () => void;
  onReview: () => void;
  onExitReview: () => void;
  onExportPgn: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onToggleBot: () => void;
  onOfferTakeback: () => void;
  onRematch: () => void;
  onJumpPly: (ply: number) => void;
}

export function Sidebar(p: Props) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div>
          <h1 style={{ textTransform: "capitalize" }}>{p.variantTitle}</h1>
          <span className="variant-tag">{p.matchSubtitle}</span>
        </div>
        <button className="btn btn-small" onClick={p.onAbandon}>
          {p.isGameEnded ? "Setup" : "Abandon"}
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
        <ReviewControls ply={p.activePly} total={p.movesCount} onJump={p.onJumpPly} />
      )}

      <div className="controls" style={{ marginTop: "auto" }}>
        <div className="btn-row">
          {p.isGameEnded && !p.isReviewMode && (
            <button className="btn btn-primary" onClick={p.onRematch}>
              Rematch
            </button>
          )}
          {p.isGameEnded && !p.isReviewMode && (
            <button className="btn" onClick={p.onReview}>
              Game Review
            </button>
          )}
        </div>

        <div className="btn-row">
          {p.isReviewMode && (
            <button className="btn" onClick={p.onExportPgn}>
              Export PGN
            </button>
          )}
        </div>

        {!p.isReviewMode && !p.isGameEnded && (
          <>
            <div className="btn-row">
              <button className="btn" onClick={p.onOfferDraw}>
                Offer Draw
              </button>
              <button className="btn" onClick={p.onResign}>
                Resign
              </button>
            </div>
            <div className="btn-row">
              {p.isBotVsBot && (
                <button className="btn" onClick={p.onToggleBot}>
                  {p.botPaused ? "Resume Bot" : "Pause Bot"}
                </button>
              )}
              {p.isCasual && p.movesCount > 0 && (
                <button className="btn" onClick={p.onOfferTakeback}>
                  Offer Takeback
                </button>
              )}
            </div>
          </>
        )}

        {p.isReviewMode && (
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
