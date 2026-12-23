import Link from "next/link";

export function AdminAuthShell({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="auth-page" style={{ background: "var(--cream)", minHeight: "100vh" }}>
      <div className="auth-card" style={{ maxWidth: 480 }}>
        <Link href="/" className="logo" style={{ color: "var(--navy)", marginBottom: 18, display: "inline-block" }}>
          ORVA<span style={{ color: "var(--gold)" }}>.</span>{" "}
          <em style={{ fontFamily: "var(--sans)", fontStyle: "normal", fontSize: "0.62rem", letterSpacing: "0.2em", textTransform: "uppercase", opacity: 0.6, verticalAlign: "middle" }}>Admin</em>
        </Link>
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="serif" style={{ marginTop: 10 }}>
          {title}
        </h1>
        {subtitle ? <p className="muted small">{subtitle}</p> : null}
        {children}
      </div>
    </div>
  );
}
