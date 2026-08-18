"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sprout, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const T = {
  bg: "#071426", surface: "#0D1D33", primary: "#4DA3FF", growth: "#5EEAD4",
  text: "#F4F7FB", muted: "#9AA9BC", border: "rgba(255,255,255,0.08)",
  surface2: "rgba(255,255,255,0.04)", warning: "#F5C451",
};

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isSignup = mode === "signup";

  async function submit() {
    setError(null);
    setNotice(null);
    if (!email || !password) {
      setError("Enter your email and a password.");
      return;
    }
    if (isSignup && password.length < 6) {
      setError("Use at least 6 characters for your password.");
      return;
    }
    setBusy(true);
    try {
      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo:
              typeof window !== "undefined"
                ? `${window.location.origin}/auth/callback`
                : undefined,
          },
        });
        if (error) throw error;
        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setNotice(
            "Almost there — check your email to confirm your account, then sign in.",
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push("/");
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const input: React.CSSProperties = {
    width: "100%", padding: "13px 14px", borderRadius: 12, fontSize: 15,
    background: T.surface2, color: T.text, border: `1px solid ${T.border}`,
    marginTop: 6,
  };
  const labelStyle: React.CSSProperties = {
    color: T.muted, fontSize: 12, fontWeight: 600, letterSpacing: 0.3,
  };

  return (
    <div
      style={{
        background: T.bg, color: T.text, minHeight: "100vh",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
        fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif",
      }}
    >
      <div style={{ width: "min(420px, 100%)" }}>
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <div
            style={{
              width: 60, height: 60, borderRadius: 18, margin: "0 auto 12px",
              display: "grid", placeItems: "center",
              background: `radial-gradient(circle at 50% 30%, ${T.growth}33, ${T.surface})`,
              border: `1px solid ${T.border}`,
            }}
          >
            <Sprout size={30} color={T.growth} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800 }}>WinBud</div>
          <div style={{ color: T.muted, fontSize: 14 }}>Your progress. Your next move.</div>
        </div>

        <div
          style={{
            background: T.surface, border: `1px solid ${T.border}`,
            borderRadius: 20, padding: 22,
          }}
        >
          <h1 style={{ fontSize: 20, fontWeight: 800, marginBottom: 4 }}>
            {isSignup ? "Create your account" : "Welcome back"}
          </h1>
          <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>
            {isSignup
              ? "For 400-level medical students. You'll get your own copy of the MED400 syllabus."
              : "Sign in to pick up where you left off."}
          </p>

          <label style={labelStyle}>
            EMAIL
            <input
              style={input} type="email" autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@university.edu"
            />
          </label>
          <div style={{ height: 12 }} />
          <label style={labelStyle}>
            PASSWORD
            <input
              style={input} type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              value={password} onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder={isSignup ? "At least 6 characters" : "Your password"}
            />
          </label>

          {error && (
            <div style={{ color: T.warning, fontSize: 13, marginTop: 12 }}>{error}</div>
          )}
          {notice && (
            <div style={{ color: T.growth, fontSize: 13, marginTop: 12 }}>{notice}</div>
          )}

          <button
            className="wb-tap" onClick={submit} disabled={busy}
            style={{
              width: "100%", marginTop: 18, padding: 14, borderRadius: 14, border: "none",
              background: T.primary, color: "#fff", fontWeight: 800, fontSize: 15,
              cursor: "pointer", opacity: busy ? 0.7 : 1,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            {busy && <Loader2 size={18} style={{ animation: "wbSpin 1s linear infinite" }} />}
            {isSignup ? "Create account" : "Sign in"}
          </button>
        </div>

        <div style={{ textAlign: "center", marginTop: 16, fontSize: 14, color: T.muted }}>
          {isSignup ? (
            <>
              Already have an account?{" "}
              <Link href="/login" style={{ color: T.primary, fontWeight: 700 }}>Sign in</Link>
            </>
          ) : (
            <>
              New here?{" "}
              <Link href="/signup" style={{ color: T.primary, fontWeight: 700 }}>Create an account</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
