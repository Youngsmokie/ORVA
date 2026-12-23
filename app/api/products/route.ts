import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { listProducts } from "@/lib/server/catalog";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const num = (k: string) => (sp.get(k) ? Number(sp.get(k)) : undefined);
  const result = await listProducts(db, {
    q: sp.get("q") || undefined,
    category: sp.get("category") || undefined,
    vendorSlug: sp.get("vendor") || undefined,
    minMinor: sp.get("min") ? Math.round(Number(sp.get("min")) * 100) : undefined,
    maxMinor: sp.get("max") ? Math.round(Number(sp.get("max")) * 100) : undefined,
    sort: (sp.get("sort") as any) || undefined,
    onSale: sp.get("sale") === "1",
    featured: sp.get("featured") === "1",
    newOnly: sp.get("new") === "1",
    bestSellers: sp.get("best") === "1",
    inStock: sp.get("stock") === "1",
    minRating: sp.get("rating") ? Number(sp.get("rating")) : undefined,
    vendorOnly: sp.get("vendorOnly") === "1",
    page: num("page") || 1,
    limit: num("limit") || 12,
  });
  return jsonOk(result);
}, { csrf: false });
