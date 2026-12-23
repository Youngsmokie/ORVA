"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";

type Result = { status: string; paymentStatus: string; orderId: string; orderNumber?: string; alreadyProcessed?: boolean };

export function MockPayment() {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const reference = sp.get("reference") || "";
  const [busy, setBusy] = useState<"success" | "failed" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function complete(outcome: "success" | "failed") {
    setBusy(outcome);
    setError(null);
    try {
      const res = await api<{ result: Result }>("/api/payments/mock", { method: "POST", json: { reference, outcome } });
      setResult(res.result);
      if (res.result.status === "success") {
        toast("Payment approved (mock mode).", "success");
        router.push(`/account/orders/${res.result.orderId}?paid=1`);
      } else {
        toast("Payment declined (mock mode).", "error");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not complete the mock payment.";
      setError(msg);
      toast(msg, "error");
    } finally {
      setBusy(null);
    }
  }

  if (!reference) {
    return (
      <div className="empty-state">
        <h3>Missing payment reference</h3>
        <p>We couldn&apos;t tell which payment to simulate. Return to your bag and try checkout again.</p>
        <Link href="/cart" className="btn btn-sm">
          Back to bag
        </Link>
      </div>
    );
  }

  return (
    <div className="card card-pad" style={{ maxWidth: 620, margin: "0 auto" }}>
      <span className="eyebrow">Local test mode</span>
      <h2 className="serif" style={{ fontSize: "2rem", fontWeight: 500, marginTop: 10 }}>
        Mock Paystack Checkout
      </h2>
      <p className="muted">
        Real Paystack keys are not configured, so this local mock gateway stands in for Paystack. No money moves. Choose an outcome to exercise the
        server-side payment flow.
      </p>
      <div className="notice warn small">
        <strong>Mock reference:</strong> <code>{reference}</code>
        <br />
        Mock payments are recorded with <code>split_applied = false</code> — no split is ever claimed in mock mode.
      </div>

      {error ? (
        <div className="notice danger mt-2" role="alert">
          {error}
        </div>
      ) : null}

      {result && result.status === "failed" ? (
        <div className="notice danger mt-2" role="alert">
          Payment failed. The order is marked <strong>payment failed</strong>. You can retry payment from your order page.
        </div>
      ) : null}

      <div className="flex gap-2 wrap mt-3">
        <button type="button" className="btn" onClick={() => complete("success")} disabled={busy !== null}>
          {busy === "success" ? "Approving…" : "Simulate successful payment"}
        </button>
        <button type="button" className="btn btn-outline" onClick={() => complete("failed")} disabled={busy !== null}>
          {busy === "failed" ? "Declining…" : "Simulate failed payment"}
        </button>
      </div>

      {result && result.status === "failed" && result.orderId ? (
        <div className="mt-3">
          <Link href={`/account/orders/${result.orderId}`} className="btn btn-outline btn-sm">
            Go to order to retry payment <span className="arrow">→</span>
          </Link>
          <p className="muted tiny mt-1">If you are not signed in, use your order confirmation email/details via Track order, or sign in as the buyer.</p>
        </div>
      ) : null}
    </div>
  );
}
