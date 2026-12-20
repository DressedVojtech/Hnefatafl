import React, { useEffect, useState } from "react";
import "../styles/sidebar-accordion.css";

interface GameRecord {
  id: number | string;
  created_at?: string;
  result?: string;
  side?: string;
  opponent?: string;
  elo_delta?: number;
  mode?: string;
}

interface ProfileData {
  username: string;
  elo?: number;
  wins?: number;
  losses?: number;
  draws?: number;
  games_played?: number;
  games?: GameRecord[];
}

interface Props {
  username: string;
  onOpenGameReview?: (gameId: number | string) => void;
}

export function ProfileOverview({ username, onOpenGameReview }: Props) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    async function load() {
      try {
        const enc = encodeURIComponent(username);
        const res = await fetch(`/api/users/${enc}/profile`, { credentials: "include" });
        const fallbackRes = res.ok
          ? res
          : await fetch(`/api/users/${enc}`, { credentials: "include" });

        if (!fallbackRes.ok) {
          throw new Error(`HTTP ${fallbackRes.status}`);
        }
        const data = await fallbackRes.json();
        if (cancelled) return;

        const p: ProfileData = data.user ?? data;
        setProfile(p);

        if (Array.isArray(data.games)) {
          setGames(data.games);
        } else {
          const gRes = await fetch(`/api/users/${enc}/games`, { credentials: "include" });
          if (gRes.ok && !cancelled) {
            const gData = await gRes.json();
            setGames(Array.isArray(gData) ? gData : gData.games ?? []);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load profile");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (loading) {
    return <div style={{ color: "#a8a29e" }}>Loading profile for {username}…</div>;
  }

  if (error || !profile) {
    return (
      <div style={{ color: "#fca5a5" }}>
        Could not load profile for <strong>{username}</strong> ({error ?? "not found"}).
      </div>
    );
  }

  return (
    <div className="profile-scroll-overview">
      <section
        style={{
          background: "#262320",
          border: "1px solid #3c3934",
          borderRadius: 10,
          padding: 18,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 22 }}>{profile.username}</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 12, fontSize: 14 }}>
          <span>ELO: <strong>{profile.elo ?? 1200}</strong></span>
          <span>Games: <strong>{profile.games_played ?? games.length}</strong></span>
          <span>W/L/D: <strong>{profile.wins ?? 0}/{profile.losses ?? 0}/{profile.draws ?? 0}</strong></span>
        </div>
      </section>

      <section
        style={{
          background: "#262320",
          border: "1px solid #3c3934",
          borderRadius: 10,
          padding: 18,
        }}
      >
        <h3 style={{ margin: "0 0 12px 0", fontSize: 17 }}>Game History</h3>
        {games.length === 0 ? (
          <div style={{ color: "#a8a29e", fontSize: 14 }}>No recorded games yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {games.map((g) => (
              <div
                key={g.id}
                onClick={() => onOpenGameReview?.(g.id)}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#1c1a18",
                  border: "1px solid #33302b",
                  cursor: onOpenGameReview ? "pointer" : "default",
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>{g.side ?? "?"}</strong> vs <strong>{g.opponent ?? "Bot/Player"}</strong>
                  {g.mode ? <span style={{ color: "#a8a29e" }}> · {g.mode}</span> : null}
                </div>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span>{g.result ?? ""}</span>
                  {typeof g.elo_delta === "number" ? (
                    <span style={{ color: g.elo_delta >= 0 ? "#a3e635" : "#f87171" }}>
                      {g.elo_delta >= 0 ? `+${g.elo_delta}` : g.elo_delta}
                    </span>
                  ) : null}
                  {g.created_at ? <span style={{ color: "#78716c" }}>{g.created_at}</span> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
