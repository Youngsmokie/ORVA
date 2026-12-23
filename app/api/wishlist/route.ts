import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireCustomer } from "@/lib/server/auth";
import { listWishlist, toggleWishlist } from "@/lib/server/account";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const customer = await requireCustomer();
  const db = await getDb();
  return jsonOk({ items: await listWishlist(db, customer.id) });
}, { csrf: false });

export const POST = route(async (req) => {
  const customer = await requireCustomer();
  const body = await readJson(req);
  const productId = String(body.productId || "");
  if (!productId) throw new ApiError(400, "Product is required.");
  const db = await getDb();
  const result = await toggleWishlist(db, customer.id, productId);
  return jsonOk(result);
});
