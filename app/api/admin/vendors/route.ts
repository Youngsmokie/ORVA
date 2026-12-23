import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { createVendorByAdmin } from "@/lib/server/vendors";
import { ensureVendorSubaccount } from "@/lib/server/vendor-accounts";

export const dynamic = "force-dynamic";

/** GET /api/admin/vendors?status=&q= — vendor directory with live sales + settlement status. */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["1=1"];
  const params: any[] = [];
  if (sp.get("status") && ["pending", "more_info", "approved", "rejected", "suspended"].includes(sp.get("status")!)) {
    params.push(sp.get("status"));
    where.push(`v.status = $${params.length}`);
  }
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(v.business_name ILIKE $${params.length} OR v.email ILIKE $${params.length} OR v.owner_name ILIKE $${params.length})`);
  }
  const rows = await db.query(
    `SELECT v.id, v.slug, v.business_name, v.owner_name, v.email, v.phone, v.business_category, v.location, v.status, v.status_note,
            v.commission_rate, v.paystack_subaccount_code, v.created_at, v.approved_at, v.email_verified_at,
            vs.paystack_subaccount_code AS sub_code, vs.status AS sub_status, vs.is_verified AS sub_verified, vs.is_mock AS sub_mock, vs.last_error AS sub_error,
            (SELECT count(*)::int FROM products p WHERE p.vendor_id = v.id) AS product_count,
            (SELECT count(*)::int FROM products p WHERE p.vendor_id = v.id AND p.approval_status = 'pending') AS pending_products,
            COALESCE((SELECT SUM(oi.line_total_minor) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.vendor_id = v.id AND o.amount_paid_minor > 0 AND o.payment_status <> 'refunded'), 0)::int AS revenue,
            COALESCE((SELECT SUM(oi.vendor_earn_minor) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.vendor_id = v.id AND o.amount_paid_minor > 0 AND o.payment_status <> 'refunded'), 0)::int AS earnings,
            COALESCE((SELECT SUM(oi.commission_minor) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.vendor_id = v.id AND o.amount_paid_minor > 0 AND o.payment_status <> 'refunded'), 0)::int AS commission
     FROM vendors v LEFT JOIN vendor_subaccounts vs ON vs.vendor_id = v.id
     WHERE ${where.join(" AND ")} ORDER BY CASE v.status WHEN 'pending' THEN 0 WHEN 'more_info' THEN 1 ELSE 2 END, v.created_at DESC LIMIT 300`,
    params,
  );
  const counts = await db.query(
    `SELECT count(*) FILTER (WHERE status IN ('pending','more_info'))::int AS pending, count(*) FILTER (WHERE status = 'approved')::int AS approved,
            count(*) FILTER (WHERE status = 'suspended')::int AS suspended, count(*) FILTER (WHERE status = 'rejected')::int AS rejected, count(*)::int AS total FROM vendors`,
  );
  return jsonOk({
    vendors: rows.rows.map((v) => ({
      id: v.id,
      slug: v.slug,
      businessName: v.business_name,
      ownerName: v.owner_name,
      email: v.email,
      phone: v.phone,
      businessCategory: v.business_category,
      location: v.location,
      status: v.status,
      statusNote: v.status_note,
      commissionRate: v.commission_rate === null ? null : Number(v.commission_rate),
      subaccount: v.sub_code
        ? { code: v.sub_code, status: v.sub_status, isVerified: Boolean(v.sub_verified), isMock: Boolean(v.sub_mock), lastError: v.sub_error }
        : null,
      productCount: Number(v.product_count || 0),
      pendingProducts: Number(v.pending_products || 0),
      revenueMinor: Number(v.revenue || 0),
      earningsMinor: Number(v.earnings || 0),
      commissionMinor: Number(v.commission || 0),
      createdAt: new Date(v.created_at).toISOString(),
      approvedAt: v.approved_at ? new Date(v.approved_at).toISOString() : null,
      emailVerified: Boolean(v.email_verified_at),
    })),
    counts: { pending: Number(counts.rows[0]?.pending || 0), approved: Number(counts.rows[0]?.approved || 0), suspended: Number(counts.rows[0]?.suspended || 0), rejected: Number(counts.rows[0]?.rejected || 0), total: Number(counts.rows[0]?.total || 0) },
  });
}, { csrf: false });

/** POST /api/admin/vendors — create a vendor account directly from the admin portal. */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  const db = await getDb();
  const created = await db.tx((q) => createVendorByAdmin(q, body, { id: admin.id, email: admin.email }));

  let subaccountOk = true;
  let subaccountMessage: string | undefined;
  if (created.status === "approved") {
    try {
      const result = await ensureVendorSubaccount(db, created.id, { id: admin.id, email: admin.email });
      subaccountMessage = result.isMock
        ? "Paystack is not configured, so a mock settlement account (mock mode) was attached."
        : `Paystack subaccount ${result.code} is ${result.status}.`;
    } catch (err) {
      subaccountOk = false;
      const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Could not create the Paystack subaccount.";
      subaccountMessage = `Vendor created and approved, but the Paystack subaccount could not be set up yet: ${msg} Add or correct the settlement details on the vendor page, then create the subaccount.`;
    }
  }

  await audit(db, {
    actorType: "admin",
    actorId: admin.id,
    actorEmail: admin.email,
    action: "vendor.created",
    entityType: "vendor",
    entityId: created.id,
    metadata: { businessName: created.businessName, email: created.email, status: created.status, subaccountOk },
  });

  const statusLabel = created.status === "approved" ? "approved and live" : "created as pending review";
  return jsonOk(
    {
      vendor: created,
      subaccountOk,
      subaccountMessage,
      message: `${created.businessName} was ${statusLabel}.${created.temporaryPassword ? " Share the temporary password with the vendor — it is shown only once." : ""}`,
    },
    201,
  );
});
