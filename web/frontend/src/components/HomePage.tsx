import { useEffect, useState } from "react";
import { apiUrl } from "../api/config";
import { getFriends, type AuthUser, type FriendUser } from "../api/authApi";
import type { PlaySub } from "./AppSidebar";

interface TimeControlElo {
  label: string;
  elo: number;
  games: number;
}

interface HomeSummary {
  authenticated: boolean;
  streak: number;
  topVariant: string;
  timeControls: TimeControlElo[];
  puzzleElo?: number;
}

interface Props {
  user: AuthUser | null;
  onOpenAuth: () => void;
  onSelectPlay: (sub: PlaySub) => void;
  onOpenPuzzles?: () => void;
  onOpenPlayerProfile: (username: string) => void;
  onOpenProfile: () => void;
}

const ROW_STYLE: React.CSSProperties = {
  display: "flex",
  gap: 12,
  overflowX: "auto",
  WebkitOverflowScrolling: "touch",
  scrollbarWidth: "none",
  msOverflowStyle: "none",
  paddingBottom: 2,
};

const CARD_STYLE: React.CSSProperties = {
  background: "#1c1917",
  border: "1px solid #3c3934",
  borderRadius: 12,
  padding: "14px 16px",
  color: "#e7e5e4",
  flexShrink: 0,
};

