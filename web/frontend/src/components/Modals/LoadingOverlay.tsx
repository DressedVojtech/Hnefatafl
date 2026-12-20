interface Props {
  visible: boolean;
  text: string;
}

export function LoadingOverlay({ visible, text }: Props) {
  if (!visible) return null;
  return (
    <div className="loading-overlay">
      <div className="loading-card">
        <div className="spinner" />
        <p>{text}</p>
      </div>
    </div>
  );
}
