import type { AuthUser } from "../api/authApi";

interface Props {
  user: AuthUser | null;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

export function AccountBar({ user, onOpenAuth, onOpenProfile, onLogout }: Props) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "10px 20px",
        background: "#211f1d",
        borderBottom: "1px solid #3c3934",
        color: "#e6e2dc",
        fontSize: 14
      }}
    >
      <div style={{ fontWeight: 700, letterSpacing: 0.4 }}>Hnefatafl</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {user ? (
          <>
            <button
              className="btn btn-small"
              onClick={onOpenProfile}
              style={{ color: "#a3e635", fontWeight: 600 }}
              title="Open Profile, Change Password & Friends"
            >
              {user.username} ({user.elo})
            </button>
            <button className="btn btn-small" onClick={onLogout}>
              Log out
            </button>
          </>
        ) : (
          <>
            <span style={{ color: "#9ca3af" }}>Guest</span>
            <button className="btn btn-small btn-primary" onClick={onOpenAuth}>
              Sign in / Register
            </button>
          </>
        )}
      </div>
    </div>
  );
}
