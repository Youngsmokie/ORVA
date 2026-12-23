import type { MetadataRoute } from "next";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const now = new Date();
  const staticPaths = ["", "/shop", "/vendors", "/about", "/contact", "/support", "/track", "/policies/privacy", "/policies/terms", "/policies/returns", "/policies/shipping"];
  const entries: MetadataRoute.Sitemap = staticPaths.map((p) => ({ url: `${base}${p || "/"}`, lastModified: now, changeFrequency: "weekly", priority: p === "" ? 1 : 0.6 }));

  try {
    const db = await getDb();
    const [products, vendors, categories] = await Promise.all([
      db.query(
        `SELECT p.slug, p.updated_at FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN vendors v ON v.id = p.vendor_id
         WHERE p.status = 'published' AND p.approval_status = 'approved' AND c.is_active = TRUE
           AND (p.vendor_id IS NULL OR v.status = 'approved')`,
      ),
      db.query("SELECT slug, updated_at FROM vendors WHERE status = 'approved'"),
      db.query("SELECT slug FROM categories WHERE is_active = TRUE"),
    ]);
    for (const r of products.rows) entries.push({ url: `${base}/product/${r.slug}`, lastModified: r.updated_at ? new Date(r.updated_at) : now, changeFrequency: "daily", priority: 0.8 });
    for (const r of vendors.rows) entries.push({ url: `${base}/vendors/${r.slug}`, lastModified: r.updated_at ? new Date(r.updated_at) : now, changeFrequency: "weekly", priority: 0.5 });
    for (const r of categories.rows) entries.push({ url: `${base}/shop?category=${r.slug}`, lastModified: now, changeFrequency: "daily", priority: 0.7 });
  } catch {
    /* database unavailable during build — static routes still returned */
  }
  return entries;
}
