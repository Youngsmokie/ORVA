import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { verifyPaymentByReference } from "@/lib/server/payments";
import { getPaymentMode } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/admin/payments?q=&status=&provider=&mode= — payment ledger with split allocations. */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["1=1"];
  const params: any[] = [];
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(p.reference ILIKE $${params.length} OR o.order_number ILIKE $${params.length} OR cu.email ILIKE $${params.length} OR o.email ILIKE $${params.length})`);
  }
  if (sp.get("status") && ["pending", "success", "failed", "abandoned", "reversed"].includes(sp.get("status")!)) {
    params.push(sp.get("status")); where.push(`p.status = $${params.length}`);
  }
  if (sp.get("provider") && ["paystack", "mock", "seed"].includes(sp.get("provider")!)) {
    params.push(sp.get("provider")); where.push(`p.provider = $${params.length}`);
  }
  if (sp.get("mode") && ["live", "test", "mock", "seed"].includes(sp.get("mode")!)) {
    params.push(sp.get("mode")); where.push(`p.mode = $${params.length}`);
  }
  const rows = await db.query(
    `SELECT p.id, p.reference, p.order_id, o.customer_id, p.provider, p.mode, p.status, p.amount_minor, p.currency, p.channel, p.fees_minor,
            p.gateway_response, p.failure_reason, p.split_type, p.split_applied, p.paystack_transaction_id, p.paid_at, p.created_at, p.updated_at,
            o.order_number, o.payment_status AS order_payment_status, cu.first_name, cu.last_name, COALESCE(cu.email, o.email) AS email
     FROM payments p JOIN orders o ON o.id = p.order_id LEFT JOIN customers cu ON cu.id = o.customer_id
     WHERE ${where.join(" AND ")} ORDER BY p.created_at DESC LIMIT 150`,
    params,
  );
  const paymentIds = rows.rows.map((r) => r.id as string);
  const modeByPayment = new Map<string, string>(rows.rows.map((r) => [r.id as string, String(r.mode)]));
  const [alloc, comm] = paymentIds.length
    ? await Promise.all([
        db.query(
          `SELECT pa.payment_id, pa.vendor_id, pa.beneficiary_type, pa.amount_minor, pa.basis, pa.status, pa.paystack_subaccount_code, v.business_name AS vendor_name
           FROM payment_allocations pa LEFT JOIN vendors v ON v.id = pa.vendor_id
           WHERE pa.payment_id = ANY($1::text[]) ORDER BY (pa.beneficiary_type = 'orva') ASC, pa.created_at ASC`,
          [paymentIds],
        ),
        db.query(
          `SELECT payment_id, vendor_id, COALESCE(SUM(commission_minor), 0)::int AS commission_minor
           FROM commission_records WHERE payment_id = ANY($1::text[]) GROUP BY payment_id, vendor_id`,
          [paymentIds],
        ),
      ])
    : [{ rows: [] as any[] }, { rows: [] as any[] }];
  const commByVendor = new Map<string, number>();
  const commTotalByPayment = new Map<string, number>();
  for (const c of comm.rows) {
    const amt = Number(c.commission_minor);
    commByVendor.set(`${c.payment_id}:${c.vendor_id}`, amt);
    commTotalByPayment.set(c.payment_id, (commTotalByPayment.get(c.payment_id) ?? 0) + amt);
  }
  const allocByPayment = new Map<string, any[]>();
  for (const a of alloc.rows) {
    if (!allocByPayment.has(a.payment_id)) allocByPayment.set(a.payment_id, []);
    const isOrva = a.beneficiary_type === "orva";
    allocByPayment.get(a.payment_id)!.push({
      vendorId: a.vendor_id,
      vendorName: isOrva ? "ORVA (commission & own stock)" : a.vendor_name || "Vendor",
      beneficiary: a.beneficiary_type,
      amountMinor: Number(a.amount_minor),
      // Commission recorded against each vendor's items on this payment; the ORVA row shows
      // the total commission collected and the actual remainder allocated to ORVA.
      commissionMinor: isOrva ? commTotalByPayment.get(a.payment_id) ?? 0 : a.vendor_id ? commByVendor.get(`${a.payment_id}:${a.vendor_id}`) ?? 0 : 0,
      orvaEarnMinor: isOrva ? Number(a.amount_minor) : 0,
      basis: a.basis,
      status: a.status,
      subaccountCode: a.paystack_subaccount_code,
      isMock: modeByPayment.get(a.payment_id) === "mock" || a.status === "simulated",
    });
  }
  const [summary, webhooks, refunds] = await Promise.all([
    db.query("SELECT status, provider, count(*)::int AS c, COALESCE(SUM(amount_minor),0)::int AS amount FROM payments GROUP BY status, provider"),
    // webhook_events has no order_id column: derive it from the Paystack payload metadata, or
    // from the payment with the same reference, so the ledger can link back to the order.
    db.query(
      `SELECT w.id, w.event_type, w.status, w.error, w.processed_at, w.created_at,
              COALESCE(
                NULLIF(w.payload->'data'->'metadata'->>'order_id', ''),
                (SELECT p.order_id FROM payments p WHERE p.reference = w.payload->'data'->>'reference' LIMIT 1)
              ) AS order_id
       FROM webhook_events w ORDER BY w.created_at DESC LIMIT 12`,
    ),
    db.query("SELECT status, count(*)::int AS c, COALESCE(SUM(amount_minor),0)::int AS amount FROM refunds GROUP BY status"),
  ]);
  const pm = getPaymentMode();
  return jsonOk({
    config: { mode: pm.mode, paystackMode: pm.paystackMode, mockAllowed: pm.mockAllowed },
    payments: rows.rows.map((p) => ({
      id: p.id,
      reference: p.reference,
      orderId: p.order_id,
      orderNumber: p.order_number,
      orderPaymentStatus: p.order_payment_status,
      provider: p.provider,
      mode: p.mode,
      status: p.status,
      amountMinor: Number(p.amount_minor),
      currency: p.currency,
      channel: p.channel,
      feesMinor: p.fees_minor === null ? null : Number(p.fees_minor),
      gatewayResponse: p.gateway_response,
      failureReason: p.failure_reason,
      splitType: p.split_type,
      splitApplied: Boolean(p.split_applied),
      paystackTransactionId: p.paystack_transaction_id,
      paidAt: p.paid_at ? new Date(p.paid_at).toISOString() : null,
      createdAt: new Date(p.created_at).toISOString(),
      customerName: `${p.first_name || ""} ${p.last_name || ""}`.trim(),
      customerEmail: p.email,
      allocations: allocByPayment.get(p.id) || [],
    })),
    summary: summary.rows.map((s) => ({ status: s.status, provider: s.provider, count: Number(s.c), amountMinor: Number(s.amount) })),
    refunds: refunds.rows.map((s) => ({ status: s.status, count: Number(s.c), amountMinor: Number(s.amount) })),
    webhooks: webhooks.rows.map((w) => ({ id: w.id, eventType: w.event_type, status: w.status, error: w.error, orderId: w.order_id, processedAt: w.processed_at ? new Date(w.processed_at).toISOString() : null, createdAt: new Date(w.created_at).toISOString() })),
  });
}, { csrf: false });

/** POST /api/admin/payments { action: "verify", reference } — re-run server-side Paystack verification. */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  if (body.action !== "verify") throw new ApiError(400, "Unknown payment action.");
  const reference = String(body.reference || "").trim();
  if (!reference) throw new ApiError(400, "Payment reference is required.");
  const db = await getDb();
  const result = await verifyPaymentByReference(db, reference);
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "payment.verified", entityType: "payment", entityId: reference, metadata: { result: result.status + (result.alreadyProcessed ? " (already processed)" : "") } });
  return jsonOk({ result });
});
