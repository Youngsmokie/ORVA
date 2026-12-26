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
    <div className="auth-page">
      <div className="auth-card admin-auth-card">
        <Link href="/" className="auth-brand">
          ORVA<span>.</span> <em>Admin</em>
        </Link>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {subtitle ? <p className="auth-sub">{subtitle}</p> : null}
        {children}
      </div>
    </div>
  );
}
