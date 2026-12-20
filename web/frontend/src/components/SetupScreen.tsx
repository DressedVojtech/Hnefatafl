import { useState } from "react";
import { RULES_INFO } from "../data/rulesInfo";
import type { CustomRules, GameConfig, GameMode, RuleVariant } from "../types/game";
import { CustomRulesForm } from "./CustomRulesForm";

interface Props {
  onStart: (config: GameConfig) => void;
}

const DEFAULT_CUSTOM: CustomRules = {
  boardSize: 11,
  kingCanEscapeToCorners: true,
  fourSideKingCapture: true,
  kingCanAssistCapture: true,
  hostileThrone: true,
  throneHostileToKing: true,
  shieldWallCaptures: false,
  exitFortWins: false
};

export function SetupScreen({ onStart }: Props) {
  const [mode, setMode] = useState<GameMode>("human-vs-bot-def");
  const [rules, setRules] = useState<RuleVariant>("copenhagen");
  const [timeSec, setTimeSec] = useState(300);
  const [depth, setDepth] = useState(4);
  const [noise, setNoise] = useState(15);
  const [customRules, setCustomRules] = useState<CustomRules>(DEFAULT_CUSTOM);

  const previewTitle =
    rules === "custom"
      ? `Custom Rules (${customRules.boardSize}×${customRules.boardSize})`
      : RULES_INFO[rules].title;

  const previewBullets =
    rules === "custom"
      ? [
          `Board size: ${customRules.boardSize}×${customRules.boardSize}.`,
          customRules.kingCanEscapeToCorners
            ? "Defenders win when the King reaches any corner."
            : "Defenders win when the King reaches ANY edge square.",
          customRules.fourSideKingCapture
            ? "King is captured on all 4 orthogonal sides."
            : "King is captured on 2 sides outside the throne area (4 on/next to throne).",
          customRules.kingCanAssistCapture
            ? "King may assist in capturing attackers."
            : "King is unarmed and cannot assist in capturing.",
          customRules.hostileThrone
            ? "Empty throne is hostile to regular pieces."
            : "Empty throne is neutral to regular pieces.",
          customRules.throneHostileToKing
            ? "Empty throne is hostile to the King."
            : "Empty throne is neutral to the King.",
          ...(customRules.shieldWallCaptures ? ["Shield Wall edge captures are enabled."] : []),
          ...(customRules.exitFortWins ? ["Exit Fort wins are enabled."] : [])
        ]
      : RULES_INFO[rules].bullets;

  return (
    <section className="setup-screen">
      <div className="setup-card">
        <div className="setup-header">
          <h1>Hnefatafl</h1>
          <p>Configure your match before starting</p>
        </div>

        <div className="setup-grid">
          <div className="setup-form">
            <label className="field">
              <span>Game Mode</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as GameMode)}>
                <option value="human-vs-bot-def">Play as Attackers (Black) vs Bot</option>
                <option value="human-vs-bot-att">Play as Defenders (White) vs Bot</option>
                <option value="bot-vs-bot">Bot vs Bot</option>
                <option value="human-vs-human">Local 2 Players</option>
                <option value="online-random">Play Online (Random Opponent)</option>
              </select>
            </label>

            <label className="field">
              <span>Rule Variant</span>
              <select value={rules} onChange={(e) => setRules(e.target.value as RuleVariant)}>
                <option value="copenhagen">Copenhagen (11×11)</option>
                <option value="fetlar">Fetlar (11×11)</option>
                <option value="edge_escape">Edge Escape (11×11)</option>
                <option value="tawlbwrdd">Tawlbwrdd (11×11)</option>
                <option value="tablut">Tablut (9×9)</option>
                <option value="ashton_tablut">Ashton Tablut (9×9)</option>
                <option value="brandubh">Brandubh (7×7)</option>
                <option value="custom">Custom Rules</option>
              </select>
            </label>

            {rules === "custom" && (
              <CustomRulesForm value={customRules} onChange={setCustomRules} />
            )}

            <label className="field">
              <span>Time Control</span>
              <select value={timeSec} onChange={(e) => setTimeSec(Number(e.target.value))}>
                <option value={0}>Unlimited</option>
                <option value={180}>3 min</option>
                <option value={300}>5 min</option>
                <option value={600}>10 min</option>
              </select>
            </label>

            <label className="field">
              <span>Bot Depth</span>
              <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                <option value={2}>Depth 2 (Fast)</option>
                <option value={3}>Depth 3 (Balanced)</option>
                <option value={4}>Depth 4 (Strong)</option>
                <option value={5}>Depth 5 (Very Deep)</option>
              </select>
            </label>

            <label className="field">
              <span>Bot Style / ELO (Randomness)</span>
              <select value={noise} onChange={(e) => setNoise(Number(e.target.value))}>
                <option value={0}>Pure Best (No Noise)</option>
                <option value={15}>Slight Variety (~1800)</option>
                <option value={60}>Club Player (~1400)</option>
                <option value={140}>Casual (~1100)</option>
                <option value={280}>Chaotic (~800)</option>
              </select>
            </label>

            <button
              className="btn btn-primary btn-large"
              onClick={() =>
                onStart({
                  mode,
                  rules,
                  timeSec,
                  depth,
                  noise,
                  customRules: rules === "custom" ? customRules : null
                })
              }
            >
              Start Game
            </button>
          </div>

          <div className="rules-preview">
            <h2>{previewTitle}</h2>
            <ul>
              {previewBullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
