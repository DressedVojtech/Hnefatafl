import { useEffect, useState, type FormEvent } from "react";
import {
  checkDeleteAccountToken,
  confirmAccountDeletion,
  resetPassword,
} from "../api/authApi";

interface Props {
  enableReset: boolean;
}

const cardStyle = {
  width: "min(440px, calc(100vw - 32px))",
  background: "#262320",
  border: "1px solid #3c3934",
  borderRadius: 12,
  padding: 24,
  display: "flex",
  flexDirection: "column" as const,
  gap: 14,
  color: "#f5f5f4",
};

const overlayStyle = {
  position: "fixed" as const,
  inset: 0,
  zIndex: 1000,
  background: "rgba(15, 14, 12, 0.92)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

function clearParam(name: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete(name);
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}

export function EmailActionOverlays({ enableReset }: Props) {
  const [deleteToken, setDeleteToken] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("delete_account")
  );
  const [delState, setDelState] = useState<"loading" | "ready" | "working" | "done" | "error">("loading");
  const [delUsername, setDelUsername] = useState("");
  const [delMsg, setDelMsg] = useState("");

  const [resetToken, setResetToken] = useState<string | null>(() =>
    enableReset ? new URLSearchParams(window.location.search).get("reset") : null
  );
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [resetState, setResetState] = useState<"ready" | "working" | "done">("ready");
  const [resetErr, setResetErr] = useState<string | null>(null);

  useEffect(() => {
    if (!deleteToken) return;
    let cancelled = false;
    setDelState("loading");
    checkDeleteAccountToken(deleteToken)
      .then((uname) => {
        if (cancelled) return;
        setDelUsername(uname);
        setDelState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setDelMsg(err instanceof Error ? err.message : "Deletion link is invalid or expired.");
        setDelState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [deleteToken]);

  if (deleteToken) {
    return (
      <div style={overlayStyle}>
        <div style={cardStyle}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Confirm Account Deletion</h2>
          {delState === "loading" && <div style={{ color: "#a8a29e" }}>Checking link…</div>}
          {delState === "error" && (
            <>
              <div style={{ color: "#fca5a5", fontSize: 14 }}>{delMsg}</div>
              <button
                type="button"
                onClick={() => {
                  clearParam("delete_account");
                  setDeleteToken(null);
                }}
                style={{ padding: "8px 14px", borderRadius: 8, cursor: "pointer" }}
              >
                Close
              </button>
            </>
          )}
          {(delState === "ready" || delState === "working") && (
            <>
              <p style={{ margin: 0, fontSize: 14, color: "#d6d3cd", lineHeight: 1.5 }}>
                You are about to permanently delete account <strong>{delUsername}</strong>.
                This cannot be undone.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  disabled={delState === "working"}
                  onClick={() => {
                    clearParam("delete_account");
                    setDeleteToken(null);
                  }}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 8,
                    border: "1px solid #44403c",
                    background: "transparent",
                    color: "#e7e5e4",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={delState === "working"}
                  onClick={async () => {
                    setDelState("working");
                    try {
                      const msg = await confirmAccountDeletion(deleteToken);
                      clearParam("delete_account");
                      setDelMsg(msg);
                      setDelState("done");
                    } catch (err) {
                      setDelMsg(err instanceof Error ? err.message : "Failed to delete account.");
                      setDelState("error");
                    }
                  }}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 8,
                    border: "1px solid #dc2626",
                    background: "#b91c1c",
                    color: "#fff",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {delState === "working" ? "Deleting…" : "Permanently delete"}
                </button>
              </div>
            </>
          )}
          {delState === "done" && (
            <>
              <div style={{ color: "#bef264", fontSize: 14 }}>{delMsg}</div>
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/";
                }}
                style={{ padding: "8px 14px", borderRadius: 8, cursor: "pointer" }}
              >
                Back to Hnefatafl
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (resetToken) {
    const handleReset = async (e: FormEvent) => {
      e.preventDefault();
      setResetErr(null);
      if (newPw.length < 4) {
        setResetErr("Password must be at least 4 characters.");
        return;
      }
      if (newPw !== confirmPw) {
        setResetErr("Passwords do not match.");
        return;
      }
      setResetState("working");
      try {
        await resetPassword(resetToken, newPw);
        clearParam("reset");
        setResetState("done");
      } catch (err) {
        setResetErr(err instanceof Error ? err.message : "Reset failed.");
        setResetState("ready");
      }
    };

    return (
      <div style={overlayStyle}>
        <div style={cardStyle}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Set New Password</h2>
          {resetState === "done" ? (
            <>
              <div style={{ color: "#bef264", fontSize: 14 }}>
                Password updated. You can now log in with your new password.
              </div>
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/";
                }}
                style={{ padding: "8px 14px", borderRadius: 8, cursor: "pointer" }}
              >
                Back to Hnefatafl
              </button>
            </>
          ) : (
            <form onSubmit={handleReset} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                type="password"
                placeholder="New password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                required
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid #3c3934",
                  background: "#1c1a18",
                  color: "#f5f5f4",
                }}
              />
              <input
                type="password"
                placeholder="Confirm new password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                required
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid #3c3934",
                  background: "#1c1a18",
                  color: "#f5f5f4",
                }}
              />
              {resetErr && <div style={{ color: "#fca5a5", fontSize: 13 }}>{resetErr}</div>}
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => {
                    clearParam("reset");
                    setResetToken(null);
                  }}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 8,
                    border: "1px solid #44403c",
                    background: "transparent",
                    color: "#e7e5e4",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetState === "working"}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 8,
                    border: 0,
                    background: "#65a30d",
                    color: "#0c0a09",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {resetState === "working" ? "Saving…" : "Save password"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return null;
}
