import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireApprovedVendor } from "@/lib/server/auth";
import { vendorDashboardData } from "@/lib/server/vendors";

export const dynamic = "force-dynamic";

/** GET /api/vendor/dashboard — live vendor stats, recent orders, products, reviews, notifications. */
export const GET = route(async () => {
  const vendor = await requireApprovedVendor();
  const db = await getDb();
  const data = await vendorDashboardData(db, vendor.id);
  return jsonOk({ ...data, vendor: { id: vendor.id, businessName: vendor.business_name, slug: vendor.slug, email: vendor.email, status: vendor.status } });
}, { csrf: false });
