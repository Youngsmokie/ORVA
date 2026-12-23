"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney } from "@/lib/shared";
import { IconCheck, IconClose } from "@/components/Icons";

type Result = {
  status: string;
  paymentStatus: string;
  orderId: string;
  orderNumber?: string;
  alreadyProcessed?: boolean;
  splitApplied?: boolean;
  gateway?: string;
  allocations?: { beneficiary: string; vendorName?: string; amountMinor: number; subaccount?: string | null; status: string }[];
};

export function PaymentCallback() {
  const router = useRouter();
  const sp = useSearchParams();
  const reference = sp.get("reference") || sp.get("trxref") || "";
  const [state, setState] = useState<"loading" | "success" | "failed" | "pending" | "error">("loading");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(false);

  const verify = useCallback(async () => {
    if (!reference) {
      setState("error");
      setError("No payment reference was provided in the return link.");
      return;
    }
    setState("loading");
    setError(null);
    try {
      const res = await api<{ result: Result }>("/api/payments/verify", { method: "POST", json: { reference } });
      setResult(res.result);
      if (res.result.status === "success") setState("success");
      else if (res.result.status === "failed") setState("failed");
      else setState("pending");
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : "We could not verify this payment right now.");
    }
  }, [reference]);

  useEffect(() => {
    verify();
  }, [verify, attempt]);

  return (
    <div className="card card-pad" style={{ maxWidth: 620, margin: "0 auto", textAlign: "center" }}>
      {state === "loading" ? (
        <>
          <span className="spinner" />
          <h2 className="serif" style={{ fontSize: "2rem", fontWeight: 500, marginTop: 12 }}>
            Verifying your payment…
          </h2>
          <p className="muted">Please keep this page open while we confirm the transaction with Paystack on our server.</p>
        </>
      ) : null}

      {state === "success" && result ? (
        <>
          <span className="check-dot good" style={{ width: 64, height: 64, margin: "0 auto 14px" }}>
            <IconCheck size={30} />
          </span>
          <h2 className="serif" style={{ fontSize: "2.1rem", fontWeight: 500 }}>
            Payment confirmed
          </h2>
          <p className="muted">
            Thank you! Your order <strong>{result.orderNumber}</strong> is paid. A receipt has been sent to your email.
          </p>
          <div className="notice success small mt-2" style={{ textAlign: "left" }}>
            Verified server-side with the payment provider. Reference: <code>{reference}</code>
            {result.alreadyProcessed ? " (already verified earlier — no duplicate charge)." : "."}
          </div>
          <div className="mt-3 flex gap-2 wrap" style={{ justifyContent: "center" }}>
            <Link href={`/account/orders/${result.orderId}`} className="btn">
              View your order <span className="arrow">→</span>
            </Link>
            <Link href="/shop" className="btn btn-outline">
              Continue shopping
            </Link>
          </div>
        </>
      ) : null}

      {state === "failed" ? (
        <>
          <span className="check-dot bad" style={{ width: 64, height: 64, margin: "0 auto 14px" }}>
            <IconClose size={28} />
          </span>
          <h2 className="serif" style={{ fontSize: "2.1rem", fontWeight: 500 }}>
            Payment not completed
          </h2>
          <p className="muted">
            The payment was not successful{result?.gateway ? ` (${result.gateway})` : ""}. You have not been charged for this attempt. Your order has been saved and you can retry payment from the order page.
          </p>
          <div className="mt-3 flex gap-2 wrap" style={{ justifyContent: "center" }}>
            {result?.orderId ? (
              <Link href={`/account/orders/${result.orderId}`} className="btn">
                Retry payment
              </Link>
            ) : null}
            <Link href="/cart" className="btn btn-outline">
              Back to bag
            </Link>
          </div>
        </>
      ) : null}

      {state === "pending" ? (
        <>
          <span className="check-dot warn" style={{ width: 64, height: 64, margin: "0 auto 14px" }}>
            <span className="spinner" />
          </span>
          <h2 className="serif" style={{ fontSize: "2.1rem", fontWeight: 500 }}>
            Payment is still processing
          </h2>
          <p className="muted">
            We haven&apos;t received final confirmation from the payment provider yet. If you completed payment, your order will update automatically as soon as Paystack confirms it — you don&apos;t need to pay twice.
          </p>
          <div className="mt-3 flex gap-2 wrap" style={{ justifyContent: "center" }}>
            <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
              Check again
            </button>
            {result?.orderId ? (
              <Link href={`/account/orders/${result.orderId}`} className="btn btn-outline">
                View order
              </Link>
            ) : null}
          </div>
        </>
      ) : null}

      {state === "error" ? (
        <>
          <span className="check-dot bad" style={{ width: 64, height: 64, margin: "0 auto 14px" }}>
            <IconClose size={28} />
          </span>
          <h2 className="serif" style={{ fontSize: "2rem", fontWeight: 500 }}>
            We couldn&apos;t verify that payment
          </h2>
          <p className="muted">{error}</p>
          <p className="muted small">
            Your order has <strong>not</strong> been marked as paid from this page. If you believe you were debited, wait a moment and check your order page — Paystack webhooks also confirm payments automatically.
          </p>
          <div className="mt-3 flex gap-2 wrap" style={{ justifyContent: "center" }}>
            <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
            <Link href="/account/orders" className="btn btn-outline">
              My orders
            </Link>
          </div>
        </>
      ) : null}
      <span hidden>{attempt}</span>
      <span hidden>{formatMoney(0)}</span>
    </div>
  );
}
