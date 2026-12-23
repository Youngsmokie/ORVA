import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, route } from "@/lib/server/http";
import { getProductBySlug, getProductDetailById } from "@/lib/server/catalog";

export const dynamic = "force-dynamic";

export const GET = route(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const db = await getDb();
  const product = await getProductBySlug(db, String(slug));
  if (!product) throw new ApiError(404, "Product not found.");
  return jsonOk({ product });
}, { csrf: false });
