import { useState } from "react";
import { loginUser, registerUser, type AuthUser } from "../../api/authApi";

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

export function AuthModal({ visible, onClose, onSuccess }: Props) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!visible) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user =
        tab === "login"
          ? await loginUser(username, password)
          : await registerUser(username, password);
      setUsername("");
      setPassword("");
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 360 }}>
        <h2>{tab === "login" ? "Sign In" : "Create Account"}</h2>
        <div className="btn-row" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`btn ${tab === "login" ? "btn-primary" : ""}`}
            onClick={() => {
              setTab("login");
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn ${tab === "register" ? "btn-primary" : ""}`}
            onClick={() => {
              setTab("register");
              setError(null);
            }}
          >
            Register
          </button>
        </div>

        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="field">
            <span>Username</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={24}
              placeholder="your_nick"
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                border: "1px solid #3c3934",
                background: "#211f1d",
                color: "#eee"
              }}
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={4}
              placeholder="••••"
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                border: "1px solid #3c3934",
                background: "#211f1d",
                color: "#eee"
              }}
            />
          </label>

          {error && <div style={{ color: "#f87171", fontSize: 13 }}>{error}</div>}

          <div className="btn-row" style={{ marginTop: 6 }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Please wait..." : tab === "login" ? "Sign In" : "Create Account"}
            </button>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
