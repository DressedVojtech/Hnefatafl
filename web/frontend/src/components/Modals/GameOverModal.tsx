interface Props {
  visible: boolean;
  title: string;
  subtitle: string;
  onReview: () => void;
  onNewGame: () => void;
  onClose: () => void;
}

export function GameOverModal({
  visible,
  title,
  subtitle,
  onReview,
  onNewGame,
  onClose
}: Props) {
  if (!visible) return null;
  return (
    <div className="modal-overlay">
      <div className="modal-card">
        <h2>{title}</h2>
        <p>{subtitle}</p>
        <div className="modal-actions">
          <button className="btn btn-primary btn-large" onClick={onReview}>
            Game Review
          </button>
          <div className="btn-row">
            <button className="btn" onClick={onNewGame}>
              New Game
            </button>
            <button className="btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
