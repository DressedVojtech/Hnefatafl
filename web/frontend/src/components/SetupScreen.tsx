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

function eloToBotParams(elo: number): { depth: number; noise: number; label: string } {
  if (elo <= 600) return { depth: 2, noise: 350, label: "Beginner" };
  if (elo <= 800) return { depth: 2, noise: 240, label: "Novice" };
  if (elo <= 1000) return { depth: 2, noise: 160, label: "Casual" };
  if (elo <= 1200) return { depth: 3, noise: 110, label: "Intermediate" };
  if (elo <= 1400) return { depth: 3, noise: 60, label: "Club Player" };
  if (elo <= 1600) return { depth: 4, noise: 35, label: "Strong Club" };
  if (elo <= 1800) return { depth: 4, noise: 15, label: "Expert" };
  if (elo <= 2000) return { depth: 4, noise: 5, label: "Master" };
  return { depth: 5, noise: 0, label: "Max Engine" };
}

export function SetupScreen({ isLoggedIn, onStart }: Props) {
  const [category, setCategory] = useState<Category>("home");
  const [botSide, setBotSide] = useState<SideChoice>("random");
  const [rules, setRules] = useState<RuleVariant>("copenhagen");
  const [timeSec, setTimeSec] = useState(300);
  const [botElo, setBotElo] = useState(1400);
  const { depth, noise, label: botLabel } = eloToBotParams(botElo);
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
              <label className="field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Opponent Strength (ELO)</span>
                  <strong style={{ color: "#a3e635" }}>
                    ~{botElo} ({botLabel})
                  </strong>
                </div>
                <input
                  type="range"
                  min={400}
                  max={2200}
                  step={100}
                  value={botElo}
                  onChange={(e) => setBotElo(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#a3e635", cursor: "pointer" }}
                />
                <small style={{ color: "#9ca3af", fontSize: 12 }}>
                  Depth {depth} · Noise {noise}
                </small>
              </label>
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
