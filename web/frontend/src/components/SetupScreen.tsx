import { useEffect, useState } from "react";
import { RULES_INFO } from "../data/rulesInfo";
import type { CustomRules, GameConfig, GameMode, RuleVariant } from "../types/game";
import type { PlaySub } from "./AppSidebar";
import { CustomRulesForm } from "./CustomRulesForm";

interface Props {
  category: PlaySub;
  isLoggedIn: boolean;
  onStart: (config: GameConfig) => void;  onCreateFriendInvite?: (opts: { config: GameConfig; side: SideChoice }) => void;
  friendInviteUrl?: string | null;
  friendWaiting?: boolean;
  onChallengeFriend?: (opts: { friendId: number; rules: RuleVariant; timeSec: number; rated: boolean }) => void;
  friendStatusMsg?: string | null;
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

export function SetupScreen({ category, isLoggedIn, onStart, onCreateFriendInvite, friendInviteUrl, friendWaiting, onChallengeFriend, friendStatusMsg }: Props) {
  const [botSide, setBotSide] = useState<SideChoice>("random");
  const [rules, setRules] = useState<RuleVariant>("copenhagen");
  const [timeSec, setTimeSec] = useState(300);
  const [botElo, setBotElo] = useState(1400);
  const { depth, noise, label: botLabel } = eloToBotParams(botElo);
  const [rated, setRated] = useState(false);
  const [customRules, setCustomRules] = useState<CustomRules>(DEFAULT_CUSTOM);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [friends, setFriends] = useState<Array<{ id: number; username: string; elo?: number }>>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<number | "">("");
    const [inviteModalOpen, setInviteModalOpen] = useState(false);

    useEffect(() => {
    if (category !== "friend" || !isLoggedIn) return;
    let active = true;
    fetch("/api/friends", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.friends) return;
        setFriends(data.friends);
        if (data.friends.length > 0) {
          setSelectedFriendId((prev) => (prev === "" ? data.friends[0].id : prev));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [category, isLoggedIn]);

const effectiveRules: RuleVariant =
    category === "online" && rules === "custom" ? "copenhagen" : rules;

  const previewTitle =
    effectiveRules === "custom"
      ? `Custom Rules (${customRules.boardSize}x${customRules.boardSize})`
      : RULES_INFO[effectiveRules].title;

  const previewBullets =
    effectiveRules === "custom"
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
      : RULES_INFO[effectiveRules].bullets;

  const handleLaunch = () => {
    if (category === "friend") {
        const cfg: GameConfig = {
          mode: "friend",
          rules: effectiveRules,
          timeSec,
          depth,
          noise,
          rated: isLoggedIn ? rated : false,
          customRules: effectiveRules === "custom" ? customRules : null,
        };
        onCreateFriendInvite?.({ config: cfg, side: botSide });
        return;
      }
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
      rules: effectiveRules,
      timeSec,
      depth,
      noise,
      rated: category === "online" ? rated : false,
      customRules: effectiveRules === "custom" ? customRules : null
    });
  };

  return (
    <section className="setup-screen">
      <div className="setup-card">
        <div className="setup-header">
            <h1>
              {category === "online"
                ? "Play Online"
                : category === "friend"
                  ? "Play with Friend"
                  : category === "bot"
                    ? "Play vs Bot"
                    : category === "local"
                      ? "Local 2 Players"
                      : "Bot vs Bot"}
            </h1>
          <p>Configure your match before starting</p>
        </div>

        <div className="setup-grid">
          <div className="setup-form">
            {(category === "online" || category === "friend") && (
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

            {(category === "bot" || category === "friend") && (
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
              <select
                value={effectiveRules}
                onChange={(e) => setRules(e.target.value as RuleVariant)}
              >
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

            {effectiveRules === "custom" && category !== "online" && (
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
                {category === "online" ? "Find Opponent" : category === "friend" ? "Create Invite Link" : "Start Game"}
              </button>
              {category === "friend" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <select
                    value={selectedFriendId}
                    onChange={(e) => setSelectedFriendId(e.target.value ? Number(e.target.value) : "")}
                    disabled={!isLoggedIn || friends.length === 0}
                  >
                    {!isLoggedIn && <option value="">Sign in to challenge a friend</option>}
                    {isLoggedIn && friends.length === 0 && <option value="">No friends in list</option>}
                    {friends.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.username}{f.elo ? ` (${f.elo})` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "10px 18px", fontSize: 14, flex: "none", height: "auto" }}
                    onClick={() => {
                      if (!isLoggedIn) {
                        alert("Sign in first to play with a friend.");
                        return;
                      }
                      if (selectedFriendId === "") {
                        alert("Select a friend first.");
                        return;
                      }
                      onChallengeFriend?.({
                        friendId: Number(selectedFriendId),
                        rules: effectiveRules,
                        timeSec,
                        rated,
                      });
                    }}
                  >
                    Play with Friend
                  </button>
                  {friendStatusMsg && (
                    <div style={{ fontSize: 12, color: "#fca5a5" }}>{friendStatusMsg}</div>
                  )}
                </div>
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
    
        {inviteModalOpen && friendInviteUrl && category === "friend" && (
          <div
            className="friend-invite-modal"
            onClick={() => setInviteModalOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0, 0, 0, 0.7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              zIndex: 1000,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 460,
                background: "#262320",
                border: "1px solid #4d7c0f",
                borderRadius: 12,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                gap: 12,
                boxShadow: "0 18px 40px rgba(0, 0, 0, 0.55)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>Invite Friend to Match</h2>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "4px 10px" }}
                  onClick={() => setInviteModalOpen(false)}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: "#a8a29e" }}>
                {friendWaiting
                  ? "Copy this link and send it to your friend. The game starts automatically for both of you as soon as they open it."
                  : "Friend joined! Starting game..."}
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  readOnly
                  value={friendInviteUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  style={{ flex: 1, minWidth: 0, fontSize: 12, padding: "8px 10px" }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    try {
                      if (navigator.clipboard && window.isSecureContext) {
                        await navigator.clipboard.writeText(friendInviteUrl);
                      } else {
                        const ta = document.createElement("textarea");
                        ta.value = friendInviteUrl;
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand("copy");
                        document.body.removeChild(ta);
                      }
                      setCopiedInvite(true);
                      setTimeout(() => setCopiedInvite(false), 2000);
                    } catch {
                      setCopiedInvite(false);
                    }
                  }}
                >
                  {copiedInvite ? "Copied!" : "Copy Link"}
                </button>
              </div>
            </div>
          </div>
        )}
</section>
  );
}
