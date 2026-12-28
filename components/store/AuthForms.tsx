"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { api } from "@/lib/client";
import { passwordProblem } from "@/lib/shared";
import { useCart, useToast } from "@/components/Providers";
import { IconCheck, IconClose } from "@/components/Icons";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/account";
  return raw;
}

function GoogleButton({ next, label = "Continue with Google" }: { next: string; label?: string }) {
  const supabase = createClient("${process.env.NEXT_PUBLIC_SUPABASE_URL}", "${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return (
    <>
      <button
        type="button"
        className="btn btn-outline btn-block"
        onClick={() => {
          supabase.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: `${window.location.origin}/auth/callback`,
              // @ts-expect-error flowType is valid for signInWithOAuth
              flowType: "pkce",
            },
          });
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.1Z" />
          <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z" />
          <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.4V7H2.1a11 11 0 0 0 0 10l3.7-2.8Z" />
          <path fill="#EA4335" d="M12 5.3c1.6 0 3.1.6 4.3 1.7l3.2-3.2A10.8 10.8 0 0 0 12 1 11 11 0 0 0 2.1 7l3.7 2.8C6.7 7.2 9.1 5.3 12 5.3Z" />
        </svg>
        {label}
      </button>
      <div className="flex items-center gap-2" style={{ margin: "14px 0 4px", color: "var(--muted)" }}>
        <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
        <span className="tiny">or</span>
        <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------- login --- */
export function LoginForm({ googleEnabled = false }: { googleEnabled?: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { refresh } = useCart();
  const next = safeNext(sp.get("next"));
  const [email, setEmail] = useState(sp.get("email") || "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(sp.get("oauth_error") || null);
  const [notice, setNotice] = useState<string | null>(sp.get("reset") === "1" ? "Your password was reset. Please sign in with your new password." : sp.get("registered") === "1" ? "Account created. Please sign in." : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api("/api/auth/login", { method: "POST", json: { email, password } });
      await refresh();
      toast("Welcome back to ORVA.", "success");
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    {googleEnabled ? <GoogleButton next={next} /> : null}
    <form onSubmit={submit} noValidate>
      {notice ? <div className="notice success mb-2 small">{notice}</div> : null}
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="login-email">
          Email address
        </label>
        <input id="login-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} required autoFocus />
      </div>
      <div className="field">
        <div className="flex between items-center">
          <label className="label" htmlFor="login-pw">
            Password
          </label>
          <Link href="/forgot-password" className="small" style={{ textDecoration: "underline" }}>
            Forgot password?
          </Link>
        </div>
        <div className="input-group">
          <input id="login-pw" className="input" type={showPw ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} required />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPw((s) => !s)}>
            {showPw ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      <button type="submit" className="btn btn-block mt-2" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="muted small center mt-2" style={{ marginBottom: 0 }}>
        New to ORVA?{" "}
        <Link href={`/register${sp.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`} style={{ textDecoration: "underline" }}>
          Create an account
        </Link>
      </p>
    </form>
    </>
  );
}

/* ---------------------------------------------------------------- register --- */
export function RegisterForm({ googleEnabled = false }: { googleEnabled?: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { refresh } = useCart();
  const next = safeNext(sp.get("next") || "/account");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const pwProblem = password ? passwordProblem(password) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pwProblem) {
      setError(pwProblem);
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ devVerifyUrl?: string }>("/api/auth/register", {
        method: "POST",
        json: { firstName, lastName, email, phone, password },
      });
      await refresh();
      toast("Welcome to ORVA! Your account is ready.", "success");
      if (res.devVerifyUrl) {
        setDevVerifyUrl(res.devVerifyUrl);
        setDone(true);
      } else {
        router.push(next);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <>
        <div className="notice success mb-2">
          Your account is created and you&apos;re signed in. We&apos;ve sent a verification link to <strong>{email}</strong>.
        </div>
        <p className="muted small">
          Email delivery isn&apos;t configured on this deployment, so use the local verification link below to confirm your address.
        </p>
        {devVerifyUrl ? (
          <p style={{ wordBreak: "break-all" }}>
            <Link href={devVerifyUrl} className="btn btn-sm">
              Verify my email <span className="arrow">→</span>
            </Link>
          </p>
        ) : null}
        <div className="flex gap-2 wrap mt-2">
          <Link href={next} className="btn btn-outline btn-sm">
            Continue to my account
          </Link>
          <Link href="/shop" className="btn btn-ghost btn-sm">
            Start shopping
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
    {googleEnabled ? <GoogleButton next={next} label="Sign up with Google" /> : null}
    <form onSubmit={submit} noValidate>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="form-grid">
        <div className="field">
          <label className="label" htmlFor="reg-first">
            First name
          </label>
          <input id="reg-first" className="input" autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={80} required />
        </div>
        <div className="field">
          <label className="label" htmlFor="reg-last">
            Last name
          </label>
          <input id="reg-last" className="input" autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={80} required />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="reg-email">
          Email address
        </label>
        <input id="reg-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} required />
        <span className="hint">If you checked out as a guest with this email, your account will claim that order history.</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="reg-phone">
          Phone number (optional)
        </label>
        <input id="reg-phone" className="input" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />
      </div>
      <div className="field">
        <label className="label" htmlFor="reg-pw">
          Password
        </label>
        <div className="input-group">
          <input id="reg-pw" className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} required />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPw((s) => !s)}>
            {showPw ? "Hide" : "Show"}
          </button>
        </div>
        <span className="hint">At least 8 characters, including letters and numbers.</span>
        {pwProblem ? <span className="field-error">{pwProblem}</span> : null}
      </div>
      <button type="submit" className="btn btn-block mt-2" disabled={busy}>
        {busy ? "Creating your account…" : "Create account"}
      </button>
      <p className="muted tiny mt-2">
        By creating an account you agree to our <Link href="/policies/terms">Terms</Link> and <Link href="/policies/privacy">Privacy Policy</Link>.
      </p>
      <p className="muted small center" style={{ marginBottom: 0 }}>
        Already have an account?{" "}
        <Link href={`/login${sp.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`} style={{ textDecoration: "underline" }}>
          Sign in
        </Link>
      </p>
    </form>
    </>
  );
}

/* ---------------------------------------------------------------- forgot --- */
export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ message: string; devResetUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ message: string; devResetUrl?: string }>("/api/auth/forgot-password", { method: "POST", json: { email } });
      setSent(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset instructions.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <>
        <div className="notice success mb-2">{sent.message}</div>
        {sent.devResetUrl ? (
          <div className="notice warn small">
            Email delivery isn&apos;t configured on this deployment. Use this one-time reset link (valid for 30 minutes):{" "}
            <Link href={sent.devResetUrl} style={{ textDecoration: "underline", wordBreak: "break-all" }}>
              Reset my password
            </Link>
          </div>
        ) : null}
        <Link href="/login" className="btn btn-outline btn-block mt-2">
          Back to sign in
        </Link>
      </>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="muted small">Enter the email address on your account (including guest checkout records) and we&apos;ll send a reset link.</p>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="fp-email">
          Email address
        </label>
        <input id="fp-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} required autoFocus />
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <p className="muted small center mt-2" style={{ marginBottom: 0 }}>
        <Link href="/login" style={{ textDecoration: "underline" }}>
          ← Back to sign in
        </Link>
      </p>
    </form>
  );
}

