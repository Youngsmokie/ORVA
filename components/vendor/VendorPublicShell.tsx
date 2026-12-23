import Link from "next/link";

export function VendorPublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--cream)" }}>
      <header className="site-header solid" style={{ position: "static" }}>
        <div className="container header-main">
          <Link href="/" className="logo">
            ORVA<span>.</span> <em style={{ fontFamily: "var(--sans)", fontStyle: "normal", fontSize: "0.68rem", letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.65 }}>Vendors</em>
          </Link>
          <nav className="header-actions" aria-label="Vendor header links">
            <Link href="/" className="btn btn-ghost btn-sm">
              Shop ORVA
            </Link>
            <Link href="/vendor/login" className="btn btn-outline btn-sm">
              Vendor sign in
            </Link>
            <Link href="/vendor/apply" className="btn btn-sm">
              Apply to sell
            </Link>
          </nav>
        </div>
      </header>
      <main id="main" style={{ flex: 1 }}>
        {children}
      </main>
      <footer className="site-footer" style={{ paddingTop: 26 }}>
        <div className="container">
          <div className="footer-bottom" style={{ borderTop: 0, paddingTop: 0 }}>
            <span>© {new Date().getFullYear()} ORVA. Vendor marketplace.</span>
            <span className="flex gap-3 wrap">
              <Link href="/">Home</Link>
              <Link href="/about">About</Link>
              <Link href="/support">Support</Link>
              <Link href="/policies/terms">Terms</Link>
              <Link href="/policies/privacy">Privacy</Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
