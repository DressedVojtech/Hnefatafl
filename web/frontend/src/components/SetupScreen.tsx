import { useEffect, useState } from "react";
import { RULES_INFO } from "../data/rulesInfo";
import type { CustomRules, GameConfig, GameMode, RuleVariant } from "../types/game";
import type { PlaySub } from "./AppSidebar";
import { CustomRulesForm } from "./CustomRulesForm";

type SideChoice = "attackers" | "defenders" | "random";

interface FriendItem {
  id: number;
  username: string;
  elo?: number;
}

interface Props {
  category: PlaySub;
  isLoggedIn: boolean;
  onStart: (config: GameConfig) => void;
  onCreateFriendInvite?: (opts: { config: GameConfig; side: SideChoice }) => void;
  friendInviteUrl?: string | null;
  friendWaiting?: boolean;
  onChallengeFriend?: (opts: {
    friendId: number;
    rules: RuleVariant;
    timeSec: number;
    rated: boolean;
  }) => void;
  friendStatusMsg?: string | null;
}

const DEFAULT_CUSTOM: CustomRules = {
  boardSize: 11,
  kingCanEscapeToCorners: true,
  kingCanAssistCapture: true,
  fourSideKingCapture: false,
  hostileThrone: true,
  throneHostileToKing: true,
  shieldWallCaptures: false,
  exitFortWins: false,
  shieldwallEnabled: false,
  edgeFortressEnabled: false,
  berserkEnabled: false,
};

function eloToBotParams(elo: number): { depth: number; noise: number; label: string } {
  if (elo <= 1000) return { depth: 2, noise: 220, label: "Beginner" };
  if (elo <= 1200) return { depth: 3, noise: 110, label: "Intermediate" };
  if (elo <= 1400) return { depth: 3, noise: 60, label: "Club Player" };
  if (elo <= 1600) return { depth: 4, noise: 35, label: "Strong Club" };
  if (elo <= 1800) return { depth: 4, noise: 15, label: "Expert" };
  if (elo <= 2000) return { depth: 4, noise: 5, label: "Master" };
  return { depth: 5, noise: 0, label: "Max Engine" };
}

