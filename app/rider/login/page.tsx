"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export default function RiderLoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api("/api/rider/auth", { method: "POST", json: { action: "login", identifier, password } });
      router.push("/rider");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-badge">ORVA<span>.</span></div>
        <span className="eyebrow no-line">Rider portal</span>
        <h1 className="serif" style={{ marginTop: 8 }}>Rider sign in.</h1>
        <p className="muted small">Sign in with the email or phone number registered by ORVA operations to see your assigned deliveries.</p>
        {error ? <div className="notice danger mb-2 small" role="alert">{error}</div> : null}
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label className="label" htmlFor="rider-id">Email or phone number</label>
            <input id="rider-id" className="input" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" placeholder="rider@example.com or 024 000 0000" required />
          </div>
          <div className="field">
            <label className="label" htmlFor="rider-pw">Password</label>
            <input id="rider-pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          <button type="submit" className="btn btn-block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="muted tiny" style={{ marginTop: 16 }}>
          Riders are invited by ORVA operations. If you do not have login details, contact the ORVA team.
        </p>
        <p className="small" style={{ marginTop: 10 }}>
          <Link href="/" style={{ textDecoration: "underline" }}>← Back to ORVA</Link>
        </p>
      </div>
    </div>
  );
}
