import { useEffect, useRef, useState } from "react";
import { verifyEmail, type AuthUser } from "../api/authApi";

interface Props {
  token: string;
  onVerified: (user: AuthUser) => void;
  onContinue: () => void;
}

export function VerifyEmailPage({ token, onVerified, onContinue }: Props) {
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("Verifying your email address...");
  const calledRef = useRef(false);

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;
    let active = true;
    verifyEmail(token)
      .then((user) => {
        if (!active) return;
        setStatus("ok");
        setMessage("Your email has been verified and your account is now active!");
        onVerified(user);
      })
      .catch((err) => {
        if (!active) return;
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Verification link is invalid or expired.");
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <section className="setup-screen" style={{ alignItems: "center", justifyContent: "center" }}>
      <div className="setup-card" style={{ maxWidth: 460, width: "92%", textAlign: "center" }}>
        <h1 style={{ marginTop: 0 }}>
          {status === "loading" ? "Verifying Email..." : status === "ok" ? "Email Verified" : "Verification Failed"}
        </h1>
        <p style={{ color: status === "error" ? "#f87171" : status === "ok" ? "#a3e635" : "#d6d3d1", margin: "16px 0 24px" }}>
          {message}
        </p>
        {status !== "loading" && (
          <button className="btn btn-primary" onClick={onContinue}>
            Continue to Hnefatafl
          </button>
        )}
      </div>
    </section>
  );
}
