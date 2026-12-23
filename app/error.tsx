"use client";

import { useEffect } from "react";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Page error:", error.message);
  }, [error]);
  return (
    <div className="container section" style={{ minHeight: "55vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="empty-state" style={{ maxWidth: 560 }}>
        <span className="eyebrow">Something went wrong</span>
        <h1 className="serif" style={{ fontSize: "2.8rem", fontWeight: 500, margin: "10px 0" }}>
          We hit an unexpected snag.
        </h1>
        <p>This part of ORVA didn&apos;t load properly. Your bag and account are safe — please try again.</p>
        <div className="flex gap-2 wrap" style={{ justifyContent: "center" }}>
          <button type="button" className="btn" onClick={reset}>
            Try again
          </button>
          <a href="/" className="btn btn-outline">
            Back to home
          </a>
          <a href="/support" className="btn btn-ghost">
            Contact support
          </a>
        </div>
      </div>
    </div>
  );
}
