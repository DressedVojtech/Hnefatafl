import { useEffect, useState } from "react";
import {
  addFriend,
  changePassword,
  getEloHistory,
  getFriendsOverview,
  getGameHistory,
  removeFriend,
  respondFriendRequest,
  type AuthUser,
  type EloHistoryPoint,
  type FriendUser,
  type GameHistoryItem
} from "../api/authApi";

interface Props {
  user: AuthUser;
  onBack: () => void;
  onOpenReview?: (gameId: string) => void;
}

type ProfileTab = "elo" | "history" | "friends" | "password";

const MODE_LABELS: Array<{ key: string; label: string }> = [
  { key: "copenhagen", label: "Copenhagen (11x11)" },
  { key: "fetlar", label: "Fetlar (11x11)" },
  { key: "edge_escape", label: "Edge Escape (11x11)" },
  { key: "tawlbwrdd", label: "Tawlbwrdd (11x11)" },
  { key: "tablut", label: "Tablut (9x9)" },
  { key: "ashton_tablut", label: "Ashton Tablut (9x9)" },
  { key: "brandubh", label: "Brandubh (7x7)" }
];

const TC_LABELS: Array<{ key: string; label: string }> = [
  { key: "180", label: "3 min" },
  { key: "300", label: "5 min" },
  { key: "600", label: "10 min" },
  { key: "0", label: "Unlimited" }
];

function EloChart({ points }: { points: EloHistoryPoint[] }) {
  const data = points.length > 0 ? points : [{ elo: 1200, createdAt: "" }];
  const w = 520;
  const h = 180;
  const pad = 28;
  const elos = data.map((d) => d.elo);
  const minE = Math.min(...elos) - 25;
  const maxE = Math.max(...elos) + 25;
  const span = Math.max(10, maxE - minE);

  const coords = data.map((d, i) => {
    const x = data.length === 1 ? w / 2 : pad + (i / (data.length - 1)) * (w - pad * 2);
    const y = h - pad - ((d.elo - minE) / span) * (h - pad * 2);
    return `${x},${y}`;
  });

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{
        width: "100%",
        height: "auto",
        background: "#1b1917",
        borderRadius: 8,
        border: "1px solid #3c3934"
      }}
    >
      <text x={8} y={pad + 4} fill="#a8a29e" fontSize={11}>{Math.round(maxE)}</text>
      <text x={8} y={h - pad} fill="#a8a29e" fontSize={11}>{Math.round(minE)}</text>
      <polyline fill="none" stroke="#a3e635" strokeWidth={2.5} points={coords.join(" ")} />
      {data.map((d, i) => {
        const [cx, cy] = coords[i].split(",").map(Number);
        return <circle key={i} cx={cx} cy={cy} r={3.5} fill="#a3e635" />;
      })}
    </svg>
  );
}