export function SetupScreen({
  category,
  isLoggedIn,
  onStart,
  onCreateFriendInvite,
  friendInviteUrl,
  friendWaiting,
  onChallengeFriend,
  friendStatusMsg,
}: Props) {
  const [botSide, setBotSide] = useState<SideChoice>("random");
  const [rules, setRules] = useState<RuleVariant>("copenhagen");
  const [timeSec, setTimeSec] = useState(300);
  const [botElo, setBotElo] = useState(1400);
  const { depth, noise, label: botLabel } = eloToBotParams(botElo);
  const [rated, setRated] = useState(false);
  const [customRules, setCustomRules] = useState<CustomRules>(DEFAULT_CUSTOM);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<number | "">("");

  const effectiveRules: RuleVariant = category === "bvb" ? "copenhagen" : rules;

  useEffect(() => {
    if (category === "invite" && friendInviteUrl) {
      setInviteModalOpen(true);
    }
  }, [category, friendInviteUrl]);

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

  const previewTitle =
    effectiveRules === "custom"
      ? `Custom (${customRules.boardSize}×${customRules.boardSize})`
      : RULES_INFO[effectiveRules].title;

  const previewBullets =
    effectiveRules === "custom"
      ? [
          `Board size: ${customRules.boardSize}×${customRules.boardSize}.`,
          customRules.kingCanEscapeToCorners
            ? "King escapes to any corner square."
            : "King cannot escape to corners.",
          customRules.kingCanAssistCapture
            ? "King may assist in capturing attackers."
            : "King is unarmed and cannot assist in capturing.",
        ]
      : RULES_INFO[effectiveRules].bullets;

  const handleLaunch = () => {
    if (category === "invite") {
      const cfg: GameConfig = {
        mode: "invite",
        rules: effectiveRules,
        timeSec,
        depth,
        noise,
        rated: false,
        customRules: effectiveRules === "custom" ? customRules : null,
      };
      onCreateFriendInvite?.({ config: cfg, side: botSide });
      setInviteModalOpen(true);
      return;
    }

    if (category === "friend") {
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
      return;
    }

    let mode: GameMode = "human-vs-bot-def";
    if (category === "online") {
      mode = "online-random";
    } else if (category === "bot") {
      const resolvedSide =
        botSide === "random" ? (Math.random() < 0.5 ? "attackers" : "defenders") : botSide;
      mode = resolvedSide === "attackers" ? "human-vs-bot-att" : "human-vs-bot-def";
    } else if (category === "local") {
      mode = "local-2p";
    } else if (category === "bvb") {
      mode = "bot-vs-bot";
    }

    const cfg: GameConfig = {
      mode,
      rules: effectiveRules,
      timeSec,
      depth,
      noise,
      rated: category === "online" && isLoggedIn ? rated : false,
      customRules: effectiveRules === "custom" ? customRules : null,
    };
    onStart(cfg);
  };

  const copyInviteLink = async () => {
    if (!friendInviteUrl) return;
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
  };

  return (
    <>
      <section className="setup-screen">
        <div className="setup-card">
          <div className="setup-header">
            <h1>
              {category === "online"
                ? "Play Online"
                : category === "invite"
                  ? "Create Link"
                  : category === "friend"
                    ? "Play with a Friend"
                    : category === "bot"
                      ? "Play vs Bot"
                      : category === "local"
                        ? "Local 2 Players"
                        : "Bot vs Bot"}
            </h1>
            <p>Configure your match before starting</p>
          </div>

          <div className="setup-fields">
            {(category === "online" || category === "friend") && (
              <div className="field">
                <span>Match Type</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={!rated ? "active" : ""}
                    onClick={() => setRated(false)}
                  >
                    Casual
                  </button>
                  <button
                    type="button"
                    className={rated ? "active" : ""}
                    disabled={!isLoggedIn}
                    title={!isLoggedIn ? "Sign in to play rated games" : undefined}
                    onClick={() => setRated(true)}
                  >
                    Rated (ELO)
                  </button>
                </div>
              </div>
            )}

            {(category === "bot" || category === "invite" || category === "friend") && (
              <div className="field">
                <span>Choose Your Side</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={botSide === "attackers" ? "active" : ""}
                    onClick={() => setBotSide("attackers")}
                  >
                    Attackers
                  </button>
                  <button
                    type="button"
                    className={botSide === "random" ? "active" : ""}
                    onClick={() => setBotSide("random")}
                  >
                    Random
                  </button>
                  <button
                    type="button"
                    className={botSide === "defenders" ? "active" : ""}
                    onClick={() => setBotSide("defenders")}
                  >
                    Defenders
                  </button>
                </div>
              </div>
            )}

            {category !== "bvb" && (
              <label className="field">
                <span>Rule Variant</span>
                <select value={rules} onChange={(e) => setRules(e.target.value as RuleVariant)}>
                  <option value="copenhagen">Copenhagen Hnefatafl (11×11)</option>
                  <option value="fetlar">Fetlar / Hnefatafl (11×11)</option>
                  <option value="brandubh">Brandubh (7×7)</option>
                  <option value="ardri">Ard Ri (7×7)</option>
                  <option value="tablut">Tablut (9×9)</option>
                  <option value="ashton_tablut">Ashton Tablut (9×9)</option>
                  <option value="tawlbwrdd">Tawlbwrdd (11×11)</option>
                  <option value="edge_escape">Edge Escape</option>
                  <option value="custom">Custom Ruleset...</option>
                </select>
              </label>
            )}

            {effectiveRules === "custom" && (
              <CustomRulesForm value={customRules} onChange={setCustomRules} />
            )}

            <label className="field">
              <span>Time Control</span>
              <select value={timeSec} onChange={(e) => setTimeSec(Number(e.target.value))}>
                <option value={0}>Unlimited</option>
                <option value={180}>3 min</option>
                <option value={300}>5 min</option>
                <option value={600}>10 min</option>
                <option value={900}>15 min</option>
                <option value={1800}>30 min</option>
              </select>
            </label>

            {(category === "bot" || category === "bvb") && (
              <label className="field">
                <span>
                  Bot Strength: <strong>{botElo} ELO</strong> ({botLabel})
                </span>
                <input
                  type="range"
                  min={800}
                  max={2200}
                  step={50}
                  value={botElo}
                  onChange={(e) => setBotElo(Number(e.target.value))}
                />
                <small style={{ color: "var(--muted)" }}>
                  Search depth {depth} · {noise === 0 ? "optimal play" : `human-like variance (${noise})`}
                </small>
              </label>
            )}

            {category === "friend" && (
              <label className="field">
                <span>Friend</span>
                <select
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value ? Number(e.target.value) : "")}
                  disabled={!isLoggedIn || friends.length === 0}
                >
                  {!isLoggedIn && <option value="">Sign in to challenge a friend</option>}
                  {isLoggedIn && friends.length === 0 && <option value="">No friends in list</option>}
                  {friends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.username}
                      {f.elo ? ` (${f.elo})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "12px 18px", fontSize: 15, fontWeight: 600, flex: "none", height: "auto" }}
                onClick={handleLaunch}
              >
                {category === "online"
                  ? "Find Opponent"
                  : category === "invite"
                    ? "Create Invite Link"
                    : category === "friend"
                      ? "Send Invite"
                      : "Start Game"}
              </button>

              {friendStatusMsg && (category === "friend" || category === "invite") && (
                <div style={{ fontSize: 12, color: "#fca5a5" }}>{friendStatusMsg}</div>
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
      </section>

      {inviteModalOpen && friendInviteUrl && category === "invite" && (
        <div
          className="friend-invite-modal"
          onClick={() => setInviteModalOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1100,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 460,
              background: "#262320",
              border: "1px solid #84cc16",
              borderRadius: 12,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              boxShadow: "0 18px 40px rgba(0, 0, 0, 0.6)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Invite Link</h2>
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
                ? "Copy and send this link. The match starts for both players as soon as your friend opens it."
                : "Friend joined! Starting match..."}
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                readOnly
                value={friendInviteUrl}
                onFocus={(e) => e.currentTarget.select()}
                style={{ flex: 1, minWidth: 0, fontSize: 12, padding: "8px 10px" }}
              />
              <button type="button" className="btn btn-primary" onClick={copyInviteLink}>
                {copiedInvite ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}