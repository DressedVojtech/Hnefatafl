import type { CustomRules } from "../types/game";

interface Props {
  value: CustomRules;
  onChange: (next: CustomRules) => void;
}

export function CustomRulesForm({ value, onChange }: Props) {
  const toggle = (key: keyof Omit<CustomRules, "boardSize">) =>
    onChange({ ...value, [key]: !value[key] });

  return (
    <div
      style={{
        background: "#211f1d",
        border: "1px solid #3c3934",
        borderRadius: 6,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        fontSize: 13
      }}
    >
      <label className="field">
        <span>Board Size</span>
        <select
          value={value.boardSize}
          onChange={(e) =>
            onChange({ ...value, boardSize: Number(e.target.value) as 7 | 9 | 11 })
          }
        >
          <option value={7}>7×7 (Brandubh layout)</option>
          <option value={9}>9×9 (Tablut layout)</option>
          <option value={11}>11×11 (Standard layout)</option>
        </select>
      </label>

      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.kingCanEscapeToCorners}
          onChange={() => toggle("kingCanEscapeToCorners")}
        />
        <span>King escapes to corners only (uncheck = any edge)</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.fourSideKingCapture}
          onChange={() => toggle("fourSideKingCapture")}
        />
        <span>4-side King capture (uncheck = 2-side outside throne)</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.kingCanAssistCapture}
          onChange={() => toggle("kingCanAssistCapture")}
        />
        <span>King can assist in capturing</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.hostileThrone}
          onChange={() => toggle("hostileThrone")}
        />
        <span>Empty throne is hostile to regular pieces</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.throneHostileToKing}
          onChange={() => toggle("throneHostileToKing")}
        />
        <span>Empty throne is hostile to the King</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.shieldWallCaptures}
          onChange={() => toggle("shieldWallCaptures")}
        />
        <span>Shield Wall captures (edge)</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={value.exitFortWins}
          onChange={() => toggle("exitFortWins")}
        />
        <span>Exit Fort wins (sealed pocket on edge)</span>
      </label>
    </div>
  );
}
