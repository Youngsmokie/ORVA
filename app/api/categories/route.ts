import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { getCategories } from "@/lib/server/catalog";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const db = await getDb();
  const categories = await getCategories(db);
  return jsonOk({ categories });
}, { csrf: false });