/* ----------------------------------------------------------------- reset --- */
export function ResetForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pwProblem = password ? passwordProblem(password) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pwProblem) return setError(pwProblem);
    if (password !== confirm) return setError("The passwords do not match.");
    setBusy(true);
    try {
      await api("/api/auth/reset-password", { method: "POST", json: { token, password } });
      router.push("/login?reset=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="notice danger">
        This reset link is missing its token. <Link href="/forgot-password">Request a new reset link</Link>.
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="rp-pw">
          New password
        </label>
        <div className="input-group">
          <input id="rp-pw" className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} required autoFocus />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPw((s) => !s)}>
            {showPw ? "Hide" : "Show"}
          </button>
        </div>
        <span className="hint">At least 8 characters, including letters and numbers.</span>
        {pwProblem ? <span className="field-error">{pwProblem}</span> : null}
      </div>
      <div className="field">
        <label className="label" htmlFor="rp-confirm">
          Confirm new password
        </label>
        <input id="rp-confirm" className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} required />
        {confirm && confirm !== password ? <span className="field-error">The passwords do not match.</span> : null}
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Updating password…" : "Update password"}
      </button>
    </form>
  );
}

/* ---------------------------------------------------------- verify email --- */
export function VerifyEmailClient({ signedIn }: { signedIn: boolean }) {
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [state, setState] = useState<"loading" | "ok" | "invalid" | "idle">(token ? "loading" : "idle");
  const [message, setMessage] = useState(token ? "Confirming your email address…" : "Open the verification link from your email to confirm your address.");
  const [resending, setResending] = useState(false);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api<{ message: string }>("/api/auth/verify-email", { method: "POST", json: { token } })
      .then((res) => {
        setState("ok");
        setMessage(res.message || "Your email address has been verified.");
      })
      .catch((err) => {
        setState("invalid");
        setMessage(err instanceof Error ? err.message : "This verification link is invalid or has expired.");
      });
  }, [token]);

  async function resend() {
    setResending(true);
    setDevUrl(null);
    try {
      const res = await api<{ message: string; devVerifyUrl?: string }>("/api/auth/verify-email", { method: "PUT", json: {} });
      setMessage(res.message);
      if (res.devVerifyUrl) {
        setDevUrl(res.devVerifyUrl);
        try {
          const u = new URL(res.devVerifyUrl);
          window.history.replaceState(null, "", `/verify-email?token=${encodeURIComponent(u.searchParams.get("token") || "")}`);
        } catch {
          /* ignore */
        }
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not resend the verification email.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div style={{ textAlign: "center" }}>
      <span className={`check-dot ${state === "ok" ? "good" : state === "invalid" ? "bad" : state === "loading" ? "" : "warn"}`} style={{ width: 60, height: 60, margin: "0 auto 14px" }}>
        {state === "loading" ? <span className="spinner" /> : state === "ok" ? <IconCheck size={28} /> : <IconClose size={26} />}
      </span>
      <h2 className="serif" style={{ fontSize: "1.9rem", fontWeight: 500, margin: "0 0 6px" }}>
        {state === "ok" ? "Email verified" : state === "invalid" ? "Link not valid" : state === "loading" ? "Verifying…" : "Verify your email"}
      </h2>
      <p className="muted">{message}</p>
      {devUrl ? (
        <div className="notice warn small" style={{ textAlign: "left" }}>
          Email delivery is not configured. Local verification link:{" "}
          <Link href={devUrl} style={{ textDecoration: "underline", wordBreak: "break-all" }}>
            Verify my email
          </Link>
        </div>
      ) : null}
      <div className="flex gap-2 wrap mt-3" style={{ justifyContent: "center" }}>
        {signedIn && state !== "ok" ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={resend} disabled={resending}>
            {resending ? "Sending…" : "Resend verification email"}
          </button>
        ) : null}
        {state === "ok" ? (
          <Link href="/account" className="btn btn-sm">
            Go to my account <span className="arrow">→</span>
          </Link>
        ) : (
          <Link href={signedIn ? "/account" : "/login"} className="btn btn-outline btn-sm">
            {signedIn ? "Back to account" : "Sign in"}
          </Link>
        )}
        <Link href="/shop" className="btn btn-ghost btn-sm">
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
