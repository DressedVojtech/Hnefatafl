import { useEffect, useState } from "react";
import {
  addFriend,
  changePassword,
  getFriends,
  removeFriend,
  type AuthUser,
  type FriendUser
} from "../../api/authApi";

interface Props {
  visible: boolean;
  user: AuthUser | null;
  onClose: () => void;
}

export function ProfileModal({ visible, user, onClose }: Props) {
  const [tab, setTab] = useState<"profile" | "friends" | "password">("profile");
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [friendName, setFriendName] = useState("");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);

  useEffect(() => {
    if (visible && user) {
      getFriends().then(setFriends).catch(() => {});
      setMsg(null);
    }
  }, [visible, user]);

  if (!visible || !user) return null;

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await addFriend(friendName.trim());
      setFriendName("");
      setFriends(await getFriends());
      setMsg({ text: "Friend added!", err: false });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error", err: true });
    }
  };

  const handleRemoveFriend = async (id: number) => {
    await removeFriend(id);
    setFriends(await getFriends());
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
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420, width: "92%" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{user.username}</h2>
          <button className="btn btn-small" onClick={onClose}>✕</button>
        </div>

        <div className="btn-row" style={{ marginBottom: 14 }}>
          <button className={`btn btn-small ${tab === "profile" ? "btn-primary" : ""}`} onClick={() => { setTab("profile"); setMsg(null); }}>Profile</button>
          <button className={`btn btn-small ${tab === "friends" ? "btn-primary" : ""}`} onClick={() => { setTab("friends"); setMsg(null); }}>Friends</button>
          <button className={`btn btn-small ${tab === "password" ? "btn-primary" : ""}`} onClick={() => { setTab("password"); setMsg(null); }}>Password</button>
        </div>

        {tab === "profile" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 14 }}>
            <div style={{ background: "#211f1d", padding: 12, borderRadius: 6 }}>
              <div style={{ color: "#9ca3af", fontSize: 12 }}>Rating (ELO)</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: "#a3e635" }}>{user.elo}</div>
            </div>
            <div style={{ background: "#211f1d", padding: 12, borderRadius: 6 }}>
              <div style={{ color: "#9ca3af", fontSize: 12 }}>Record (W / D / L)</div>
              <div style={{ fontSize: 20, fontWeight: 600 }}>
                {user.wins} / {user.draws} / {user.losses}
              </div>
            </div>
          </div>
        )}

        {tab === "friends" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <form onSubmit={handleAddFriend} style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                placeholder="Username to add..."
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                required
                style={{ flex: 1, padding: "7px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }}
              />
              <button type="submit" className="btn btn-primary btn-small">Add</button>
            </form>
            <div style={{ maxHeight: 180, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              {friends.length === 0 ? (
                <div style={{ color: "#9ca3af", fontSize: 13 }}>No friends yet.</div>
              ) : (
                friends.map((f) => (
                  <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#211f1d", padding: "8px 10px", borderRadius: 6 }}>
                    <span>
                      <strong>{f.username}</strong>{" "}
                      <span style={{ color: "#a3e635", fontSize: 12 }}>({f.elo})</span>
                    </span>
                    <button className="btn btn-small" onClick={() => handleRemoveFriend(f.id)}>Remove</button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "password" && (
          <form onSubmit={handleChangePw} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
        )}

        {msg && (
          <div style={{ marginTop: 10, fontSize: 13, color: msg.err ? "#f87171" : "#a3e635" }}>
            {msg.text}
          </div>
        )}
      </div>
    </div>
  );
}
