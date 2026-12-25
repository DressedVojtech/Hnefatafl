import { useEffect, useState } from "react";
import {
  TIME_CATEGORIES,
  TIME_PRESETS,
  categorizeTimeControl,
  formatTimeControl,
} from "../../utils/timeControl";

interface Props {
  open: boolean;
  timeSec: number;
  incrementSec: number;
  onSelect: (timeSec: number, incrementSec: number) => void;
  onClose: () => void;
}

export function TimeControlModal({ open, timeSec, incrementSec, onSelect, onClose }: Props) {
  const [customMin, setCustomMin] = useState(String(timeSec > 0 ? Math.round(timeSec / 60) : 5));
  const [customInc, setCustomInc] = useState(String(incrementSec || 0));

  useEffect(() => {
    if (open) {
      setCustomMin(String(timeSec > 0 ? Math.round(timeSec / 60) : 5));
      setCustomInc(String(incrementSec || 0));
    }
  }, [open, timeSec, incrementSec]);

  if (!open) return null;

  const parsedMin = Math.max(0, Number(customMin) || 0);
  const parsedInc = Math.max(0, Math.floor(Number(customInc) || 0));
  const previewSec = Math.round(parsedMin * 60);
  const previewCategory = categorizeTimeControl(previewSec, parsedInc);

  const handleApplyCustom = () => {
    onSelect(previewSec, parsedInc);
    onClose();
  };

  return (
    <div
      className="tc-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Select Time Control"
    >
      <style>{`
        .tc-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.72);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 16px;
        }
        .tc-modal-panel {
          background: #1c1917;
          border: 1px solid #3c3934;
          border-radius: 14px;
          width: 100%;
          max-width: 520px;
          max-height: 90dvh;
          overflow-y: auto;
          padding: 20px;
          color: #e7e5e4;
          box-sizing: border-box;
        }
        @media (max-width: 767px) {
          .tc-modal-backdrop {
            padding: 0;
            align-items: stretch;
          }
          .tc-modal-panel {
            max-width: none;
            max-height: none;
            height: 100dvh;
            border-radius: 0;
            border: none;
            padding: 20px 16px 32px;
          }
        }
      `}</style>

      <div className="tc-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 16,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#f5f5f4" }}>
            Time Control
          </h2>
          <button type="button" className="btn btn-small" onClick={onClose}>
            Close
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {TIME_CATEGORIES.map((cat) => {
            const presets = TIME_PRESETS.filter((p) => p.category === cat);
            return (
              <div key={cat}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: 0.8,
                    textTransform: "uppercase",
                    color: "#a8a29e",
                    marginBottom: 8,
                  }}
                >
                  {cat}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8 }}>
                  {presets.map((preset) => {
                    const active =
                      preset.timeSec === timeSec && preset.incrementSec === incrementSec;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          onSelect(preset.timeSec, preset.incrementSec);
                          onClose();
                        }}
                        style={{
                          padding: "10px 8px",
                          borderRadius: 8,
                          border: active ? "1px solid #a3e635" : "1px solid #3c3934",
                          background: active ? "rgba(163, 230, 53, 0.16)" : "#262320",
                          color: active ? "#d9f99d" : "#e7e5e4",
                          fontSize: 14,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Custom section */}
          <div
            style={{
              borderTop: "1px solid #3c3934",
              paddingTop: 14,
              marginTop: 4,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: 0.8,
                  textTransform: "uppercase",
                  color: "#a8a29e",
                }}
              >
                Custom
              </span>
              <span style={{ fontSize: 12, color: "#a3e635", fontWeight: 600 }}>
                {previewCategory} · {formatTimeControl(previewSec, parsedInc)}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#a8a29e" }}>
                Minutes (0 = Unlimited)
                <input
                  type="number"
                  min={0}
                  max={600}
                  step="1"
                  value={customMin}
                  onChange={(e) => setCustomMin(e.target.value)}
                  style={{
                    padding: "9px 10px",
                    borderRadius: 8,
                    border: "1px solid #3c3934",
                    background: "#191715",
                    color: "#f5f5f4",
                    fontSize: 14,
                  }}
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#a8a29e" }}>
                Increment (sec)
                <input
                  type="number"
                  min={0}
                  max={180}
                  step="1"
                  value={customInc}
                  onChange={(e) => setCustomInc(e.target.value)}
                  style={{
                    padding: "9px 10px",
                    borderRadius: 8,
                    border: "1px solid #3c3934",
                    background: "#191715",
                    color: "#f5f5f4",
                    fontSize: 14,
                  }}
                />
              </label>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleApplyCustom}
              style={{ width: "100%", padding: "11px 14px", fontSize: 14, fontWeight: 600 }}
            >
              Use Custom Time
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
