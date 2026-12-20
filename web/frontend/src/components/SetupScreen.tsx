import { useState } from "react";
import { RULES_INFO } from "../data/rulesInfo";
import type { CustomRules, GameConfig, GameMode, RuleVariant } from "../types/game";
import { CustomRulesForm } from "./CustomRulesForm";

interface Props {
  isLoggedIn: boolean;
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

type Category = "home" | "online" | "bot" | "local" | "bvb";

export function SetupScreen({ isLoggedIn, onStart }: Props) {
  const [category, setCategory] = useState<Category>("home");
  const [botSide, setBotSide] = useState<"attackers" | "defenders">("attackers");
  const [rules, setRules] = useState<RuleVariant>("copenhagen");
  const [timeSec, setTimeSec] = useState(300);
  const [depth, setDepth] = useState(4);
  const [noise, setNoise] = useState(15);
  const [rated, setRated] = useState(false);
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
            : "King is captured on 2 sides outside the throne area.",
          customRules.kingCanAssistCapture
            ? "King may assist in capturing attackers."
            : "King is unarmed and cannot assist in capturing."
        ]
      : RULES_INFO[rules].bullets;

  const handleLaunch = () => {
    let mode: GameMode = "human-vs-bot-def";
    if (category === "online") mode = "online-random";
    else if (category === "bot") mode = botSide === "attackers" ? "human-vs-bot-def" : "human-vs-bot-att";
    else if (category === "local") mode = "human-vs-human";
    else if (category === "bvb") mode = "bot-vs-bot";

    onStart({
      mode,
      rules,
      timeSec,
      depth,
      noise,
      rated: category === "online" ? rated : false,
      customRules: rules === "custom" ? customRules : null
    });
  };

  if (category === "home") {
    return (
      <section className="setup-screen">
        <div className="setup-card" style={{ maxWidth: 680 }}>
          <div className="setup-header">
            <h1>Choose Game Mode</h1>
            <p>Select how you want to play Hnefatafl</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 12 }}>
            <button
              className="btn btn-large"
              style={{ padding: "22px 16px", textAlign: "left", display: "flex", flexDirection: "column", gap: 4, background: "#2a2825", border: "1px solid #3f3c37" }}
              onClick={() => setCategory("online")}
            >
              <strong style={{ fontSize: 16, color: "#a3e635" }}>⚔ Play Online</strong>
              <span style={{ fontSize: 12, color: "#a8a29e" }}>Casual or Rated ELO matchmaking</span>
            </button>
            <button
              className="btn btn-large"
              style={{ padding: "22px 16px", textAlign: "left", display: "flex", flexDirection: "column", gap: 4, background: "#2a2825", border: "1px solid #3f3c37" }}
              onClick={() => setCategory("bot")}
            >
              <strong style={{ fontSize: 16, color: "#e6e2dc" }}>🤖 Play vs Bot</strong>
              <span style={{ fontSize: 12, color: "#a8a29e" }}>Choose side, depth & strength</span>
            </button>
            <button
              className="btn btn-large"
              style={{ padding: "22px 16px", textAlign: "left", display: "flex", flexDirection: "column", gap: 4, background: "#2a2825", border: "1px solid #3f3c37" }}
              onClick={() => setCategory("local")}
            >
              <strong style={{ fontSize: 16, color: "#e6e2dc" }}>👥 Local 2 Players</strong>
              <span style={{ fontSize: 12, color: "#a8a29e" }}>Pass-and-play on one device</span>
            </button>
            <button
              className="btn btn-large"
              style={{ padding: "22px 16px", textAlign: "left", display: "flex", flexDirection: "column", gap: 4, background: "#2a2825", border: "1px solid #3f3c37" }}
              onClick={() => setCategory("bvb")}
            >
              <strong style={{ fontSize: 16, color: "#e6e2dc" }}>🔬 Bot vs Bot</strong>
              <span style={{ fontSize: 12, color: "#a8a29e" }}>Watch two engines battle</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="setup-screen">
      <div className="setup-card">
        <div className="setup-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h1>
              {category === "online"
                ? "Play Online"
                : category === "bot"
                  ? "Play vs Bot"
                  : category === "local"
                    ? "Local 2 Players"
                    : "Bot vs Bot"}
            </h1>
            <p>Configure your match before starting</p>
          </div>
          <button className="btn btn-small" onClick={() => setCategory("home")}>
            ← Back
          </button>
        </div>

        <div className="setup-grid">
          <div className="setup-form">
            {category === "online" && (
              <div className="field">
                <span>Match Type</span>
                <div className="btn-row">
                  <button
                    type="button"
                    className={`btn ${!rated ? "btn-primary" : ""}`}
                    onClick={() => setRated(false)}
                  >
                    Casual
                  </button>
                  <button
                    type="button"
                    className={`btn ${rated ? "btn-primary" : ""}`}
                    onClick={() => {
                      if (!isLoggedIn) {
                        alert("Sign in first to play Rated matches.");
                        return;
                      }
                      setRated(true);
                    }}
                  >
                    Rated (ELO)
                  </button>
                </div>
              </div>
            )}

            {category === "bot" && (
              <div className="field">
                <span>Choose Your Side</span>
                <div className="btn-row">
                  <button
                    type="button"
                    className={`btn ${botSide === "attackers" ? "btn-primary" : ""}`}
                    onClick={() => setBotSide("attackers")}
                  >
                    ⚔ Attackers
                  </button>
                  <button
                    type="button"
                    className={`btn ${botSide === "defenders" ? "btn-primary" : ""}`}
                    onClick={() => setBotSide("defenders")}
                  >
                    🛡 Defenders
                  </button>
                </div>
              </div>
            )}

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
                {category !== "online" && <option value="custom">Custom Rules</option>}
              </select>
            </label>

            {rules === "custom" && category !== "online" && (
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

            {(category === "bot" || category === "bvb") && (
              <>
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
              </>
            )}

            <button className="btn btn-primary btn-large" onClick={handleLaunch}>
              {category === "online" ? "Find Opponent" : "Start Game"}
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
