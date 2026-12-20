export type NavSection = "play" | "profile" | "history";
export type PlaySub = "online" | "bot" | "local" | "bvb";
export type ProfileSub = "elo" | "friends" | "password";

interface Props {
  activeSection: NavSection;
  playSub: PlaySub;
  profileSub: ProfileSub;
  isLoggedIn: boolean;
  incomingFriendsCount: number;
  onSelectPlay: (sub?: PlaySub) => void;
  onSelectProfile: (sub?: ProfileSub) => void;
  onSelectHistory: () => void;
}

export function AppSidebar({
  activeSection,
  playSub,
  profileSub,
  isLoggedIn,
  incomingFriendsCount,
  onSelectPlay,
  onSelectProfile,
  onSelectHistory
}: Props) {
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
        overflowY: "auto"
      }}
    >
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
      <button style={itemStyle(activeSection === "play")} onClick={() => onSelectPlay()}>
        <span>1. Play</span>
      </button>
      {activeSection === "play" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBottom: 4 }}>
          <button style={subStyle(playSub === "online")} onClick={() => onSelectPlay("online")}>
            Play Online
          </button>
          <button style={subStyle(playSub === "bot")} onClick={() => onSelectPlay("bot")}>
            Play vs Bot
          </button>
          <button style={subStyle(playSub === "local")} onClick={() => onSelectPlay("local")}>
            Local 2 Players
          </button>
          <button style={subStyle(playSub === "bvb")} onClick={() => onSelectPlay("bvb")}>
            Bot vs Bot
          </button>
        </div>
      )}

      {/* 2. Profile */}
      <button style={itemStyle(activeSection === "profile")} onClick={() => onSelectProfile()}>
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
          <button style={subStyle(profileSub === "elo")} onClick={() => onSelectProfile("elo")}>
            ELO & Stats
          </button>
          <button style={subStyle(profileSub === "friends")} onClick={() => onSelectProfile("friends")}>
            <span>Friends</span>
            {incomingFriendsCount > 0 && (
              <span style={{ color: "#a3e635", fontWeight: 700 }}>{incomingFriendsCount}</span>
            )}
          </button>
          <button style={subStyle(profileSub === "password")} onClick={() => onSelectProfile("password")}>
            Password
          </button>
        </div>
      )}

      {/* 3. Game History */}
      <button style={itemStyle(activeSection === "history")} onClick={onSelectHistory}>
        <span>3. Game History</span>
      </button>
    </aside>
  );
}