export function ProfilePage({ user, onBack, onOpenReview }: Props) {
  const [tab, setTab] = useState<ProfileTab>("elo");
  const [selectedRules, setSelectedRules] = useState("copenhagen");
  const [selectedTc, setSelectedTc] = useState("300");
  const [history, setHistory] = useState<Record<string, EloHistoryPoint[]>>({});
  const [games, setGames] = useState<GameHistoryItem[]>([]);
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [incoming, setIncoming] = useState<FriendUser[]>([]);
  const [outgoing, setOutgoing] = useState<FriendUser[]>([]);
  const [friendName, setFriendName] = useState("");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);

  const loadFriends = () => {
    getFriendsOverview()
      .then((res) => {
        setFriends(res.friends);
        setIncoming(res.incoming);
        setOutgoing(res.outgoing);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadFriends();
    getGameHistory().then(setGames).catch(() => {});
  }, []);

  useEffect(() => {
    getEloHistory(selectedRules).then(setHistory).catch(() => {});
  }, [selectedRules]);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await addFriend(friendName.trim());
      setFriendName("");
      setMsg({ text: "Friend request sent!", err: false });
      loadFriends();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Failed to add friend.", err: true });
    }
  };

  const handleRespond = async (friendId: number, accept: boolean) => {
    setMsg(null);
    try {
      await respondFriendRequest(friendId, accept);
      loadFriends();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Action failed.", err: true });
    }
  };

  const handleRemoveFriend = async (friendId: number) => {
    await removeFriend(friendId).catch(() => {});
    loadFriends();
  };

  const handleChangePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await changePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setMsg({ text: "Password updated!", err: false });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Password change failed.", err: true });
    }
  };

  const copyShareLink = (gameId: string) => {
    const url = `${window.location.origin}/game-review/${gameId}`;
    navigator.clipboard?.writeText(url).then(() => {
      setMsg({ text: "Review link copied to clipboard!", err: false });
    });
  };

  const navItems: Array<[ProfileTab, string]> = [
    ["elo", "ELO & Stats"],
    ["history", `Game History (${games.length})`],
    ["friends", `Friends${incoming.length ? ` (${incoming.length})` : ""}`],
    ["password", "Change Password"]
  ];

  return (
    <section className="setup-screen">
      <div
        className="setup-card"
        style={{
          width: "min(960px, 95vw)",
          maxWidth: "min(960px, 95vw)",
          height: "min(680px, 85vh)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxSizing: "border-box"
        }}
      >
        <div className="setup-header setup-header-row" style={{ flexShrink: 0, marginBottom: 14 }}>
          <div>
            <h1>{user.username}</h1>
            <p>Player profile, ratings, game history & friends</p>
          </div>
          <button className="btn btn-small" onClick={onBack}>Back</button>
        </div>

        {/* Tělo s pevným levým sidebarem a scrollovatelným pravým obsahem */}
        <div style={{ display: "flex", gap: 20, flex: 1, minHeight: 0, borderTop: "1px solid #3c3934", paddingTop: 16 }}>
          {/* Levý sidebar */}
          <aside
            style={{
              width: 190,
              flexShrink: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
              borderRight: "1px solid #3c3934",
              paddingRight: 16
            }}
          >
            {navItems.map(([key, label]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  className={`btn btn-small ${active ? "btn-primary" : ""}`}
                  style={{
                    justifyContent: "flex-start",
                    textAlign: "left",
                    padding: "10px 12px",
                    fontSize: 13.5,
                    fontWeight: active ? 600 : 400
                  }}
                  onClick={() => { setTab(key); setMsg(null); }}
                >
                  {label}
                </button>
              );
            })}
          </aside>

          {/* Pravý obsah */}
          <main style={{ flex: 1, minWidth: 0, overflowY: "auto", paddingRight: 4 }}>
            {msg && (
              <div
                style={{
                  marginBottom: 14,
                  padding: "8px 12px",
                  borderRadius: 6,
                  background: msg.err ? "#450a0a" : "#1a2e05",
                  color: msg.err ? "#fca5a5" : "#bef264",
                  fontSize: 13
                }}
              >
                {msg.text}
              </div>
            )}

            {/* TAB: ELO */}
            {tab === "elo" && (
              <div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
                  {MODE_LABELS.map((m) => (
                    <button
                      key={m.key}
                      className={`btn btn-small ${selectedRules === m.key ? "btn-primary" : ""}`}
                      onClick={() => setSelectedRules(m.key)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10, marginBottom: 18 }}>
                  {TC_LABELS.map((tc) => {
                    const r = user.ratings?.[tc.key] ?? { elo: 1200, wins: 0, draws: 0, losses: 0 };
                    const active = selectedTc === tc.key;
                    return (
                      <button
                        key={tc.key}
                        onClick={() => setSelectedTc(tc.key)}
                        style={{
                          textAlign: "left",
                          padding: 12,
                          borderRadius: 8,
                          border: active ? "1.5px solid #a3e635" : "1px solid #3c3934",
                          background: "#1b1917",
                          color: "#e7e5e4",
                          cursor: "pointer"
                        }}
                      >
                        <div style={{ fontSize: 12, color: "#a8a29e" }}>{tc.label}</div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: "#a3e635" }}>{r.elo}</div>
                        <div style={{ fontSize: 11, color: "#a8a29e" }}>W {r.wins} / D {r.draws} / L {r.losses}</div>
                      </button>
                    );
                  })}
                </div>

                <div style={{ marginBottom: 8, fontWeight: 600 }}>
                  ELO History — {TC_LABELS.find((t) => t.key === selectedTc)?.label}
                </div>
                <EloChart points={history[selectedTc] ?? []} />
              </div>
            )}

            {/* TAB: GAME HISTORY */}
            {tab === "history" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {games.length === 0 ? (
                  <div style={{ color: "#9ca3af", padding: 24, textAlign: "center" }}>No saved games yet.</div>
                ) : (
                  games.map((g) => (
                    <div
                      key={g.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        padding: "10px 14px",
                        background: "#1b1917",
                        border: "1px solid #3c3934",
                        borderRadius: 8,
                        flexWrap: "wrap"
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {g.attackers_name} vs {g.defenders_name}
                        </div>
                        <div style={{ fontSize: 12, color: "#a8a29e" }}>
                          {g.rules} · {g.time_sec === 0 ? "Unlimited" : `${g.time_sec / 60} min`} · {g.result.replace("_", " ")} · {new Date(g.created_at).toLocaleString()}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          className="btn btn-small btn-primary"
                          onClick={() => {
                            if (onOpenReview) onOpenReview(g.id);
                            else window.location.href = `/game-review/${g.id}`;
                          }}
                        >
                          Review
                        </button>
                        <button className="btn btn-small" onClick={() => copyShareLink(g.id)}>
                          Copy Link
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB: FRIENDS */}
            {tab === "friends" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <form onSubmit={handleAddFriend} style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Username..."
                    value={friendName}
                    onChange={(e) => setFriendName(e.target.value)}
                    required
                    style={{
                      flex: 1,
                      padding: "8px 12px",
                      borderRadius: 6,
                      border: "1px solid #3c3934",
                      background: "#1b1917",
                      color: "#e7e5e4"
                    }}
                  />
                  <button className="btn btn-primary" type="submit">Send Request</button>
                </form>

                {incoming.length > 0 && (
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: 8, color: "#a3e635" }}>Incoming Requests</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {incoming.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "8px 12px",
                            background: "#1b1917",
                            border: "1px solid #3c3934",
                            borderRadius: 6
                          }}
                        >
                          <span>{r.username} ({r.elo})</span>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="btn btn-small btn-primary" onClick={() => handleRespond(r.id, true)}>Accept</button>
                            <button className="btn btn-small" onClick={() => handleRespond(r.id, false)}>Decline</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>Your Friends</div>
                  {friends.length === 0 ? (
                    <div style={{ color: "#9ca3af", fontSize: 13 }}>No friends yet.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {friends.map((f) => (
                        <div
                          key={f.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "8px 12px",
                            background: "#1b1917",
                            border: "1px solid #3c3934",
                            borderRadius: 6
                          }}
                        >
                          <span>{f.username} <span style={{ color: "#a3e635" }}>({f.elo})</span></span>
                          <button className="btn btn-small" onClick={() => handleRemoveFriend(f.id)}>Remove</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {outgoing.length > 0 && (
                  <div style={{ fontSize: 12, color: "#9ca3af" }}>
                    Pending sent: {outgoing.map((o) => o.username).join(", ")}
                  </div>
                )}
              </div>
            )}

            {/* TAB: PASSWORD */}
            {tab === "password" && (
              <form onSubmit={handleChangePw} style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 360 }}>
                <label className="field">
                  <span>Current password</span>
                  <input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} required />
                </label>
                <label className="field">
                  <span>New password</span>
                  <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required />
                </label>
                <button className="btn btn-primary" type="submit">Update Password</button>
              </form>
            )}
          </main>
        </div>
      </div>
    </section>
  );
}
