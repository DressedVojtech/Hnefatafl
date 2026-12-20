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
type SideChoice = "attackers" | "defenders" | "random";

export function SetupScreen({ isLoggedIn, onStart }: Props) {
  const [category, setCategory] = useState<Category>("home");
  const [botSide, setBotSide] = useState<SideChoice>("random");
  const [rules, setRules] = useState<RuleVariant>("copenhagen");
  const [timeSec, setTimeSec] = useState(300);
  const [depth, setDepth] = useState(4);
  const [noise, setNoise] = useState(15);
  const [rated, setRated] = useState(false);
  const [customRules, setCustomRules] = useState<CustomRules>(DEFAULT_CUSTOM);

  const previewTitle =
    rules === "custom"
      ? `Custom Rules (${customRules.boardSize}x${customRules.boardSize})`
      : RULES_INFO[rules].title;

  const previewBullets =
    rules === "custom"
      ? [
          `Board size: ${customRules.boardSize}x${customRules.boardSize}.`,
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
    if (category === "online") {
      mode = "online-random";
    } else if (category === "bot") {
      const resolvedSide =
        botSide === "random" ? (Math.random() < 0.5 ? "attackers" : "defenders") : botSide;
      mode = resolvedSide === "attackers" ? "human-vs-bot-def" : "human-vs-bot-att";
    } else if (category === "local") {
      mode = "human-vs-human";
    } else if (category === "bvb") {
      mode = "bot-vs-bot";
    }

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
        <div className="setup-card setup-card-home">
          <div className="setup-header">
            <h1>Choose Game Mode</h1>
            <p>Select how you want to play Hnefatafl</p>
          </div>
          <div className="mode-grid">
            <button
              className="btn btn-large mode-card-btn"
              onClick={() => setCategory("online")}
            >
              <strong style={{ color: "#a3e635" }}>Play Online</strong>
              <span>Casual or Rated ELO matchmaking</span>
            </button>
            <button
              className="btn btn-large mode-card-btn"
              onClick={() => setCategory("bot")}
            >
              <strong>Play vs Bot</strong>
              <span>Choose side, depth & strength</span>
            </button>
            <button
              className="btn btn-large mode-card-btn"
              onClick={() => setCategory("local")}
            >
              <strong>Local 2 Players</strong>
              <span>Pass-and-play on one device</span>
            </button>
            <button
              className="btn btn-large mode-card-btn"
              onClick={() => setCategory("bvb")}
            >
              <strong>Bot vs Bot</strong>
              <span>Watch two engines battle</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="setup-screen">
      <div className="setup-card">
        <div className="setup-header setup-header-row">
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
            Back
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
                    Attackers
                  </button>
                  <button
                    type="button"
                    className={`btn ${botSide === "random" ? "btn-primary" : ""}`}
                    onClick={() => setBotSide("random")}
                  >
                    Random
                  </button>
                  <button
                    type="button"
                    className={`btn ${botSide === "defenders" ? "btn-primary" : ""}`}
                    onClick={() => setBotSide("defenders")}
                  >
                    Defenders
                  </button>
                </div>
              </div>
            )}

            <label className="field">
              <span>Rule Variant</span>
              <select value={rules} onChange={(e) => setRules(e.target.value as RuleVariant)}>
                <option value="copenhagen">Copenhagen (11x11)</option>
                <option value="fetlar">Fetlar (11x11)</option>
                <option value="edge_escape">Edge Escape (11x11)</option>
                <option value="tawlbwrdd">Tawlbwrdd (11x11)</option>
                <option value="tablut">Tablut (9x9)</option>
                <option value="ashton_tablut">Ashton Tablut (9x9)</option>
                <option value="brandubh">Brandubh (7x7)</option>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
              <button
                className="btn btn-primary"
                style={{ padding: "12px 18px", fontSize: 15, fontWeight: 600, flex: "none", height: "auto" }}
                onClick={handleLaunch}
              >
                {category === "online" ? "Find Opponent" : "Start Game"}
              </button>
              {category === "online" && (
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "10px 18px", fontSize: 14, flex: "none", height: "auto" }}
                  onClick={() => {
                    if (!isLoggedIn) {
                      alert("Sign in first to play with a friend.");
                      return;
                    }
                    alert("Open your Profile (click your name in the top bar) to challenge a friend from your friends list.");
                  }}
                >
                  Play with Friend
                </button>
              )}
            </div>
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
