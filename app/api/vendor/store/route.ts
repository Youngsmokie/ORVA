import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireVendor, audit } from "@/lib/server/auth";
import { str } from "@/lib/shared";

export const dynamic = "force-dynamic";

function validLogoUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith("/api/media/") || url.startsWith("/images/")) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

/** PATCH /api/vendor/store { logoUrl } — vendor storefront branding. */
export const PATCH = route(async (req) => {
  const vendor = await requireVendor();
  const body = await readJson(req);
  const logoUrl = str(body.logoUrl, 500) || null;
  if (logoUrl && !validLogoUrl(logoUrl)) throw new ApiError(400, "Logo must be an uploaded image or a secure https:// URL.");
  const db = await getDb();
  await db.query("UPDATE vendors SET logo_url = $2, updated_at = now() WHERE id = $1", [vendor.id, logoUrl]);
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "vendor.store_updated", entityType: "vendor", entityId: vendor.id, metadata: { logoUrl } });
  return jsonOk({ logoUrl, message: "Storefront updated." });
});
