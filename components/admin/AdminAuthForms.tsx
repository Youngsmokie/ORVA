"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, ClientError } from "@/lib/client";
import { passwordProblem } from "@/lib/shared";

function Err({ msg }: { msg?: string | null }) {
  return msg ? (
    <div className="notice danger mb-2" role="alert">
      {msg}
    </div>
  ) : null;
}

/* ---------------------------------------------------------------- setup --- */
export function AdminSetupForm() {
  const [f, setF] = useState({ setupToken: "", name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pwProblem = f.password ? passwordProblem(f.password) : null;
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pwProblem) return setError(pwProblem);
    setBusy(true);
    try {
      await api("/api/admin/auth", { method: "POST", json: { action: "setup", ...f } });
      window.location.href = "/admin";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete setup.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Err msg={error} />
      <div className="field">
        <label className="label" htmlFor="as-token">
          One-time setup token *
        </label>
        <input id="as-token" className="input" value={f.setupToken} onChange={(e) => set("setupToken", e.target.value)} autoComplete="off" placeholder="ADMIN_SETUP_TOKEN from your server environment" required />
        <span className="hint">Found in your server environment as ADMIN_SETUP_TOKEN, or in data/admin-setup-token.txt on first boot. It only works until the first administrator exists.</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="as-name">
          Full name *
        </label>
        <input id="as-name" className="input" value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" maxLength={100} required />
      </div>
      <div className="field">
        <label className="label" htmlFor="as-email">
          Work email *
        </label>
        <input id="as-email" className="input" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" maxLength={200} required />
      </div>
      <div className="field">
        <label className="label" htmlFor="as-pw">
          Password *
        </label>
        <input id="as-pw" className="input" type="password" value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" maxLength={128} required />
        <span className="hint">At least 8 characters, with letters and numbers.</span>
        {pwProblem ? <span className="field-error">{pwProblem}</span> : null}
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Creating administrator…" : "Create super admin account"}
      </button>
      <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
        The first account is always a super admin. You can enable two-factor authentication and add team members once you are signed in.
      </p>
    </form>
  );
}

/* ---------------------------------------------------------------- login --- */
export function AdminLoginForm() {
  const sp = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(sp.get("reset") ? null : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api("/api/admin/auth", { method: "POST", json: { action: "login", email, password, totp: totp || undefined } });
      window.location.href = "/admin";
    } catch (err) {
      if (err instanceof ClientError && err.status === 428) {
        setNeedTotp(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Could not sign in.");
      }
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {sp.get("reset") ? <div className="notice success mb-2">Your password was updated. Sign in with your new password.</div> : null}
      <Err msg={error} />
      <div className="field">
        <label className="label" htmlFor="al-email">
          Email
        </label>
        <input id="al-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" maxLength={200} required autoFocus />
      </div>
      <div className="field">
        <div className="flex between items-center">
          <label className="label" htmlFor="al-pw">
            Password
          </label>
          <Link href="/admin/forgot-password" className="small" style={{ textDecoration: "underline" }}>
            Forgot password?
          </Link>
        </div>
        <input id="al-pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} required />
      </div>
      {needTotp ? (
        <div className="field">
          <label className="label" htmlFor="al-totp">
            Authenticator code (6 digits)
          </label>
          <input id="al-totp" className="input" inputMode="numeric" value={totp} onChange={(e) => setTotp(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} autoComplete="one-time-code" placeholder="123456" maxLength={6} autoFocus required />
        </div>
      ) : null}
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Signing in…" : "Sign in to admin"}
      </button>
      <p className="muted tiny center mt-2" style={{ marginBottom: 0 }}>
        Protected area. All sign-in attempts and admin actions are logged.
      </p>
    </form>
  );
}

/* --------------------------------------------------------------- forgot --- */
export function AdminForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ message: string; devResetUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ message: string; devResetUrl?: string }>("/api/admin/auth", { method: "POST", json: { action: "forgot-password", email } });
      setSent(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request a reset.");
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
            Email delivery isn&apos;t configured. Use this one-time admin reset link (valid 30 minutes):{" "}
            <Link href={sent.devResetUrl} style={{ textDecoration: "underline", wordBreak: "break-all" }}>
              Reset my admin password
            </Link>
          </div>
        ) : null}
        <Link href="/admin/login" className="btn btn-outline btn-block mt-2">
          Back to admin sign in
        </Link>
      </>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Err msg={error} />
      <div className="field">
        <label className="label" htmlFor="af-email">
          Admin email
        </label>
        <input id="af-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={200} required autoFocus />
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <p className="muted small center mt-2" style={{ marginBottom: 0 }}>
        <Link href="/admin/login" style={{ textDecoration: "underline" }}>
          ← Back to admin sign in
        </Link>
      </p>
    </form>
  );
}

/* ---------------------------------------------------------------- reset --- */
export function AdminResetForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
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
      await api("/api/admin/auth", { method: "POST", json: { action: "reset-password", token, password } });
      router.push("/admin/login?reset=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="notice danger">
        This reset link is missing its token. <Link href="/admin/forgot-password">Request a new reset link</Link>.
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Err msg={error} />
      <div className="field">
        <label className="label" htmlFor="ar-pw">
          New password
        </label>
        <input id="ar-pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" maxLength={128} required autoFocus />
        <span className="hint">At least 8 characters, with letters and numbers.</span>
        {pwProblem ? <span className="field-error">{pwProblem}</span> : null}
      </div>
      <div className="field">
        <label className="label" htmlFor="ar-cf">
          Confirm new password
        </label>
        <input id="ar-cf" className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={128} required />
        {confirm && confirm !== password ? <span className="field-error">The passwords do not match.</span> : null}
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Updating…" : "Update admin password"}
      </button>
    </form>
  );
}
