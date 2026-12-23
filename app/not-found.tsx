import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container section" style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="empty-state" style={{ maxWidth: 560 }}>
        <span className="eyebrow">404</span>
        <h1 className="serif" style={{ fontSize: "3.4rem", fontWeight: 500, margin: "10px 0" }}>
          More to discover, <em>just not here.</em>
        </h1>
        <p>The page you&apos;re looking for doesn&apos;t exist, may have moved, or the product is no longer listed.</p>
        <div className="flex gap-2 wrap" style={{ justifyContent: "center" }}>
          <Link href="/" className="btn">
            Back to home
          </Link>
          <Link href="/shop" className="btn btn-outline">
            Browse the shop
          </Link>
          <Link href="/support" className="btn btn-ghost">
            Get support
          </Link>
        </div>
      </div>
    </div>
  );
}
