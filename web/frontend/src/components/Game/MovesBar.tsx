import type { RefObject } from "react";
import type { MoveAnnotation } from "../../utils/moveClassifier";

interface TheorySummary {
  summary: string;
}

interface MovesBarProps {
  movesBarRef: RefObject<HTMLDivElement | null>;
  moves: string[];
  moveNotations: string[];
  moveAnnotations: (MoveAnnotation | null)[];
  activeAnnotation: MoveAnnotation | null;
  activeTheory: TheorySummary | null;
  isReviewMode: boolean;
  reviewPly: number;
  onSelectPly: (ply: number) => void;
}

export function MovesBar({
  movesBarRef,
  moves,
  moveNotations,
  moveAnnotations,
  activeAnnotation,
  activeTheory,
  isReviewMode,
  reviewPly,
  onSelectPly,
}: MovesBarProps) {
  return (
    <>
      <div
        ref={movesBarRef as unknown as React.Ref<HTMLDivElement>}
        style={{
          display: "flex",
          gap: 8,
          width: 0,
          minWidth: "100%",
          boxSizing: "border-box",
          overflowX: "auto",
          whiteSpace: "nowrap",
          padding: "6px 10px",
          marginBottom: 8,
          background: "#211f1d",
          border: "1px solid #3c3934",
          borderRadius: 6,
          fontSize: 13,
        }}
      >
        {moves.length === 0 ? (
          <span style={{ color: "#78716c" }}>No moves yet</span>
        ) : (
          moveNotations.map((m, idx) => {
            const ann = isReviewMode ? moveAnnotations[idx] : undefined;
            const isActive = (isReviewMode ? reviewPly : moves.length) === idx + 1;
            return (
              <span
                key={idx}
                data-review-ply={idx + 1}
                onClick={() => isReviewMode && onSelectPly(idx + 1)}
                title={
                  ann
                    ? `${ann.label} (${ann.delta >= 0 ? `+${ann.delta}` : ann.delta})${ann.bestMove && ann.grade !== "best" && ann.grade !== "brilliant" ? ` · Best: ${ann.bestMove}` : ""}`
                    : undefined
                }
                style={{
                  cursor: isReviewMode ? "pointer" : "default",
                  padding: "2px 6px",
                  borderRadius: 4,
                  background: isActive ? "#4d7c0f" : "transparent",
                  color: "#e7e5e4",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {idx % 2 === 0 && <span style={{ color: "#a8a29e" }}>{idx / 2 + 1}.</span>}
                <span>{m}</span>
                {ann && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      lineHeight: 1,
                      padding: "2px 4px",
                      borderRadius: 4,
                      color: ann.color,
                      background: ann.bg,
                    }}
                  >
                    {ann.symbol}
                  </span>
                )}
              </span>
            );
          })
        )}
      </div>

      {isReviewMode && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "5px 10px",
            marginBottom: 8,
            background: activeAnnotation ? activeAnnotation.bg : "#191715",
            border: `1px solid ${activeAnnotation ? activeAnnotation.color : "#3c3934"}`,
            borderRadius: 6,
            fontSize: 12.5,
            color: "#e7e5e4",
            minHeight: 28,
            boxSizing: "border-box",
          }}
        >
          {activeAnnotation ? (
            <>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <strong style={{ color: activeAnnotation.color }}>
                  {activeAnnotation.symbol} {activeAnnotation.label}
                </strong>
                <span style={{ color: "#d6d3cd" }}>
                  {moveNotations[reviewPly - 1]} ({activeAnnotation.delta >= 0 ? `+${activeAnnotation.delta}` : activeAnnotation.delta})
                </span>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {activeTheory && <span style={{ color: "#d6d3cd" }}>{activeTheory.summary}</span>}
                {activeAnnotation.bestMove &&
                  activeAnnotation.grade !== "best" &&
                  activeAnnotation.grade !== "brilliant" && (
                    <span style={{ color: "#a8a29e" }}>
                      Best: <strong style={{ color: "#a3e635" }}>{activeAnnotation.bestMove}</strong>
                    </span>
                  )}
              </span>
            </>
          ) : (
            <span style={{ color: "#a8a29e" }}>
              Start position — navigate with ← / → arrows (Home / End) or click a move
            </span>
          )}
        </div>
      )}
    </>
  );
}
