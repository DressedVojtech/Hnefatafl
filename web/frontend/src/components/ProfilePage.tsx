import { useEffect, useState } from "react";
import {
  addFriend,
  changePassword,
  getEloHistory,
  getFriends,
  removeFriend,
  type AuthUser,
  type EloHistoryPoint,
  type FriendUser
} from "../api/authApi";

interface Props {
  user: AuthUser;
  onBack: () => void;
}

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
    const x =
      data.length === 1
        ? w / 2
        : pad + (i / (data.length - 1)) * (w - pad * 2);
    const y = h - pad - ((d.elo - minE) / span) * (h - pad * 2);
    return `${x},${y}`;
  });

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: "auto", background: "#1b1917", borderRadius: 8, border: "1px solid #3c3934" }}>
      <text x={8} y={pad + 4} fill="#a8a29e" fontSize={11}>{Math.round(maxE)}</text>
      <text x={8} y={h - pad} fill="#a8a29e" fontSize={11}>{Math.round(minE)}</text>
      <polyline
        fill="none"
        stroke="#a3e635"
        strokeWidth={2.5}
        points={coords.join(" ")}
      />
      {data.map((d, i) => {
        const [cx, cy] = coords[i].split(",").map(Number);
        return <circle key={i} cx={cx} cy={cy} r={3.5} fill="#a3e635" />;
      })}
    </svg>
  );
}

export function ProfilePage({ user, onBack }: Props) {
  const [selectedRules, setSelectedRules] = useState("copenhagen");
  const [selectedTc, setSelectedTc] = useState("300");
  const [history, setHistory] = useState<Record<string, EloHistoryPoint[]>>({});
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [friendName, setFriendName] = useState("");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);

  useEffect(() => {
    getFriends().then(setFriends).catch(() => {});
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
      setFriends(await getFriends());
      setMsg({ text: "Friend added.", err: false });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error", err: true });
    }
  };

  const handleChangePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await changePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setMsg({ text: "Password updated.", err: false });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error", err: true });
    }
  };

  return (
    <section className="setup-screen" style={{ alignItems: "flex-start" }}>
      <div className="setup-card" style={{ maxWidth: 900, width: "100%" }}>
        <div className="setup-header setup-header-row">
          <div>
            <h1>{user.username}</h1>
            <p>Player profile, ratings & friends</p>
          </div>
          <button className="btn btn-small" onClick={onBack}>
            Back
          </button>
        </div>

        {/* Karty ELO podle time control */}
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

<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 18 }}>
          {TC_LABELS.map(({ key, label }) => {
            const r = user.ratings?.[key];
            const active = selectedTc === key;
            return (
              <button
                key={key}
                type="button"
                className="btn"
                onClick={() => setSelectedTc(key)}
                style={{
                  textAlign: "left",
                  padding: 12,
                  border: active ? "1.5px solid #a3e635" : "1px solid #3c3934",
                  background: "#211f1d"
                }}
              >
                <div style={{ fontSize: 12, color: "#a8a29e" }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: "#a3e635" }}>{r?.elo ?? 1200}</div>
                <div style={{ fontSize: 11, color: "#d6d3d1" }}>
                  W {r?.wins ?? 0} / D {r?.draws ?? 0} / L {r?.losses ?? 0}
                </div>
              </button>
            );
          })}
        </div>

        <div style={{ marginBottom: 22 }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 14, color: "#d6d3d1" }}>
            ELO History — {TC_LABELS.find((t) => t.key === selectedTc)?.label}
          </h3>
          <EloChart points={history[selectedTc] ?? []} />
        </div>

        <div className="setup-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Friends</h3>
            <form onSubmit={handleAddFriend} style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                placeholder="Username..."
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                required
                style={{ flex: 1, padding: "8px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }}
              />
              <button type="submit" className="btn btn-primary btn-small">Add</button>
            </form>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 200, overflowY: "auto" }}>
              {friends.length === 0 ? (
                <div style={{ color: "#9ca3af", fontSize: 13 }}>No friends added yet.</div>
              ) : (
                friends.map((f) => (
                  <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#211f1d", padding: "8px 10px", borderRadius: 6 }}>
                    <span>
                      <strong>{f.username}</strong>{" "}
                      <span style={{ color: "#a3e635", fontSize: 12 }}>({f.elo})</span>
                    </span>
                    <button
                      className="btn btn-small"
                      onClick={async () => {
                        await removeFriend(f.id);
                        setFriends(await getFriends());
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <form onSubmit={handleChangePw} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Change Password</h3>
            <label className="field">
              <span>Current password</span>
              <input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} required style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }} />
            </label>
            <label className="field">
              <span>New password</span>
              <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required minLength={4} style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }} />
            </label>
            <button type="submit" className="btn btn-primary">Update Password</button>
          </form>
        </div>

        {msg && (
          <div style={{ marginTop: 12, fontSize: 13, color: msg.err ? "#f87171" : "#a3e635" }}>
            {msg.text}
          </div>
        )}
      </div>
    </section>
  );
}
