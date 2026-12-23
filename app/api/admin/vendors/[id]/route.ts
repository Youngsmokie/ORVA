import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { changeVendorStatus } from "@/lib/server/vendors";
import { ensureVendorSubaccount, refreshVendorSubaccount } from "@/lib/server/vendor-accounts";
import { notify } from "@/lib/server/notify";
import { listBanks } from "@/lib/server/paystack";
import { getPaymentMode, getSettings } from "@/lib/server/settings";
import { formatMoney } from "@/lib/shared";

export const dynamic = "force-dynamic";

/** GET /api/admin/vendors/[id] — full vendor profile for review. */
export const GET = route(async (_req, ctx) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const v = (await db.query("SELECT * FROM vendors WHERE id = $1", [String(id)])).rows[0];
  if (!v) throw new ApiError(404, "Vendor not found.");
  const [history, docs, sub, products, orders, monthly, settings] = await Promise.all([
    db.query("SELECT status, note, actor_type, actor_id, created_at FROM vendor_status_history WHERE vendor_id = $1 ORDER BY created_at DESC LIMIT 30", [String(id)]),
    db.query("SELECT id, kind, file_name, storage_path, mime_type, size_bytes, created_at FROM vendor_documents WHERE vendor_id = $1 ORDER BY created_at DESC", [String(id)]),
    db.query("SELECT * FROM vendor_subaccounts WHERE vendor_id = $1", [String(id)]),
    db.query(
      `SELECT p.id, p.name, p.slug, p.price_minor, p.stock_quantity, p.status, p.approval_status, p.updated_at, p.sold_count,
              (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url
       FROM products p WHERE p.vendor_id = $1 ORDER BY p.updated_at DESC LIMIT 100`,
      [String(id)],
    ),
    db.query(
      `SELECT o.id, o.order_number, o.status, o.payment_status, o.placed_at, o.paid_at, o.total_minor,
              vf.status AS fulfilment_status, vf.items_subtotal_minor, vf.vendor_earn_minor, vf.commission_minor
       FROM vendor_fulfillments vf JOIN orders o ON o.id = vf.order_id WHERE vf.vendor_id = $1 ORDER BY o.placed_at DESC LIMIT 15`,
      [String(id)],
    ),
    db.query(
      `SELECT to_char(date_trunc('month', o.paid_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month, COUNT(DISTINCT o.id)::int AS orders,
              COALESCE(SUM(oi.line_total_minor), 0)::int AS revenue, COALESCE(SUM(oi.vendor_earn_minor), 0)::int AS earnings, COALESCE(SUM(oi.commission_minor), 0)::int AS commission
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE oi.vendor_id = $1 AND o.amount_paid_minor > 0 AND o.payment_status <> 'refunded' AND o.paid_at >= now() - interval '6 months'
       GROUP BY 1 ORDER BY 1 DESC`,
      [String(id)],
    ),
    getSettings(db),
  ]);
  let banks: { code: string; name: string }[] = [];
  if (getPaymentMode().mode === "paystack") {
    try {
      banks = (await listBanks("GHS")).map((b) => ({ code: b.code, name: b.name }));
    } catch {
      banks = [];
    }
  }
  const s = sub.rows[0];
  return jsonOk({
    vendor: {
      id: v.id,
      slug: v.slug,
      ownerName: v.owner_name,
      businessName: v.business_name,
      email: v.email,
      phone: v.phone,
      description: v.description,
      businessCategory: v.business_category,
      location: v.location,
      city: v.city,
      region: v.region,
      businessRegNo: v.business_reg_no,
      tin: v.tin,
      website: v.website,
      logoUrl: v.logo_url,
      status: v.status,
      statusNote: v.status_note,
      settlementBankName: v.settlement_bank_name,
      settlementBankCode: v.settlement_bank_code,
      settlementAccountNumber: v.settlement_account_number,
      settlementAccountName: v.settlement_account_name,
      commissionRate: v.commission_rate === null ? null : Number(v.commission_rate),
      effectiveCommissionRate: v.commission_rate === null ? Number(settings.commerce.commissionRate) : Number(v.commission_rate),
      defaultCommissionRate: Number(settings.commerce.commissionRate),
      createdAt: new Date(v.created_at).toISOString(),
      approvedAt: v.approved_at ? new Date(v.approved_at).toISOString() : null,
      emailVerified: Boolean(v.email_verified_at),
    },
    subaccount: s
      ? { code: s.paystack_subaccount_code, status: s.status, isVerified: Boolean(s.is_verified), isMock: Boolean(s.is_mock), businessName: s.business_name, bankName: s.bank_name, bankCode: s.bank_code, accountLast4: s.account_number_last4, accountName: s.account_name, percentage: Number(s.percentage_charge), lastError: s.last_error, updatedAt: new Date(s.updated_at).toISOString() }
      : null,
    history: history.rows.map((h) => ({ status: h.status, note: h.note, actorType: h.actor_type, createdAt: new Date(h.created_at).toISOString() })),
    documents: docs.rows.map((d) => ({ id: d.id, kind: d.kind, fileName: d.file_name, storagePath: d.storage_path, mimeType: d.mime_type, sizeBytes: Number(d.size_bytes || 0), createdAt: new Date(d.created_at).toISOString() })),
    products: products.rows.map((p) => ({ id: p.id, name: p.name, slug: p.slug, priceMinor: Number(p.price_minor), stockQuantity: Number(p.stock_quantity), status: p.status, approvalStatus: p.approval_status, soldCount: Number(p.sold_count), updatedAt: new Date(p.updated_at).toISOString(), imageUrl: p.image_url })),
    orders: orders.rows.map((o) => ({ id: o.id, orderNumber: o.order_number, status: o.status, paymentStatus: o.payment_status, placedAt: new Date(o.placed_at).toISOString(), paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null, totalMinor: Number(o.total_minor), fulfilmentStatus: o.fulfilment_status, itemsSubtotalMinor: Number(o.items_subtotal_minor), vendorEarnMinor: Number(o.vendor_earn_minor), commissionMinor: Number(o.commission_minor) })),
    monthly: monthly.rows.map((m) => ({ month: m.month, orders: Number(m.orders), revenueMinor: Number(m.revenue), earningsMinor: Number(m.earnings), commissionMinor: Number(m.commission) })),
    banks,
    paystackMode: getPaymentMode().mode,
  });
}, { csrf: false });

