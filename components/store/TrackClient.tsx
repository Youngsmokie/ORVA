"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function TrackClient() {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ orderId: string }>("/api/orders/lookup", { method: "POST", json: { orderNumber, email } });
      router.push(`/account/orders/${res.orderId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't find that order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card card-pad" style={{ maxWidth: 620, margin: "0 auto" }}>
      <h2 className="serif" style={{ fontSize: "1.8rem", fontWeight: 500, marginTop: 0 }}>
        Find your order
      </h2>
      <p className="muted small">Your order number looks like <strong>ORV-1001</strong> and is in your confirmation email.</p>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label className="label" htmlFor="tr-num">
            Order number
          </label>
          <input id="tr-num" className="input" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="ORV-1001" autoCapitalize="characters" maxLength={40} required />
        </div>
        <div className="field">
          <label className="label" htmlFor="tr-email">
            Email used at checkout
          </label>
          <input id="tr-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" maxLength={160} required />
        </div>
        <button type="submit" className="btn btn-block" disabled={busy}>
          {busy ? "Looking up your order…" : "Track order"}
        </button>
      </form>
      <p className="muted small mt-3" style={{ marginBottom: 0 }}>
        Prefer to see everything in one place?{" "}
        <Link href="/login?next=/account/orders" style={{ textDecoration: "underline" }}>
          Sign in to your account
        </Link>{" "}
        to view all orders, addresses and reviews.
      </p>
    </div>
  );
}
