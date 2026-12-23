"use client";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif", background: "#f3eee6", color: "#0b1b2b", margin: 0, display: "grid", placeItems: "center", minHeight: "100vh", padding: 24, textAlign: "center" }}>
        <div style={{ maxWidth: 520 }}>
          <p style={{ letterSpacing: "0.18em", textTransform: "uppercase", fontSize: 12, fontWeight: 600 }}>ORVA.</p>
          <h1 style={{ fontSize: "2.6rem", fontWeight: 500, margin: "14px 0 8px" }}>Something went wrong.</h1>
          <p style={{ opacity: 0.72, lineHeight: 1.6 }}>The application couldn&apos;t load this page. Please refresh or try again shortly.</p>
          {error?.digest ? <p style={{ fontSize: 12, opacity: 0.55 }}>Error reference: {error.digest}</p> : null}
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 18 }}>
            <button type="button" onClick={reset} style={{ background: "#0b1b2b", color: "#f3eee6", border: 0, borderRadius: 999, padding: "12px 24px", fontWeight: 600, cursor: "pointer" }}>
              Try again
            </button>
            <a href="/" style={{ border: "1px solid #0b1b2b", borderRadius: 999, padding: "12px 24px", fontWeight: 600, color: "#0b1b2b", textDecoration: "none" }}>
              Go home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
