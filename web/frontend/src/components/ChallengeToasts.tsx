import { RULES_INFO } from "../data/rulesInfo";
import type { IncomingChallenge } from "../hooks/useSocket";

interface Props { challenges: IncomingChallenge[]; onAccept: (id: string) => void; onDecline: (id: string) => void; }
const fmtTime = (s: number) => (!s ? "No limit" : s < 60 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s / 60} min`);

export function ChallengeToasts({ challenges, onAccept, onDecline }: Props) {
  if (challenges.length === 0) return null;
  return (
    <div style={{ position: "fixed", right: 20, bottom: 20, display: "flex", flexDirection: "column", gap: 10, zIndex: 1100, maxWidth: 340, width: "calc(100vw - 40px)" }}>
      {challenges.map((c) => {
        const label = c.rules === "custom" ? "Custom Rules" : (RULES_INFO[c.rules]?.title ?? c.rules);
        return (
          <div key={c.challenge_id} style={{ background: "#211f1d", border: "1px solid #4e5d38", borderRadius: 10, padding: 14, boxShadow: "0 8px 24px rgba(0,0,0,0.45)", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 13.5, lineHeight: 1.4, color: "#eee" }}>
              <strong>{c.from_username}</strong> invites you to play {label} · {fmtTime(c.time_sec)}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-small" onClick={() => onDecline(c.challenge_id)}>Decline</button>
              <button type="button" className="btn btn-small btn-primary" onClick={() => onAccept(c.challenge_id)}>Accept</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
