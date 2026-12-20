import { useEffect, useState } from "react";
import type { AuthUser } from "../api/authApi";
import { GUEST_STORAGE_EVENT, formatElo, getGuestElo } from "../utils/guestElo";

interface Props {
  onGoHome?: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

export function AccountBar({
  onGoHome,
  user,
  onOpenAuth,
  onOpenProfile,
  onLogout,
}: Props) {
  const [guest, setGuest] = useState(() => getGuestElo());

  useEffect(() => {
    const sync = () => setGuest(getGuestElo());
    window.addEventListener(GUEST_STORAGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(GUEST_STORAGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const userGames = user ? (user.wins ?? 0) + (user.losses ?? 0) + (user.draws ?? 0) : 0;

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "10px 20px",
        background: "#211f1d",
        color: "#e6e2dc",
        fontSize: 14,
      }}
    >
      <button
        type="button"
        onClick={() => onGoHome?.()}
        style={{
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          fontWeight: 700,
          fontSize: 16,
          color: "#f5f5f4",
          letterSpacing: 0.4,
        }}
      >
        Hnefatafl
      </button>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {user ? (
          <>
            <button
              className="btn btn-small"
              onClick={onOpenProfile}
              style={{ color: "#a3e635", fontWeight: 600 }}
              title="Open Profile, Profile Management & Friends"
            >
              {user.username} ({formatElo(user.elo, userGames)})
            </button>
            <button className="btn btn-small" onClick={onLogout}>
              Log out
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-small"
              onClick={onOpenProfile}
              style={{ color: "#d6d3cd" }}
              title="Open local Guest Profile & Game History"
            >
              Guest ({formatElo(guest.rating, guest.gamesPlayed)})
            </button>
            <button className="btn btn-small btn-primary" onClick={onOpenAuth}>
              Sign in / Register
            </button>
          </>
        )}
      </div>
    </div>
  );
}
