import { useEffect, useState } from "react";
import {
  GUEST_STORAGE_EVENT,
  getGuestConsent,
  setGuestConsent,
  type GuestConsent,
} from "../utils/guestElo";

interface Props {
  isGuest: boolean;
}

export function GuestConsentBanner({ isGuest }: Props) {
  const [consent, setConsent] = useState<GuestConsent>(() => getGuestConsent());

  useEffect(() => {
    const sync = () => setConsent(getGuestConsent());
    window.addEventListener(GUEST_STORAGE_EVENT, sync);
    return () => window.removeEventListener(GUEST_STORAGE_EVENT, sync);
  }, []);

  if (!isGuest || consent !== null) return null;

  return (
    <div
      role="dialog"
      aria-label="Guest local storage consent"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 900,
        maxWidth: 680,
        margin: "0 auto",
        padding: "14px 16px",
        borderRadius: 10,
        background: "#262320",
        border: "1px solid #44403c",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.55)",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        color: "#e7e5e4",
        fontSize: 13,
      }}
    >
      <div style={{ flex: "1 1 320px", lineHeight: 1.45 }}>
        <strong style={{ color: "#f5f5f4" }}>Save Guest stats locally?</strong>{" "}
        Allow cookies and browser storage so your Guest ELO and game history stay
        saved in your Profile on this device. No data is sent to the server.
      </div>
      <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => setGuestConsent("declined")}
        >
          Decline
        </button>
        <button
          type="button"
          className="btn btn-small btn-primary"
          onClick={() => setGuestConsent("accepted")}
        >
          Accept
        </button>
      </div>
    </div>
  );
}
