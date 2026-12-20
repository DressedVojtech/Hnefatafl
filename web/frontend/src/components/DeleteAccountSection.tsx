import { useState, type FormEvent } from "react";
import { requestAccountDeletion } from "../api/authApi";

export function DeleteAccountSection() {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const msg = await requestAccountDeletion(password);
      setMessage(msg);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to request deletion.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      style={{
        marginTop: 24,
        padding: 16,
        borderRadius: 10,
        border: "1px solid rgba(248, 113, 113, 0.35)",
        background: "rgba(127, 29, 29, 0.14)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 16, color: "#fca5a5" }}>Delete Account</h3>
      <p style={{ margin: 0, fontSize: 13, color: "#d6d3cd", lineHeight: 1.45 }}>
        Enter your password to receive a confirmation link by email. Your account
        is only deleted after you confirm via that link. Played games stay in
        opponents' history as <strong>Deleted user</strong>.
      </p>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span>Confirm password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              border: "1px solid #3c3934",
              background: "#1c1a18",
              color: "#f5f5f4",
            }}
          />
        </label>

        {error && <div style={{ color: "#fca5a5", fontSize: 13 }}>{error}</div>}
        {message && <div style={{ color: "#bef264", fontSize: 13 }}>{message}</div>}

        <button
          type="submit"
          disabled={loading || !password}
          style={{
            alignSelf: "flex-start",
            padding: "8px 14px",
            borderRadius: 8,
            border: "1px solid rgba(248, 113, 113, 0.55)",
            background: "rgba(220, 38, 38, 0.25)",
            color: "#fecaca",
            fontWeight: 600,
            cursor: loading || !password ? "not-allowed" : "pointer",
            opacity: loading || !password ? 0.6 : 1,
          }}
        >
          {loading ? "Sending email…" : "Send deletion confirmation email"}
        </button>
      </form>
    </section>
  );
}
