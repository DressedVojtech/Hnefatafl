import { useEffect, useState } from "react";
import { getFriends, type FriendUser } from "../../api/authApi";

interface Props { visible: boolean; onlineIds: number[]; onRefreshOnline: () => void; onInvite: (friend: FriendUser) => void; onClose: () => void; }

export function FriendChallengeModal({ visible, onlineIds, onRefreshOnline, onInvite, onClose }: Props) {
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    onRefreshOnline();
    getFriends().then(setFriends).catch(() => setFriends([])).finally(() => setLoading(false));
  }, [visible]);
  if (!visible) return null;
  const onlineSet = new Set(onlineIds);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
      <div style={{ background: "#211f1d", border: "1px solid #3c3934", borderRadius: 10, padding: 20, maxWidth: 420, width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Invite a Friend</h3>
          <button type="button" className="btn btn-small" onClick={onRefreshOnline}>Refresh</button>
        </div>
        {loading ? <p style={{ margin: 0, color: "#b5b0a6" }}>Loading friends...</p> : friends.length === 0 ? (
          <p style={{ margin: 0, color: "#b5b0a6", fontSize: 13 }}>No friends yet. Add friends in your Profile.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 300, overflowY: "auto" }}>
            {friends.map((f) => {
              const isOn = onlineSet.has(f.id);
              return (
                <div key={f.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 10px", background: "#141312", border: "1px solid #3c3934", borderRadius: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: isOn ? "#a3e635" : "#6b665e", flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.username}</span>
                    <span style={{ fontSize: 12, color: "#9c968c" }}>({f.elo})</span>
                  </div>
                  <button type="button" className={`btn btn-small ${isOn ? "btn-primary" : ""}`} disabled={!isOn} onClick={() => onInvite(f)}>{isOn ? "Invite" : "Offline"}</button>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end" }}><button type="button" className="btn" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