export function HomePage({
  user,
  onOpenAuth,
  onSelectPlay,
  onOpenPuzzles,
  onOpenPlayerProfile,
  onOpenProfile,
}: Props) {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [friends, setFriends] = useState<FriendUser[]>([]);

  useEffect(() => {
    if (!user) {
      setSummary(null);
      setFriends([]);
      return;
    }
    let cancelled = false;

    fetch(apiUrl("/api/home"), { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && data.authenticated) setSummary(data);
      })
      .catch(() => {});

    getFriends()
      .then((list: FriendUser[]) => {
        if (!cancelled) setFriends(Array.isArray(list) ? list : []);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) {
    return (
      <section
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "65dvh",
          padding: 24,
        }}
      >
        <div
          style={{
            ...CARD_STYLE,
            width: "100%",
            maxWidth: 380,
            padding: "28px 24px",
            textAlign: "center",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 700, color: "#f5f5f4" }}>
            Hnefatafl
          </h1>
          <p style={{ margin: "0 0 22px", fontSize: 14, color: "#a8a29e" }}>
            Sign in to track your streak, ratings, and friends.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenAuth}
            style={{ width: "100%", padding: "12px 16px", fontSize: 15, fontWeight: 600 }}
          >
            Log in / Sign up
          </button>
        </div>
      </section>
    );
  }

  const streak = summary?.streak ?? 0;
  const topVariant = summary?.topVariant
    ? summary.topVariant.charAt(0).toUpperCase() + summary.topVariant.slice(1)
    : "Copenhagen";
  const timeControls = summary?.timeControls ?? [
    { label: "Bullet", elo: user.elo, games: 0 },
    { label: "Blitz", elo: user.elo, games: 0 },
    { label: "Rapid", elo: user.elo, games: 0 },
    { label: "Classical", elo: user.elo, games: 0 },
  ];

  const playActions: { sub: PlaySub; title: string; subtitle: string; icon: string }[] = [
    { sub: "online", title: "Play Online", subtitle: "Ranked & casual", icon: "⚔️" },
    { sub: "bot", title: "Play vs Bot", subtitle: "Train anytime", icon: "🤖" },
    { sub: "friend", title: "Play with Friend", subtitle: "Send an invite", icon: "👥" },
  ];

  return (
    <section
      className="home-widgets"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 16,
        padding: "16px 18px 32px",
        maxWidth: 920,
        margin: "0 auto",
        width: "100%",
        boxSizing: "border-box",
      }}
    >
      <style>{`.home-scroll-row::-webkit-scrollbar { display: none; }`}</style>

      {/* 1. řada: Profilovka, jméno a streak (celá horní řada) */}
      <button
        type="button"
        onClick={onOpenProfile}
        style={{
          ...CARD_STYLE,
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 10,
              overflow: "hidden",
              background: "#292524",
              border: "1px solid #44403c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              fontSize: 22,
              fontWeight: 700,
              color: "#d6d3d1",
            }}
          >
            {user.avatar_url ? (
              <img
                src={apiUrl(user.avatar_url)}
                alt={user.username}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              user.username.slice(0, 1).toUpperCase()
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: "#f5f5f4",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {user.username}
            </div>
            <div style={{ fontSize: 13, color: "#a3e635", marginTop: 2 }}>
              ELO {user.elo}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: 22, fontWeight: 700, color: "#fbbf24" }}>
            🔥 {streak}
          </div>
          <div style={{ fontSize: 11, color: "#a8a29e", textTransform: "uppercase", letterSpacing: 0.6 }}>
            {streak === 1 ? "day streak" : "day streak"}
          </div>
        </div>
      </button>

      {/* 2. řada: Play Online / Play vs Bot / Play with Friend / Puzzles */}
      <div className="home-scroll-row" style={ROW_STYLE}>
        {playActions.map((a) => (
          <button
            key={a.sub}
            type="button"
            onClick={() => onSelectPlay(a.sub)}
            style={{
              ...CARD_STYLE,
              flex: "1 0 155px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 6,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <span style={{ fontSize: 20 }}>{a.icon}</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: "#f5f5f4" }}>{a.title}</span>
            <span style={{ fontSize: 12, color: "#a8a29e" }}>{a.subtitle}</span>
          </button>
        ))}
      </div>

      {/* 3. řada: ELO pro timecontroly u nejhranější varianty */}
      <div>
        <div style={{ fontSize: 12, color: "#a8a29e", marginBottom: 8, paddingLeft: 2 }}>
          {topVariant} · Ratings
        </div>
        <div className="home-scroll-row" style={ROW_STYLE}>
          {timeControls.map((tc) => (
            <div
              key={tc.label}
              style={{
                ...CARD_STYLE,
                flex: "1 0 120px",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <span style={{ fontSize: 12, color: "#a8a29e" }}>{tc.label}</span>
              <span style={{ fontSize: 20, fontWeight: 700, color: "#a3e635" }}>{tc.elo}</span>
              <span style={{ fontSize: 11, color: "#78716c" }}>
                {tc.games} {tc.games === 1 ? "game" : "games"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Řada Puzzles + Puzzle Rating nad Friends */}
      <div>
        <div style={{ fontSize: 12, color: "#a8a29e", marginBottom: 8, paddingLeft: 2 }}>
          Puzzles
        </div>
        <div className="home-scroll-row" style={ROW_STYLE}>
          <button
            type="button"
            onClick={() => onOpenPuzzles?.()}
            style={{
              ...CARD_STYLE,
              flex: "1 0 155px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 6,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <span style={{ fontSize: 20 }}>🧩</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: "#f5f5f4" }}>Puzzles</span>
            <span style={{ fontSize: 12, color: "#a8a29e" }}>Sharpen tactics</span>
          </button>

          <div
            style={{
              ...CARD_STYLE,
              flex: "1 0 140px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, color: "#a8a29e" }}>Puzzle Rating</span>
            <span style={{ fontSize: 22, fontWeight: 700, color: "#a3e635" }}>
              {summary?.puzzleElo ?? 1200}
            </span>
          </div>
        </div>
      </div>

      {/* 4. řada: Friends */}
      <div>
        <div style={{ fontSize: 12, color: "#a8a29e", marginBottom: 8, paddingLeft: 2 }}>
          Friends
        </div>
        <div className="home-scroll-row" style={ROW_STYLE}>
          {friends.length === 0 ? (
            <div style={{ ...CARD_STYLE, flex: "1 0 100%", color: "#78716c", fontSize: 13 }}>
              No friends yet.
            </div>
          ) : (
            friends.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onOpenPlayerProfile(f.username)}
                style={{
                  ...CARD_STYLE,
                  minWidth: 140,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 7,
                    overflow: "hidden",
                    background: "#292524",
                    border: "1px solid #44403c",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    fontSize: 13,
                    fontWeight: 600,
                    color: "#d6d3d1",
                  }}
                >
                  {f.avatar_url ? (
                    <img
                      src={apiUrl(f.avatar_url)}
                      alt={f.username}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    f.username.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#f5f5f4",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {f.username}
                  </div>
                  <div style={{ fontSize: 11, color: "#a3e635" }}>{f.elo}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* 5. řada: Achievements (placeholder do budoucna) */}
      <div>
        <div style={{ fontSize: 12, color: "#a8a29e", marginBottom: 8, paddingLeft: 2 }}>
          Achievements
        </div>
        <div className="home-scroll-row" style={ROW_STYLE}>
          <div style={{ ...CARD_STYLE, flex: "1 0 100%", color: "#78716c", fontSize: 13 }}>
            Coming soon…
          </div>
        </div>
      </div>
    </section>
  );
}
