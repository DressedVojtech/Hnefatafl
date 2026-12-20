import { useEffect, useState } from "react";
import { searchUsers, type FriendUser } from "../api/authApi";

export type NavSection = "play" | "profile" | "history";
export type PlaySub = "online" | "bot" | "local" | "bvb";
export type ProfileSub = "elo" | "friends" | "password";

interface Props {
  isOpen: boolean;
  isMobile: boolean;
  onClose: () => void;
  activeSection: NavSection;
  playSub: PlaySub;
  profileSub: ProfileSub;
  isLoggedIn: boolean;
  incomingFriendsCount: number;
  onSelectPlay: (sub?: PlaySub) => void;
  onSelectProfile: (sub?: ProfileSub) => void;
  onSelectHistory: () => void;
  onOpenPlayerProfile: (username: string) => void;
}

export function AppSidebar({
  isOpen,
  isMobile,
  onClose,
  activeSection,
  playSub,
  profileSub,
  isLoggedIn,
  incomingFriendsCount,
  onSelectPlay,
  onSelectProfile,
  onSelectHistory,
  onOpenPlayerProfile
}: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FriendUser[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      searchUsers(trimmed)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const closeOnMobile = () => {
    if (isMobile) onClose();
  };

  const itemStyle = (active: boolean) => ({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    padding: "9px 12px",
    borderRadius: 7,
    border: "none",
    cursor: "pointer",
    textAlign: "left" as const,
    fontSize: 14,
    fontWeight: active ? 600 : 500,
    background: active ? "#2d3326" : "transparent",
    color: active ? "#bef264" : "#d6d3d1"
  });

  const subStyle = (active: boolean) => ({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    padding: "6px 12px 6px 28px",
    borderRadius: 6,
    border: "none",
    cursor: "pointer",
    textAlign: "left" as const,
    fontSize: 13,
    background: active ? "#252320" : "transparent",
    color: active ? "#a3e635" : "#a8a29e"
  });

  return (
    <>
      {isMobile && isOpen && (
        <div
          onClick={onClose}
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.6)",
            zIndex: 40
          }}
        />
      )}

      <aside
        style={{
          width: 240,
          flexShrink: 0,
          height: "100%",
          background: "#191715",
          borderRight: "1px solid #33302b",
          display: "flex",
          flexDirection: "column",
          padding: "14px 12px",
          gap: 6,
          boxSizing: "border-box",
          overflowY: "auto",
          ...(isMobile
            ? {
                position: "fixed",
                top: 0,
                left: 0,
                bottom: 0,
                zIndex: 50,
                transform: isOpen ? "translateX(0)" : "translateX(-100%)",
                transition: "transform 180ms ease-out",
                boxShadow: isOpen ? "8px 0 24px rgba(0, 0, 0, 0.45)" : "none"
              }
            : {})
        }}
      >
        {isMobile && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 4px 6px" }}>
            <span style={{ fontWeight: 700, fontSize: 14, color: "#e7e5e4" }}>Menu</span>
            <button
              type="button"
              className="btn btn-small"
              onClick={onClose}
              aria-label="Close menu"
            >
              ✕
            </button>
          </div>
        )}

        {/* Vyhledávání hráčů */}
        <div style={{ marginBottom: 6 }}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find player..."
            aria-label="Find player"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "8px 10px",
              borderRadius: 7,
              border: "1px solid #3c3934",
              background: "#141312",
              color: "#e7e5e4",
              fontSize: 13
            }}
          />
          {query.trim() !== "" && (
            <div
              style={{
                marginTop: 4,
                background: "#141312",
                border: "1px solid #3c3934",
                borderRadius: 7,
                overflow: "hidden"
              }}
            >
              {searching ? (
                <div style={{ padding: "8px 10px", fontSize: 12, color: "#a8a29e" }}>Searching...</div>
              ) : results.length === 0 ? (
                <div style={{ padding: "8px 10px", fontSize: 12, color: "#78716c" }}>No players found</div>
              ) : (
                results.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setResults([]);
                      onOpenPlayerProfile(u.username);
                      closeOnMobile();
                    }}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      width: "100%",
                      padding: "7px 10px",
                      border: "none",
                      borderBottom: "1px solid #262421",
                      background: "transparent",
                      color: "#e7e5e4",
                      fontSize: 13,
                      cursor: "pointer",
                      textAlign: "left"
                    }}
                  >
                    <span>{u.username}</span>
                    <span style={{ color: "#a3e635", fontSize: 12 }}>{u.elo}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div
          style={{
            fontSize: 11,
            textTransform: "uppercase",
            letterSpacing: 1,
            color: "#78716c",
            padding: "4px 10px 8px"
          }}
        >
          Navigation
        </div>

        {/* 1. Play */}
        <button
          style={itemStyle(activeSection === "play")}
          onClick={() => {
            onSelectPlay();
          }}
        >
          <span>1. Play</span>
        </button>
        {activeSection === "play" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBottom: 4 }}>
            <button
              style={subStyle(playSub === "online")}
              onClick={() => {
                onSelectPlay("online");
                closeOnMobile();
              }}
            >
              Play Online
            </button>
            <button
              style={subStyle(playSub === "bot")}
              onClick={() => {
                onSelectPlay("bot");
                closeOnMobile();
              }}
            >
              Play vs Bot
            </button>
            <button
              style={subStyle(playSub === "local")}
              onClick={() => {
                onSelectPlay("local");
                closeOnMobile();
              }}
            >
              Local 2 Players
            </button>
            <button
              style={subStyle(playSub === "bvb")}
              onClick={() => {
                onSelectPlay("bvb");
                closeOnMobile();
              }}
            >
              Bot vs Bot
            </button>
          </div>
        )}

        {/* 2. Profile */}
        <button
          style={itemStyle(activeSection === "profile")}
          onClick={() => {
            onSelectProfile();
          }}
        >
          <span>2. Profile</span>
          {isLoggedIn && incomingFriendsCount > 0 && (
            <span
              style={{
                background: "#a3e635",
                color: "#141312",
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 11,
                fontWeight: 700
              }}
            >
              {incomingFriendsCount}
            </span>
          )}
        </button>
        {activeSection === "profile" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBottom: 4 }}>
            <button
              style={subStyle(profileSub === "elo")}
              onClick={() => {
                onSelectProfile("elo");
                closeOnMobile();
              }}
            >
              ELO & Stats
            </button>
            <button
              style={subStyle(profileSub === "friends")}
              onClick={() => {
                onSelectProfile("friends");
                closeOnMobile();
              }}
            >
              <span>Friends</span>
              {incomingFriendsCount > 0 && (
                <span style={{ color: "#a3e635", fontWeight: 700 }}>{incomingFriendsCount}</span>
              )}
            </button>
            <button
              style={subStyle(profileSub === "password")}
              onClick={() => {
                onSelectProfile("password");
                closeOnMobile();
              }}
            >
              Password
            </button>
          </div>
        )}

        {/* 3. Game History */}
        <button
          style={itemStyle(activeSection === "history")}
          onClick={() => {
            onSelectHistory();
            closeOnMobile();
          }}
        >
          <span>3. Game History</span>
        </button>
      </aside>
    </>
  );
}
