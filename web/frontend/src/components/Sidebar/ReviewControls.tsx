interface Props {
  ply: number;
  total: number;
  onJump: (ply: number) => void;
}

export function ReviewControls({ ply, total, onJump }: Props) {
  return (
    <div className="review-controls">
      <button className="btn btn-small" onClick={() => onJump(0)} title="Start">
        {"|<"}
      </button>
      <button className="btn btn-small" onClick={() => onJump(ply - 1)} title="Previous">
        {"<"}
      </button>
      <span className="review-counter">
        {ply} / {total}
      </span>
      <button className="btn btn-small" onClick={() => onJump(ply + 1)} title="Next">
        {">"}
      </button>
      <button className="btn btn-small" onClick={() => onJump(total)} title="End">
        {">|"}
      </button>
    </div>
  );
}
