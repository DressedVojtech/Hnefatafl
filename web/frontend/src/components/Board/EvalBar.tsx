interface Props {
  score: number;
  visible: boolean;
}

export function EvalBar({ score, visible }: Props) {
  if (!visible) return null;
  const clamped = Math.max(-1000, Math.min(1000, score));
  const pct = 50 + (clamped / 1000) * 45;
  const units = (score / 100).toFixed(1);
  const label = score > 0 ? `+${units}` : units;

  return (
    <div className="eval-bar-container" title="Evaluation (White = Defenders, Dark = Attackers)">
      <div className="eval-bar-fill" style={{ height: `${pct}%` }} />
      <span className="eval-bar-label">{label}</span>
    </div>
  );
}