/** PATCH /api/admin/vendors/[id] { action: "status"|"subaccount"|"refresh_subaccount"|"commission"|"settlement", ... } */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const v = (await db.query("SELECT * FROM vendors WHERE id = $1", [String(id)])).rows[0];
  if (!v) throw new ApiError(404, "Vendor not found.");
  const body = await readJson(req);
  const action = String(body.action || "");

  if (action === "status") {
    const status = String(body.status || "");
    if (!["pending", "more_info", "approved", "rejected", "suspended"].includes(status)) throw new ApiError(400, "Invalid vendor status.");
    const note = String(body.note || "").trim().slice(0, 600);
    if ((status === "rejected" || status === "more_info" || status === "suspended") && note.length < 3) {
      throw new ApiError(400, "Please add a short note explaining the decision — it is shared with the vendor.");
    }
    await db.tx(async (q) => {
      await changeVendorStatus(q, String(id), status as any, note, { id: admin.id, email: admin.email });
    });
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "vendor.status_changed", entityType: "vendor", entityId: String(id), metadata: { from: v.status, to: status, note } });

    let subaccountMessage: string | undefined;
    let subaccountOk = true;
    if (status === "approved") {
      // Bring the store live. In Paystack mode, the vendor subaccount must exist before they can be paid.
      try {
        const result = await ensureVendorSubaccount(db, String(id), { id: admin.id, email: admin.email });
        subaccountMessage = result.isMock
          ? "Approved. Paystack is not configured, so a mock settlement account (mock mode) was attached."
          : `Approved and Paystack subaccount ${result.code} is ${result.status}.`;
      } catch (err) {
        subaccountOk = false;
        const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Could not create Paystack subaccount.";
        subaccountMessage = `Vendor approved, but the Paystack subaccount could not be created yet: ${msg} The vendor's listings are live, but checkout will block their items until settlement is fixed.`;
        await notify(db, { audience: "vendor", recipientId: String(id), type: "subaccount_issue", title: "Action needed: verify your settlement account", body: "ORVA could not verify your settlement bank details with Paystack. Please check your bank details in Store settings or contact ORVA.", link: "/vendor/store" });
      }
    } else if (status === "suspended" || status === "rejected") {
      await notify(db, { audience: "vendor", recipientId: String(id), type: "store_hidden", title: "Your listings are hidden from shoppers", body: "While your account is " + status.replace("_", " ") + ", your products cannot be purchased on ORVA.", link: "/vendor" });
    }
    const fresh = (await db.query("SELECT status, status_note, paystack_subaccount_code FROM vendors WHERE id = $1", [String(id)])).rows[0];
    return jsonOk({ vendor: { id, status: fresh.status, statusNote: fresh.status_note, paystackSubaccountCode: fresh.paystack_subaccount_code }, subaccountOk, subaccountMessage, message: subaccountMessage || (status === "approved" ? "Vendor approved and store is live." : "Vendor status updated; the vendor was notified.") });
  }

  if (action === "subaccount" || action === "refresh_subaccount") {
    if (v.status !== "approved") throw new ApiError(409, "Approve the vendor before creating a Paystack subaccount.");
    const result = await ensureVendorSubaccount(db, String(id), { id: admin.id, email: admin.email });
    return jsonOk({ subaccount: result, message: result.isMock ? `${result.message} (Mock mode — no real Paystack subaccount exists.)` : `Paystack subaccount ${result.code} is ${result.status}.` });
  }

  if (action === "commission") {
    let rate: number | null = null;
    if (body.rate !== null && body.rate !== "" && body.rate !== undefined) {
      rate = Number(body.rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 50) throw new ApiError(400, "Commission rate must be between 0% and 50%.");
    }
    await db.query("UPDATE vendors SET commission_rate = $2, updated_at = now() WHERE id = $1", [String(id), rate]);
    const updated = (await db.query("SELECT commission_rate FROM vendors WHERE id = $1", [String(id)])).rows[0];
    if (updated.commission_rate !== null && v.status === "approved" && v.settlement_bank_code && v.settlement_account_number && v.settlement_account_name) {
      // Keep the Paystack subaccount's percentage in sync when possible (never block the save).
      await ensureVendorSubaccount(db, String(id), { id: admin.id, email: admin.email }).catch(() => undefined);
    }
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "vendor.commission_updated", entityType: "vendor", entityId: String(id), metadata: { from: v.commission_rate, to: rate } });
    return jsonOk({ commissionRate: rate, message: rate === null ? "Using the marketplace default commission rate." : `Custom commission rate set to ${rate}%. Applies to new orders.` });
  }

  if (action === "settlement") {
    const bankName = String(body.bankName || "").trim().slice(0, 120);
    const bankCode = String(body.bankCode || "").trim().slice(0, 20) || null;
    const accountNumber = String(body.accountNumber || "").replace(/\s/g, "").slice(0, 30);
    const accountName = String(body.accountName || "").trim().slice(0, 120);
    if (!bankName || !/^\d{8,20}$/.test(accountNumber) || !accountName) throw new ApiError(400, "Bank name, a valid account number (8–20 digits) and account name are required.");
    await db.query(
      "UPDATE vendors SET settlement_bank_name = $2, settlement_bank_code = $3, settlement_account_number = $4, settlement_account_name = $5, updated_at = now() WHERE id = $1",
      [String(id), bankName, bankCode, accountNumber, accountName],
    );
    await db.query("UPDATE vendor_subaccounts SET is_verified = FALSE, status = CASE WHEN is_mock THEN status ELSE 'not_created' END, last_error = 'Settlement details changed by an administrator — refresh the subaccount.', updated_at = now() WHERE vendor_id = $1", [String(id)]);
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "vendor.settlement_updated", entityType: "vendor", entityId: String(id) });
    return jsonOk({ message: "Settlement details saved. Create or refresh the Paystack subaccount to verify them." });
  }

  if (action === "refresh") {
    try {
      const fresh = await refreshVendorSubaccount(db, String(id));
      return jsonOk({ subaccount: fresh ? { code: fresh.paystack_subaccount_code, status: fresh.status, isVerified: Boolean(fresh.is_verified), isMock: Boolean(fresh.is_mock) } : null, message: fresh?.is_verified ? "Paystack confirms the subaccount is verified." : "Subaccount refreshed." });
    } catch (err) {
      throw err instanceof ApiError ? err : new ApiError(502, "Could not refresh the subaccount.");
    }
  }

  throw new ApiError(400, "Unknown vendor action.");
});

void formatMoney;
void notify;
