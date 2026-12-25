import { EloChart } from "./Board/EloChart";
import { DeleteAccountSection } from "./DeleteAccountSection";
import {
  GUEST_STORAGE_EVENT,
  buildGuestAuthUser,
  clearGuestData,
  deleteGuestGame,
  getGuestConsent,
  getGuestEloHistory,
  getGuestGames,
  getGuestRatingsForRules,
  setGuestConsent,
} from "../utils/guestElo";
import { useEffect, useState } from "react";
import {
  addFriend,
  changePassword,
  getEloHistory,
  getFriendsOverview,
  getGameHistory,
  getPublicUserProfile,
  type FriendRelation,
  removeFriend,
  respondFriendRequest,
  type AuthUser,
  type EloHistoryPoint,
  type FriendUser,
  type GameHistoryItem
} from "../api/authApi";
import { uploadAvatar } from "../api/authApi";
import { categorizeTimeControl, formatTimeControl } from "../utils/timeControl";
import { apiUrl } from "../api/config";

export type ProfileTab = "elo" | "history" | "friends" | "password";

interface Props {
  user: AuthUser | null;
  targetUsername?: string | null;
  activeTab: ProfileTab;
  onBack: () => void;
  onOpenAuth?: () => void;
  onOpenReview?: (gameId: string) => void;
  onOpenPlayerProfile?: (username: string) => void;
  onFriendsCountChange?: (incomingCount: number) => void;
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
  { key: "180", label: "Bullet" },
  { key: "300", label: "Blitz" },
  { key: "600", label: "Rapid" },
  { key: "0", label: "Unlimited" }
];

