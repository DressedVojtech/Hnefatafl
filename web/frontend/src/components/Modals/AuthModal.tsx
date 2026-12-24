import { useEffect, useState } from "react";
import {
  checkPendingVerification,
  forgotPassword,
  loginUser,
  registerUser,
  type AuthUser
} from "../../api/authApi";

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

export function AuthModal({ visible, onClose, onSuccess }: Props) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [waitingVerify, setWaitingVerify] = useState(false);

  useEffect(() => {
    if (!visible || !waitingVerify) return;
    const id = window.setInterval(async () => {
      try {
        const verifiedUser = await checkPendingVerification();
        if (verifiedUser) {
          setWaitingVerify(false);
          onSuccess(verifiedUser);
          onClose();
        }
      } catch {
        // tiché ignorování dočasného výpadku sítě
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [visible, waitingVerify, onSuccess, onClose]);

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === "forgot") {
        const msg = await forgotPassword(email.trim());
        setInfo(msg);
      } else if (mode === "register") {
        const res = await registerUser(username.trim(), email.trim(), password);
        setInfo(res.message + " This window will sign you in automatically once verified.");
        setWaitingVerify(true);
      } else {
        const user = await loginUser(username.trim(), password, rememberMe);
        onSuccess(user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380, width: "92%" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>
            {mode === "login" ? "Sign In" : mode === "register" ? "Create Account" : "Reset Password"}
          </h2>
          <button className="btn btn-small" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {mode !== "forgot" && (
            <label className="field">
              <span>Username</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                maxLength={24}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }}
              />
            </label>
          )}

          {(mode === "register" || mode === "forgot") && (
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }}
              />
            </label>
          )}

          {mode !== "forgot" && (
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={4}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #3c3934", background: "#211f1d", color: "#eee" }}
              />
            </label>
          )}

          {error && <div style={{ color: "#f87171", fontSize: 13 }}>{error}</div>}
          {info && <div style={{ color: "#a3e635", fontSize: 13 }}>{info}</div>}

          {mode === "login" && (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#d6d3d1", cursor: "pointer", marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              Remember me
            </label>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "login"
                ? "Sign In"
                : mode === "register"
                  ? "Register"
                  : "Send Reset Link"}
          </button>
        </form>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 13 }}>
          {mode === "login" ? (
            <>
              <button className="btn btn-small" onClick={() => { setMode("register"); setError(null); setInfo(null); }}>
                Create account
              </button>
              <button className="btn btn-small" onClick={() => { setMode("forgot"); setError(null); setInfo(null); }}>
                Forgot password?
              </button>
            </>
          ) : (
            <button className="btn btn-small" onClick={() => { setMode("login"); setError(null); setInfo(null); }}>
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