export function ProfilePage({ user, targetUsername, activeTab, onBack, onOpenAuth, onOpenReview, onOpenPlayerProfile, onFriendsCountChange }: Props) {
  const isViewingOther = Boolean(targetUsername && (!user || targetUsername.toLowerCase() !== user?.username.toLowerCase()));
  const isGuest = !user && !isViewingOther;
  const [guestVersion, setGuestVersion] = useState(0);
  const [publicUser, setPublicUser] = useState<AuthUser | null>(null);
  const [relation, setRelation] = useState<FriendRelation>("self");
  const [notFound, setNotFound] = useState(false);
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
    const currentUser = user;
    if (!currentUser) return;
    getFriendsOverview()
      .then((res) => {
        setFriends(res.friends);
        setIncoming(res.incoming);
        setOutgoing(res.outgoing);
        onFriendsCountChange?.(res.incoming.length);
      })
      .catch(() => {});
  };

  const reloadPublicProfile = () => {
    if (!targetUsername) return;
    setNotFound(false);
    getPublicUserProfile(targetUsername)
      .then((res) => {
        if (!res) {
          setNotFound(true);
          setPublicUser(null);
          return;
        }
        setPublicUser(res.user);
        setRelation(res.relation);
        setGames(res.games ?? []);
      })
      .catch(() => setNotFound(true));
  };

  useEffect(() => {
    const bump = () => setGuestVersion((v) => v + 1);
    window.addEventListener(GUEST_STORAGE_EVENT, bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener(GUEST_STORAGE_EVENT, bump);
      window.removeEventListener("storage", bump);
    };
  }, []);

  useEffect(() => {
    if (isViewingOther && targetUsername) {
      reloadPublicProfile();
    } else if (isGuest) {
      setNotFound(false);
      setPublicUser(null);
      setGames(getGuestGames());
    } else {
      setNotFound(false);
      setPublicUser(null);
      if (!user) return;
      loadFriends();
      getGameHistory().then(setGames).catch(() => {});
    }
  }, [isViewingOther, targetUsername, user?.id, isGuest, guestVersion]);

  useEffect(() => {
    setMsg(null);
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== "elo") return;
    if (isGuest) {
      setHistory(getGuestEloHistory(selectedRules));
    } else if (user && !isViewingOther) {
      getEloHistory(selectedRules).then(setHistory).catch(() => {});
    } else {
      setHistory({});
    }
  }, [selectedRules, activeTab, isGuest, isViewingOther, user?.id, guestVersion]);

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

  const guestConsent = getGuestConsent();
  const guestUser = isGuest ? buildGuestAuthUser(selectedRules) : null;
  const guestRatings = isGuest ? getGuestRatingsForRules(selectedRules) : null;
  const displayedUser = isViewingOther ? publicUser : isGuest ? guestUser : user;
  const [avatarUrlOverride, setAvatarUrlOverride] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const activeAvatarUrl = (!isViewingOther && avatarUrlOverride) || displayedUser?.avatar_url || null;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarUploading(true);
    setMsg(null);
    try {
      const updated = await uploadAvatar(file);
      setAvatarUrlOverride(updated.avatar_url ?? null);
      setMsg({ text: "Profile picture updated!", err: false });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Avatar upload failed.", err: true });
    } finally {
      setAvatarUploading(false);
    }
  };
  const handleRelationAdd = async () => {
    if (!displayedUser) return;
    setMsg(null);
    try {
      await addFriend(displayedUser.username);
      setMsg({ text: "Friend request sent!", err: false });
      reloadPublicProfile();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Could not send request.", err: true });
    }
  };

  const copyShareLink = (gameId: string) => {
    const url = `${window.location.origin}/game-review/${gameId}`;
    navigator.clipboard?.writeText(url).then(() => {
      setMsg({ text: "Review link copied to clipboard!", err: false });
    });
  };

  if (notFound) {
    return (
      <div style={{ maxWidth: 1040, width: "100%", margin: "0 auto", padding: "24px 28px" }}>
        <h1>Player not found</h1>
        <button className="btn btn-small" onClick={onBack}>Back</button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1040, width: "100%", margin: "0 auto", padding: "24px 28px", boxSizing: "border-box" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <label
            title={!isViewingOther && !isGuest ? "Click to upload avatar (square, max 500x500)" : undefined}
            style={{
              width: 64,
              height: 64,
              borderRadius: 10,
              overflow: "hidden",
              background: "#292524",
              border: "1px solid #44403c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              cursor: !isViewingOther && !isGuest ? "pointer" : "default",
              opacity: avatarUploading ? 0.6 : 1,
              fontSize: 26,
              fontWeight: 600,
              color: "#d6d3d1",
            }}
          >
            {activeAvatarUrl ? (
              <img
                src={apiUrl(activeAvatarUrl)}
                alt={displayedUser?.username ?? "avatar"}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              (displayedUser?.username ?? targetUsername ?? "?").slice(0, 1).toUpperCase()
            )}
            {!isViewingOther && !isGuest && (
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                disabled={avatarUploading}
                style={{ display: "none" }}
              />
            )}
          </label>
          <div>
            <h1 style={{ margin: 0, fontSize: 26 }}>{displayedUser?.username ?? targetUsername ?? ""}</h1>
          <p style={{ margin: "4px 0 0", color: "#a8a29e", fontSize: 14 }}>
            {activeTab === "elo" && (isGuest ? "Local Guest ratings & ELO progression (stored in this browser)" : "Ratings & ELO progression per rule variant")}
            {activeTab === "history" && (isGuest ? "Locally saved Guest matches on this device" : "Saved matches & shareable game reviews")}
            {activeTab === "friends" && (isGuest ? "Friends require a registered account" : "Manage friends & pending requests")}
            {activeTab === "password" && (isGuest ? "Guest profile & local storage settings" : "Profile management")}
          </p>
          </div>
        </div>
        <button className="btn btn-small" onClick={onBack}>Back</button>
      </div>

      {msg && (
        <div
          style={{
            marginBottom: 16,
            padding: "10px 14px",
            borderRadius: 7,
            background: msg.err ? "#450a0a" : "#1a2e05",
            color: msg.err ? "#fca5a5" : "#bef264",
            fontSize: 13.5
          }}
        >
          {msg.text}
        </div>
      )}

      {activeTab === "elo" && (
        <div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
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

          <style>{`.profile-ratings-scroll::-webkit-scrollbar { display: none; }`}</style>
          <div className="profile-ratings-scroll" style={{ display: "flex", gap: 12, marginBottom: 20, overflowX: "auto", WebkitOverflowScrolling: "touch", scrollbarWidth: "none", msOverflowStyle: "none", paddingBottom: 2 }}>
            {TC_LABELS.map((tc) => {
              const r = isGuest && guestRatings ? guestRatings[tc.key] : (displayedUser?.ratings?.[tc.key] ?? { elo: 1200, wins: 0, draws: 0, losses: 0 });
              const active = selectedTc === tc.key;
              return (
                <button
                  key={tc.key}
                  onClick={() => setSelectedTc(tc.key)}
                  style={{
                    textAlign: "left",
                    padding: 14,
                    borderRadius: 8,
                    border: active ? "1.5px solid #a3e635" : "1px solid #3c3934",
                    background: "#191715",
                    color: "#e7e5e4",
                    cursor: "pointer"
                  }}
                >
                  <div style={{ fontSize: 12, color: "#a8a29e" }}>{tc.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#a3e635" }}>{r.elo}</div>
                  <div style={{ fontSize: 11, color: "#a8a29e" }}>W {r.wins} / D {r.draws} / L {r.losses}</div>
                </button>
              );
            })}
          </div>

          <div style={{ marginBottom: 8, fontWeight: 600 }}>
            ELO History — {TC_LABELS.find((t) => t.key === selectedTc)?.label}
          </div>
          {(() => {
            const sel = (isGuest && guestRatings
              ? (guestRatings as Record<string, { elo: number; wins: number; draws: number; losses: number }>)[selectedTc]
              : displayedUser?.ratings?.[selectedTc]) ?? { elo: 1200, wins: 0, draws: 0, losses: 0 };
            return (
              <EloChart
                points={history[selectedTc] ?? []}
                currentElo={sel.elo}
                gamesPlayed={sel.wins + sel.draws + sel.losses}
              />
            );
          })()}
        </div>
      )}

      {activeTab === "history" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {games.length === 0 ? (
            <div style={{ color: "#9ca3af", padding: 32, textAlign: "center", background: "#191715", borderRadius: 8, border: "1px solid #33302b", display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
              {isGuest && guestConsent !== "accepted" ? (
                <>
                  <span>Local saving is currently disabled, so Guest games are not being recorded.</span>
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    onClick={() => {
                      setGuestConsent("accepted");
                      setMsg({ text: "Local Guest stats saving enabled.", err: false });
                    }}
                  >
                    Enable local saving
                  </button>
                </>
              ) : (
                <span>{isGuest ? "No saved local Guest games yet." : "No saved games yet."}</span>
              )}
            </div>
          ) : (
            games.map((g) => (
              <div
                key={g.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 16px",
                  background: "#191715",
                  border: "1px solid #33302b",
                  borderRadius: 8,
                  flexWrap: "wrap"
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {(() => {
                      const fmt = (name: string | null | undefined, elo: number | null | undefined) => {
                        if (!name) return "";
                        return elo != null && !name.includes(`(${elo})`) ? `${name} (${elo})` : name;
                      };
                      const ownerName = targetUsername || user?.username || "Player";
                      if (g.mode === "vs_bot" && (g.attackers_name === "Attackers" || g.defenders_name === "Defenders")) {
                        const opp = fmt(g.opponent_name || "Bot", g.opponent_elo);
                        return g.side === "defenders" ? `${opp} vs ${ownerName}` : `${ownerName} vs ${opp}`;
                      }
                      return `${fmt(g.attackers_name, g.attackers_elo)} vs ${fmt(g.defenders_name, g.defenders_elo)}`;
                    })()}
                  </div>
                  <div style={{ fontSize: 12, color: "#a8a29e" }}>
                    {g.rules} · {categorizeTimeControl(g.time_sec)} · {formatTimeControl(g.time_sec)} · {g.result.replace("_", " ")} · {new Date(g.created_at).toLocaleString()}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {g.id.startsWith("local-") && (
                    <span style={{ fontSize: 11, color: "#a8a29e", border: "1px solid #3c3934", borderRadius: 5, padding: "2px 6px" }}>
                      Local
                    </span>
                  )}
                  <button
                    className="btn btn-small btn-primary"
                    onClick={() => {
                      if (onOpenReview) onOpenReview(g.id);
                      else if (g.id.startsWith("local-")) {
                        setMsg({ text: "Local game review is not wired yet.", err: false });
                      } else window.location.href = `/game-review/${g.id}`;
                    }}
                  >
                    Review
                  </button>
                  {g.id.startsWith("local-") ? (
                    <button
                      className="btn btn-small"
                      onClick={() => {
                        deleteGuestGame(g.id);
                        setMsg({ text: "Local game removed.", err: false });
                      }}
                    >
                      Delete
                    </button>
                  ) : (
                    <button className="btn btn-small" onClick={() => copyShareLink(g.id)}>
                      Copy Link
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "friends" && isGuest && (
        <div style={{ maxWidth: 520, padding: 20, background: "#191715", border: "1px solid #33302b", borderRadius: 10, display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ margin: 0, color: "#d6d3cd", fontSize: 14, lineHeight: 1.5 }}>
            Adding friends and challenging them directly requires an account.
          </p>
          {onOpenAuth && (
            <button type="button" className="btn btn-small btn-primary" style={{ alignSelf: "flex-start" }} onClick={onOpenAuth}>
              Sign in / Register
            </button>
          )}
        </div>
      )}

      {activeTab === "friends" && !isGuest && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 680 }}>
          <form onSubmit={handleAddFriend} style={{ display: "flex", gap: 8 }}>
            <input
              type="text"
              placeholder="Username..."
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              required
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: 7,
                border: "1px solid #3c3934",
                background: "#191715",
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
                  <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "#191715", border: "1px solid #3c3934", borderRadius: 7 }}>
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
                  <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "#191715", border: "1px solid #3c3934", borderRadius: 7 }}>
                    <button
                      type="button"
                      onClick={() => onOpenPlayerProfile?.(f.username)}
                      style={{ background: "none", border: "none", padding: 0, color: "#e7e5e4", cursor: onOpenPlayerProfile ? "pointer" : "default", fontWeight: 500, display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <div style={{ width: 32, height: 32, borderRadius: 6, overflow: "hidden", background: "#292524", border: "1px solid #44403c", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 13, fontWeight: 600, color: "#d6d3d1" }}>
                        {f.avatar_url ? (
                          <img src={apiUrl(f.avatar_url)} alt={f.username} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        ) : (
                          f.username.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <span>{f.username} <span style={{ color: "#a3e635" }}>({f.elo})</span></span>
                    </button>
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

      {activeTab === "password" && isGuest && (
        <div style={{ maxWidth: 560, display: "flex", flexDirection: "column", gap: 16 }}>
          <section style={{ padding: 18, background: "#191715", border: "1px solid #33302b", borderRadius: 10, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Local Storage & Cookies</h3>
            <div style={{ fontSize: 13.5, color: "#d6d3cd", lineHeight: 1.5 }}>
              Status:{" "}
              <strong style={{ color: guestConsent === "accepted" ? "#a3e635" : guestConsent === "declined" ? "#fca5a5" : "#d6d3cd" }}>
                {guestConsent === "accepted"
                  ? "Enabled (saving Guest ELO & history locally)"
                  : guestConsent === "declined"
                    ? "Disabled (not saving new stats)"
                    : "Not chosen yet"}
              </strong>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                className={`btn btn-small ${guestConsent !== "accepted" ? "btn-primary" : ""}`}
                onClick={() => {
                  const next = guestConsent === "accepted" ? "declined" : "accepted";
                  setGuestConsent(next);
                  setMsg({
                    text: next === "accepted" ? "Local Guest stats saving enabled." : "Local Guest stats saving paused.",
                    err: false,
                  });
                }}
              >
                {guestConsent === "accepted" ? "Pause local saving" : "Enable local saving"}
              </button>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  if (!confirm("Delete all locally saved Guest ELO and game history?")) return;
                  clearGuestData();
                  setMsg({ text: "Local Guest data cleared.", err: false });
                }}
              >
                Clear local Guest data
              </button>
            </div>
          </section>

          <section style={{ padding: 18, background: "#191715", border: "1px solid #33302b", borderRadius: 10, display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Sync Across Devices</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: "#a8a29e", lineHeight: 1.5 }}>
              Create an account to play rated matches, keep friends, and access your full match history from anywhere.
            </p>
            {onOpenAuth && (
              <button type="button" className="btn btn-small btn-primary" style={{ alignSelf: "flex-start" }} onClick={onOpenAuth}>
                Sign in / Register
              </button>
            )}
          </section>
        </div>
      )}

      {activeTab === "password" && !isGuest && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <form onSubmit={handleChangePw} style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 380 }}>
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
          <p style={{ margin: 0, fontSize: 12, color: "#a8a29e" }}>Changing your password sends a security alert email with a 24-hour recovery link.</p>
          <DeleteAccountSection />
        </div>
      )}
    </div>
  );
}
