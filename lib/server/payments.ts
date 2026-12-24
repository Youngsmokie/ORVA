import "server-only";
import type { Db, Queryable } from "./db";
import { ApiError } from "./http";
import { newId, randomToken } from "./crypto";
import { audit } from "./auth";
import { formatMoney } from "../shared";
import { getPaymentMode, getSettings } from "./settings";
import { notify, notifyAdmins, deliverEmail, deliverWhatsApp, broadcast, simpleEmailHtml } from "./notify";
import { PaystackError, initializeTransaction, verifyTransaction, createRefund as paystackCreateRefund, fetchRefund } from "./paystack";
import { ensureVendorSubaccount } from "./vendor-accounts";
import { addOrderHistory, releaseOrderStock, reserveOrderStock } from "./order-stock";

export type PaymentRow = {
  id: string;
  order_id: string;
  reference: string;
  provider: "paystack" | "mock" | "seed";
  mode: "live" | "test" | "mock";
  paystack_transaction_id: string | null;
  status: "pending" | "success" | "failed" | "abandoned" | "reversed";
  amount_minor: number;
  currency: string;
  channel: string | null;
  authorization_url: string | null;
  access_code: string | null;
  fees_minor: number;
  gateway_response: string | null;
  failure_reason: string | null;
  verified_at: string | null;
  paid_at: string | null;
  split_type: string | null;
  split_payload: any;
  split_applied: boolean;
  verify_response: any;
  init_response: any;
  created_at: string;
  updated_at: string;
  // joined fields (optional)
  order_number?: string;
  order_status?: string;
  order_payment_status?: string;
  order_total_minor?: number;
  order_customer_id?: string;
  order_customer_email?: string;
  order_customer_name?: string;
  order_stock_state?: string;
  customer_id?: string;
};

export type OrderRow = {
  id: string;
  order_number: string;
  customer_id: string;
  email: string;
  phone: string;
  status: string;
  payment_status: string;
  fulfilment_type: string;
  subtotal_minor: number;
  discount_minor: number;
  delivery_fee_minor: number;
  tax_minor: number;
  total_minor: number;
  amount_paid_minor: number;
  amount_refunded_minor: number;
  currency: string;
  delivery_address: any;
  customer_note: string | null;
  stock_state: string;
  payment_expires_at: string | null;
  placed_at: string;
  paid_at: string | null;
  first_name?: string;
  last_name?: string;
  customer_email?: string;
};

export type OrderItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  vendor_id: string | null;
  product_name: string;
  variant_label: string | null;
  sku: string | null;
  image_url: string | null;
  unit_price_minor: number;
  quantity: number;
  line_total_minor: number;
  commission_rate: string | number;
  commission_minor: number;
  vendor_earn_minor: number;
  orva_earn_minor: number;
};

export const HOLD_MINUTES = Math.max(5, Number(process.env.PAYMENT_HOLD_MINUTES || 30));

export function holdIntervalSql(): string {
  return `interval '${Math.round(HOLD_MINUTES)} minutes'`;
}

export function newPaymentReference(orderNumber: string): string {
  const clean = orderNumber.replace(/[^A-Za-z0-9]/g, "").slice(-10);
  const rand = randomToken(5).replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toLowerCase();
  return `ORV-${clean}-${rand}`;
}

export function orderLinkFor(order: { id: string; customer_id?: string | null }, _reference?: string): string {
  // Both signed-in customers and guest buyers (via signed cookie) can open this page.
  return `/account/orders/${order.id}`;
}

/* ------------------------------------------------------------------ helpers --- */
function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

type PlanGroup = { vendorId: string; vendorName: string; vendorEarnMinor: number; commissionMinor: number; items: number; subaccountCode: string | null };

async function buildPaymentPlan(q: Queryable, order: OrderRow, items: OrderItemRow[]) {
  const settings = await getSettings(q);
  const pm = getPaymentMode();
  const map = new Map<string, PlanGroup>();
  for (const it of items) {
    if (!it.vendor_id) continue;
    let g = map.get(it.vendor_id);
    if (!g) {
      g = { vendorId: it.vendor_id, vendorName: "", vendorEarnMinor: 0, commissionMinor: 0, items: 0, subaccountCode: null };
      map.set(it.vendor_id, g);
    }
    g.vendorEarnMinor += Number(it.vendor_earn_minor);
    g.commissionMinor += Number(it.commission_minor);
    g.items += 1;
  }

  const loadAccount = async (vendorId: string) => {
    const r = await q.query(
      `SELECT v.business_name, v.status AS vendor_status, vs.paystack_subaccount_code, vs.status AS sa_status, vs.is_mock
       FROM vendors v LEFT JOIN vendor_subaccounts vs ON vs.vendor_id = v.id WHERE v.id = $1`,
      [vendorId],
    );
    return r.rows[0];
  };

  for (const g of map.values()) {
    let acc = await loadAccount(g.vendorId);
    g.vendorName = acc?.business_name || "Vendor";
    g.subaccountCode = acc?.paystack_subaccount_code || null;
    const usable = (a: any) =>
      a && a.vendor_status === "approved" && a.paystack_subaccount_code && a.sa_status === "active" && (pm.mode === "mock" ? a.is_mock === true : a.is_mock !== true);
    if (g.vendorEarnMinor > 0 && !usable(acc)) {
      if (pm.mode === "mock") {
        try {
          await ensureVendorSubaccount(q, g.vendorId);
        } catch {
          /* handled below */
        }
        acc = await loadAccount(g.vendorId);
        g.subaccountCode = acc?.paystack_subaccount_code || null;
      }
      if (!usable(acc)) {
        throw new ApiError(
          409,
          `"${g.vendorName}" is not yet set up to receive online payments. Please remove their items from your bag or contact ORVA support.`,
        );
      }
    }
  }

  const groups = [...map.values()].filter((g) => g.vendorEarnMinor > 0);
  const vendorTotal = groups.reduce((s, g) => s + g.vendorEarnMinor, 0);
  if (vendorTotal > order.total_minor) throw new ApiError(500, "Payment allocation error: vendor shares exceed the order total.");
  const orvaShare = order.total_minor - vendorTotal;
  const bearerType = settings.commerce.feeBearer === "proportional" ? ("all-proportional" as const) : ("account" as const);
  const splitPayload =
    groups.length > 0
      ? {
          name: `ORVA ${order.order_number}`.slice(0, 60),
          type: "flat" as const,
          bearer_type: bearerType,
          subaccounts: groups.map((g) => ({ subaccount: g.subaccountCode as string, share: g.vendorEarnMinor })),
        }
      : null;
  if (splitPayload && splitPayload.subaccounts.some((s) => !s.subaccount || s.share <= 0)) {
    throw new ApiError(500, "Payment allocation error: invalid split instructions.");
  }
  return { groups, vendorTotal, orvaShare, splitPayload, pm, settings };
}

/* ---------------------------------------------------------- start a payment --- */
export async function startPaymentForOrder(
  db: Db,
  orderId: string,
  ctx: { email: string; customerName?: string; appUrl: string },
): Promise<{ paymentId: string; reference: string; authorizationUrl: string; mode: string; split: { type: string; count: number } | null }> {
  const pre = await db.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
  const order = pre.rows[0] as OrderRow | undefined;
  if (!order) throw new ApiError(404, "Order not found.");
  const pm = getPaymentMode();
  if (pm.mode === "unconfigured") {
    throw new ApiError(503, "Online payment is not available right now. Please contact ORVA support.");
  }

  // Phase 1 (DB transaction): re-open a failed payment attempt, reserve stock, record payment + allocation plan.
  const planResult = await db.tx(async (q) => {
    const oRes = await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
    const o = oRes.rows[0] as OrderRow & { payment_expires_at: any };
    if (!o) throw new ApiError(404, "Order not found.");
    const expiresAt = o.payment_expires_at ? new Date(o.payment_expires_at).getTime() : 0;
    if (o.status === "pending_payment" && expiresAt && expiresAt < Date.now()) {
      await markOrderExpired(q, o);
      throw new ApiError(409, "The payment window for this order has expired. Please place a new order.");
    }
    if (o.status === "payment_failed") {
      if (Number(o.amount_paid_minor) > 0) throw new ApiError(409, "This order is already paid.");
      await reserveOrderStock(q, orderId); // throws 409 if stock is no longer available
      await q.query(
        `UPDATE orders SET status = 'pending_payment', payment_status = 'pending', payment_expires_at = now() + ${holdIntervalSql()}, updated_at = now() WHERE id = $1`,
        [orderId],
      );
      o.status = "pending_payment";
      o.payment_status = "pending";
    } else if (o.status !== "pending_payment") {
      throw new ApiError(409, "This order is not awaiting payment.");
    } else if (o.stock_state === "released") {
      await reserveOrderStock(q, orderId);
      await q.query(`UPDATE orders SET payment_expires_at = now() + ${holdIntervalSql()}, updated_at = now() WHERE id = $1`, [orderId]);
    }

    const items = (await q.query<OrderItemRow>("SELECT * FROM order_items WHERE order_id = $1 ORDER BY created_at ASC", [orderId])).rows;
    if (items.length === 0) throw new ApiError(400, "This order has no items.");
    const plan = await buildPaymentPlan(q, o, items);

    // Supersede any earlier pending attempts so only one Paystack reference can settle this order.
    await q.query(
      "UPDATE payments SET status = 'failed', failure_reason = 'Superseded by a new payment attempt', updated_at = now() WHERE order_id = $1 AND status = 'pending'",
      [orderId],
    );
    await q.query("UPDATE payment_allocations SET status = 'failed', updated_at = now() WHERE order_id = $1 AND status = 'pending'", [orderId]);

    const provider = pm.mode === "mock" ? "mock" : "paystack";
    const mode = pm.mode === "mock" ? "mock" : pm.paystackMode;
    let reference = newPaymentReference(o.order_number);
    const paymentId = newId("pay");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await q.query(
          `INSERT INTO payments (id, order_id, reference, provider, mode, status, amount_minor, currency, split_type, split_payload)
           VALUES ($1,$2,$3,$4,$5,'pending',$6,$7,$8,$9::jsonb)`,
          [paymentId, orderId, reference, provider, mode, o.total_minor, o.currency || "GHS", plan.splitPayload ? "flat" : null, plan.splitPayload ? JSON.stringify(plan.splitPayload) : null],
        );
        break;
      } catch (err) {
        if (attempt === 2) throw err;
        reference = newPaymentReference(o.order_number);
      }
    }
    for (const g of plan.groups) {
      await q.query(
        `INSERT INTO payment_allocations (id, payment_id, order_id, vendor_id, beneficiary_type, paystack_subaccount_code, basis, amount_minor, status)
         VALUES ($1,$2,$3,$4,'vendor',$5,'flat_share',$6,'pending')`,
        [newId("alc"), paymentId, orderId, g.vendorId, g.subaccountCode, g.vendorEarnMinor],
      );
    }
    await q.query(
      `INSERT INTO payment_allocations (id, payment_id, order_id, vendor_id, beneficiary_type, basis, amount_minor, status)
       VALUES ($1,$2,$3,NULL,'orva','remainder',$4,'pending')`,
      [newId("alc"), paymentId, orderId, plan.orvaShare],
    );
    return { o, items, plan, reference, paymentId, provider, mode };
  });

  const { o, plan, reference, paymentId, provider, mode } = planResult;
  const splitInfo = plan.splitPayload ? { type: "flat", count: plan.splitPayload.subaccounts.length } : null;

  if (provider === "mock") {
    const url = `/checkout/mock?reference=${encodeURIComponent(reference)}`;
    await db.query("UPDATE payments SET authorization_url = $1, init_response = $2::jsonb, updated_at = now() WHERE id = $3", [
      url,
      JSON.stringify({ mock: true, note: "Local mock payment — no money moves. Split instructions recorded but NOT applied by any provider." }),
      paymentId,
    ]);
    return { paymentId, reference, authorizationUrl: url, mode: "mock", split: splitInfo };
  }

  // Phase 2 (external): initialise with Paystack, passing dynamic split when vendor items exist.
  try {
    const channels = (process.env.PAYSTACK_CHANNELS || "card,mobile_money,bank_transfer")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    const payload: Record<string, unknown> = {
      email: ctx.email,
      amount: Number(o.total_minor),
      currency: o.currency || "GHS",
      reference,
      callback_url: `${ctx.appUrl.replace(/\/+$/, "")}/checkout/callback`,
      channels,
      metadata: {
        order_id: o.id,
        order_number: o.order_number,
        customer_id: o.customer_id,
        customer_name: ctx.customerName || o.email,
      },
    };
    if (plan.splitPayload) payload.split = plan.splitPayload;
    const init = await initializeTransaction(payload);
    await db.query(
      "UPDATE payments SET authorization_url = $1, access_code = $2, init_response = $3::jsonb, updated_at = now() WHERE id = $4",
      [init.authorization_url, init.access_code, JSON.stringify({ authorization_url: init.authorization_url, access_code: init.access_code, reference: init.reference, split_sent: plan.splitPayload }), paymentId],
    );
    return { paymentId, reference, authorizationUrl: init.authorization_url, mode, split: splitInfo };
  } catch (err) {
    const message = err instanceof PaystackError ? err.message : err instanceof Error ? err.message : "Paystack initialisation failed";
    await finalizePaymentFailure(db, paymentId, `Could not start payment: ${message}`);
    await audit(db, { actorType: "system", action: "payment.init_failed", entityType: "payment", entityId: paymentId, metadata: { reference, error: message } });
    throw new ApiError(502, `We could not start the Paystack payment: ${message}`);
  }
}

async function markOrderExpired(q: Queryable, o: OrderRow): Promise<void> {
  await q.query(
    "UPDATE payments SET status = 'failed', failure_reason = 'Payment window expired', updated_at = now() WHERE order_id = $1 AND status = 'pending'",
    [o.id],
  );
  await q.query("UPDATE payment_allocations SET status = 'failed', updated_at = now() WHERE order_id = $1 AND status = 'pending'", [o.id]);
  await q.query("UPDATE orders SET status = 'payment_failed', payment_status = 'failed', updated_at = now() WHERE id = $1", [o.id]);
  await releaseOrderStock(q, o.id, "release");
  await addOrderHistory(q, o.id, "payment_failed", "Payment window expired; reserved stock released.");
}

/* ------------------------------------------------------ finalize: success --- */
export type FinalizeResult = {
  alreadyProcessed: boolean;
  status: string;
  paymentStatus: string;
  orderId?: string;
  orderNumber?: string;
  latePayment?: boolean;
  splitApplied?: boolean;
  splitType?: string | null;
  allocations?: { beneficiary: "orva" | "vendor"; vendorName?: string; amountMinor: number; subaccount?: string | null; status: string }[];
};

export async function finalizePaymentSuccess(
  db: Db,
  paymentId: string,
  verify: any,
): Promise<FinalizeResult> {
  const outcome = await db.tx(async (q) => {
    const payRes = await q.query("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [paymentId]);
    const pay = payRes.rows[0] as PaymentRow | undefined;
    if (!pay) throw new ApiError(404, "Payment record not found.");
    if (pay.status === "success") {
      const o = (await q.query("SELECT id, order_number FROM orders WHERE id = $1", [pay.order_id])).rows[0];
      return { alreadyProcessed: true, pay, order: o, late: false, completed: false };
    }
    if (pay.status !== "pending") {
      return { alreadyProcessed: true, pay, order: null, late: false, completed: false };
    }
    // ---- Server-side validation of the Paystack verification payload ----
    const status = String(verify?.status || "").toLowerCase();
    if (status !== "success") throw new ApiError(400, "Payment has not been completed successfully.");
    if (verify?.reference !== pay.reference) throw new ApiError(400, "Payment reference mismatch.");
    const verifiedAmount = Number(verify?.amount);
    if (!Number.isFinite(verifiedAmount) || verifiedAmount !== Number(pay.amount_minor)) {
      await q.query("UPDATE payments SET gateway_response = $1, updated_at = now() WHERE id = $2", [`Amount mismatch: expected ${pay.amount_minor}, got ${verify?.amount}`, pay.id]);
      await audit(q, { actorType: "system", action: "payment.amount_mismatch", entityType: "payment", entityId: pay.id, metadata: { expected: pay.amount_minor, got: verify?.amount, reference: pay.reference } });
      throw new ApiError(400, "Payment amount does not match the order total.");
    }
    const verifiedCurrency = String(verify?.currency || pay.currency || "GHS").toUpperCase();
    if (verifiedCurrency !== String(pay.currency).toUpperCase()) {
      throw new ApiError(400, "Payment currency mismatch.");
    }

    const orderRes = await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [pay.order_id]);
    const order = orderRes.rows[0] as OrderRow | undefined;
    if (!order) throw new ApiError(404, "Order not found for this payment.");

    const paidAt = verify?.paid_at ? new Date(verify.paid_at) : new Date();
    const paidAtIso = Number.isNaN(paidAt.getTime()) ? new Date().toISOString() : paidAt.toISOString();
    const splitApplied = pay.provider === "paystack" && Boolean(pay.split_payload);

    // Record the successful capture first — money has genuinely been received.
    await q.query(
      `UPDATE payments SET status = 'success', paystack_transaction_id = $1, channel = $2, fees_minor = $3, gateway_response = $4,
         failure_reason = NULL, verified_at = now(), paid_at = $5, split_applied = $6, verify_response = $7::jsonb, updated_at = now()
       WHERE id = $8`,
      [
        verify?.id !== undefined && verify?.id !== null ? String(verify.id) : pay.paystack_transaction_id,
        verify?.channel || pay.channel || (pay.provider === "mock" ? "mock" : null),
        Number.isFinite(Number(verify?.fees)) ? Math.round(Number(verify.fees)) : 0,
        verify?.gateway_response || (pay.provider === "mock" ? "Mock payment approved" : "Successful"),
        paidAtIso,
        splitApplied,
        JSON.stringify(verify ?? {}),
        pay.id,
      ],
    );
    const allocStatus = pay.provider === "paystack" ? "paid" : "simulated";
    await q.query("UPDATE payment_allocations SET status = $1, updated_at = now() WHERE payment_id = $2 AND status = 'pending'", [allocStatus, pay.id]);

    const awaitingPayment = order.status === "pending_payment" || (order.status === "payment_failed" && order.payment_status !== "paid" && Number(order.amount_paid_minor) === 0);

    if (!awaitingPayment) {
      // Late capture (order expired/cancelled or already settled by another payment):
      // the capture is recorded, then flagged for review and refund.
      if (order.payment_status !== "paid" && order.payment_status !== "partially_refunded") {
        await q.query("UPDATE orders SET payment_status = 'paid', amount_paid_minor = $1, paid_at = COALESCE(paid_at, $2), updated_at = now() WHERE id = $3", [pay.amount_minor, paidAtIso, order.id]);
      }
      await addOrderHistory(q, order.id, "payment_received_late", `Payment ${pay.reference} received after the order was no longer awaiting payment — flagged for review and refund.`);
      await audit(q, { actorType: "system", action: "payment.late_capture", entityType: "order", entityId: order.id, metadata: { payment_id: pay.id, reference: pay.reference, amount: pay.amount_minor } });
      return { alreadyProcessed: false, pay, order, late: true, completed: false };
    }

    // If stock was released while waiting, reserve it again before accepting the payment.
    if (order.stock_state === "released" || order.status === "payment_failed") {
      try {
        await reserveOrderStock(q, order.id);
      } catch (stockErr) {
        // Paid but stock is gone: keep the capture, cancel the order and flag for refund.
        await q.query("UPDATE orders SET status = 'cancelled', payment_status = 'paid', amount_paid_minor = $1, paid_at = $2, cancelled_at = now(), updated_at = now() WHERE id = $3", [pay.amount_minor, paidAtIso, order.id]);
        await addOrderHistory(q, order.id, "payment_received_late", "Payment received but stock could not be re-reserved — flagged for refund.");
        await audit(q, { actorType: "system", action: "payment.late_capture_no_stock", entityType: "order", entityId: order.id, metadata: { payment_id: pay.id, error: stockErr instanceof Error ? stockErr.message : String(stockErr) } });
        return { alreadyProcessed: false, pay, order, late: true, completed: false };
      }
    }

    await q.query(
      `UPDATE orders SET status = 'paid', payment_status = 'paid', amount_paid_minor = $1, stock_state = 'deducted', paid_at = $2,
         payment_expires_at = NULL, updated_at = now() WHERE id = $3`,
      [pay.amount_minor, paidAtIso, order.id],
    );

    // Commission records (once per order item).
    const existingComm = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM commission_records WHERE order_id = $1", [order.id]);
    const items = (await q.query<OrderItemRow>("SELECT * FROM order_items WHERE order_id = $1", [order.id])).rows;
    if (Number(existingComm.rows[0]?.c ?? 0) === 0) {
      for (const it of items) {
        if (!it.vendor_id) continue;
        await q.query(
          `INSERT INTO commission_records (id, order_id, order_item_id, payment_id, vendor_id, base_amount_minor, commission_rate, commission_minor, vendor_share_minor)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [newId("com"), order.id, it.id, pay.id, it.vendor_id, it.line_total_minor, it.commission_rate, it.commission_minor, it.vendor_earn_minor],
        );
      }
      for (const it of items) {
        if (it.product_id) {
          await q.query("UPDATE products SET sold_count = sold_count + $1, updated_at = now() WHERE id = $2", [it.quantity, it.product_id]);
        }
      }
    }
    await addOrderHistory(
      q,
      order.id,
      "paid",
      pay.provider === "paystack"
        ? `Payment confirmed by Paystack (${pay.reference}${splitApplied ? ", dynamic split applied" : ", no split"})`
        : `Mock payment approved (${pay.reference}) — no real funds moved`,
    );
    return { alreadyProcessed: false, pay, order, late: false, completed: true };
  });

  const { pay, order: o } = outcome;
  const allocations = await loadAllocations(db, pay.id);
  const result: FinalizeResult = {
    alreadyProcessed: outcome.alreadyProcessed,
    status: "success",
    paymentStatus: "paid",
    orderId: outcome.order?.id ?? pay.order_id,
    orderNumber: outcome.order?.order_number,
    latePayment: outcome.late,
    splitApplied: pay.provider === "paystack" && Boolean(pay.split_payload),
    splitType: pay.split_type,
    allocations: allocations.map((a) => ({ beneficiary: a.beneficiary_type, vendorName: a.vendor_name || undefined, amountMinor: Number(a.amount_minor), subaccount: a.paystack_subaccount_code, status: a.status })),
  };
  if (outcome.completed && !outcome.alreadyProcessed) {
    await afterPaymentSuccess(db, pay, outcome.order as unknown as OrderRow, result);
  } else if (outcome.late && !outcome.alreadyProcessed && outcome.order) {
    await afterLatePayment(db, pay, outcome.order as unknown as OrderRow);
  }
  // Every successfully paid order gets a delivery record automatically so it is
  // ready for rider assignment on the logistics board. Best-effort: a failure here
  // never blocks the confirmed payment (admins can still book it manually).
  if (outcome.order && !outcome.late) {
    try {
      const { ensureDeliveryForOrder } = await import("./deliveries");
      await ensureDeliveryForOrder(db, outcome.order.id, { type: "system" });
    } catch (err) {
      console.error("[orva:payments] could not create delivery record", err instanceof Error ? err.message : err);
    }
  }
  return result;
}

export async function loadAllocations(q: Queryable, paymentId: string) {
  const r = await q.query(
    `SELECT a.*, v.business_name AS vendor_name FROM payment_allocations a LEFT JOIN vendors v ON v.id = a.vendor_id
     WHERE a.payment_id = $1 ORDER BY (a.beneficiary_type = 'orva') ASC, a.created_at ASC`,
    [paymentId],
  );
  return r.rows as any[];
}

async function afterPaymentSuccess(db: Db, pay: PaymentRow, order: OrderRow, result: FinalizeResult): Promise<void> {
  try {
    const settings = await getSettings(db);
    const link = orderLinkFor(order, pay.reference);
    const paidLabel = formatMoney(pay.amount_minor, { currency: pay.currency });
    const isMock = pay.provider !== "paystack";

    // Customer
    await notify(db, {
      audience: "customer",
      recipientId: order.customer_id,
      type: "payment_success",
      title: `Payment confirmed — order ${order.order_number}`,
      body: isMock
        ? `Your mock payment of ${paidLabel} was approved (local mode — no real money moved).`
        : `We received ${paidLabel} for order ${order.order_number}. Your order is now being prepared.`,
      link,
      data: { orderId: order.id, paymentId: pay.id },
    });
    if (settings.notifications.customerPayment && settings.notifications.emailEnabled && order.email) {
      await deliverEmail(db, {
        to: order.email,
        subject: `Payment confirmed — ORVA order ${order.order_number}`,
        html: simpleEmailHtml(
          "Payment confirmed",
          `<p>Hi ${esc(String(order.first_name || "there"))},</p><p>We've received <strong>${esc(paidLabel)}</strong> for order <strong>${esc(order.order_number)}</strong>.</p><p>We'll let you know as soon as your order is on its way.</p>`,
          { label: "View order", url: link },
        ),
        text: `Payment of ${paidLabel} confirmed for order ${order.order_number}. ${link}`,
        template: "payment_confirmed",
      });
    }

    // Vendors with items in this order
    const vendors = await db.query<{ vendor_id: string; business_name: string; email: string; phone: string | null; total: number; items: number }>(
      `SELECT oi.vendor_id, v.business_name, v.email, v.phone, sum(oi.line_total_minor)::int AS total, sum(oi.quantity)::int AS items
       FROM order_items oi JOIN vendors v ON v.id = oi.vendor_id
       WHERE oi.order_id = $1 AND oi.vendor_id IS NOT NULL GROUP BY oi.vendor_id, v.business_name, v.email, v.phone`,
      [order.id],
    );
    for (const v of vendors.rows) {
      const vendorLink = `/vendor/orders?order=${order.id}`;
      await notify(db, {
        audience: "vendor",
        recipientId: v.vendor_id,
        type: "new_order",
        title: `New paid order — ${order.order_number}`,
        body: `${v.items} item(s) worth ${formatMoney(v.total)} are ready for fulfilment.`,
        link: vendorLink,
        data: { orderId: order.id },
        topic: `vendor:${v.vendor_id}`,
      });
      if (settings.notifications.vendorNewOrder && settings.notifications.emailEnabled) {
        await deliverEmail(db, {
          to: v.email,
          subject: `New ORVA order ${order.order_number} — prepare fulfilment`,
          html: simpleEmailHtml(
            "You have a new order",
            `<p>Hi ${esc(v.business_name)},</p><p>Order <strong>${esc(order.order_number)}</strong> has been paid. You have <strong>${v.items}</strong> item(s) to fulfil for this order.</p><p>Please sign in to your vendor dashboard to confirm and ship the items.</p>`,
            { label: "Open vendor dashboard", url: vendorLink },
          ),
          text: `New paid order ${order.order_number}: ${v.items} item(s), ${formatMoney(v.total)}. ${vendorLink}`,
          template: "vendor_new_order",
        });
      }
      if (settings.notifications.vendorNewOrder && settings.notifications.whatsappEnabled && v.phone) {
        await deliverWhatsApp(db, { to: v.phone, body: `ORVA: New paid order ${order.order_number}. ${v.items} item(s) to fulfil. Open your dashboard to process it.`, template: "vendor_new_order" });
      }
    }

    // Admins
    if (settings.notifications.adminNewOrder) {
      await notifyAdmins(db, {
        type: "new_order",
        title: `New paid order ${order.order_number} — ${paidLabel}`,
        body: `${order.first_name || ""} ${order.last_name || ""} paid ${paidLabel}${isMock ? " (mock mode)" : result.splitApplied ? " via Paystack dynamic split" : " via Paystack"}.`,
        link: `/admin/orders/${order.id}`,
        roles: ["super_admin", "admin", "support"],
      });
    }
    await broadcast("orders", { orderId: order.id, status: "paid" });
  } catch (err) {
    console.error("[orva:payments] post-payment notifications failed", err instanceof Error ? err.message : err);
  }
}

async function afterLatePayment(db: Db, pay: PaymentRow, order: OrderRow): Promise<void> {
  try {
    await notifyAdmins(db, {
      type: "payment_late",
      title: `Action needed: late payment on ${order.order_number}`,
      body: `Payment ${pay.reference} (${formatMoney(pay.amount_minor)}) arrived after the order stopped awaiting payment. Review and refund if required.`,
      link: `/admin/payments?focus=${encodeURIComponent(pay.reference)}`,
    });
    await notify(db, {
      audience: "customer",
      recipientId: order.customer_id,
      type: "payment_late",
      title: `Payment received for order ${order.order_number}`,
      body: "We received your payment, but the order had expired or changed while it was processing. Our team will contact you and arrange a refund if the order cannot be fulfilled.",
      link: orderLinkFor(order, pay.reference),
    });
  } catch (err) {
    console.error("[orva:payments] late payment notification failed", err instanceof Error ? err.message : err);
  }
}

/* ------------------------------------------------------- finalize: failure --- */
export async function finalizePaymentFailure(db: Db, paymentId: string, reason: string): Promise<{ alreadyProcessed: boolean; status: string }> {
  const info = await db.tx(async (q) => {
    const payRes = await q.query("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [paymentId]);
    const pay = payRes.rows[0] as PaymentRow | undefined;
    if (!pay) throw new ApiError(404, "Payment record not found.");
    if (pay.status !== "pending") return { skip: true, pay: null as PaymentRow | null, order: null as OrderRow | null };
    await q.query("UPDATE payments SET status = 'failed', failure_reason = $1, gateway_response = COALESCE(gateway_response, $1), updated_at = now() WHERE id = $2", [reason.slice(0, 300), pay.id]);
    await q.query("UPDATE payment_allocations SET status = 'failed', updated_at = now() WHERE payment_id = $1 AND status = 'pending'", [pay.id]);
    const orderRes = await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [pay.order_id]);
    const order = orderRes.rows[0] as OrderRow | undefined;
    if (order && order.status === "pending_payment") {
      await q.query("UPDATE orders SET status = 'payment_failed', payment_status = 'failed', updated_at = now() WHERE id = $1", [order.id]);
      await releaseOrderStock(q, order.id, "release");
      await addOrderHistory(q, order.id, "payment_failed", `Payment attempt failed: ${reason}`.slice(0, 280));
    }
    return { skip: false, pay, order: order ?? null };
  });
  if (info.skip || !info.order || !info.pay) return { alreadyProcessed: true, status: "failed" };
  try {
    const order = info.order;
    await notify(db, {
      audience: "customer",
      recipientId: order.customer_id,
      type: "payment_failed",
      title: `Payment failed — order ${order.order_number}`,
      body: reason ? `Your payment could not be completed: ${reason}. You can retry payment from your order.` : "Your payment could not be completed. You can retry from your order.",
      link: orderLinkFor(order, info.pay.reference),
    });
    const settings = await getSettings(db);
    if (settings.notifications.customerPayment && settings.notifications.emailEnabled && order.email) {
      await deliverEmail(db, {
        to: order.email,
        subject: `Payment failed for ORVA order ${order.order_number}`,
        html: simpleEmailHtml("Payment not completed", `<p>Your payment for order <strong>${esc(order.order_number)}</strong> was not successful${reason ? `: ${esc(reason)}` : ""}.</p><p>No stock is held for unpaid orders — you can retry payment from your order page.</p>`, {
          label: "View order",
          url: orderLinkFor(order, info.pay.reference),
        }),
        text: `Payment failed for order ${order.order_number}: ${reason}`,
        template: "payment_failed",
      });
    }
    await broadcast("orders", { orderId: order.id, status: "payment_failed" });
  } catch (err) {
    console.error("[orva:payments] failure notification failed", err instanceof Error ? err.message : err);
  }
  return { alreadyProcessed: false, status: "failed" };
}

/* ---------------------------------------------------- verify by reference --- */
export async function verifyPaymentByReference(db: Db, reference: string): Promise<FinalizeResult & { gateway?: string }> {
  const res = await db.query("SELECT * FROM payments WHERE reference = $1", [reference]);
  const pay = res.rows[0] as PaymentRow | undefined;
  if (!pay) throw new ApiError(404, "Payment reference not found.");
  if (pay.status === "success") {
    const o = (await db.query("SELECT id, order_number FROM orders WHERE id = $1", [pay.order_id])).rows[0];
    const allocations = await loadAllocations(db, pay.id);
    return {
      alreadyProcessed: true,
      status: "success",
      paymentStatus: "paid",
      orderId: pay.order_id,
      orderNumber: o?.order_number,
      splitApplied: Boolean(pay.split_applied && pay.provider === "paystack"),
      splitType: pay.split_type,
      allocations: allocations.map((a) => ({ beneficiary: a.beneficiary_type, vendorName: a.vendor_name || undefined, amountMinor: Number(a.amount_minor), subaccount: a.paystack_subaccount_code, status: a.status })),
    };
  }
  if (pay.status === "failed" || pay.status === "abandoned" || pay.status === "reversed") {
    return { alreadyProcessed: true, status: "failed", paymentStatus: "failed", orderId: pay.order_id, gateway: pay.failure_reason || undefined };
  }
  if (pay.provider !== "paystack") {
    return { alreadyProcessed: false, status: "pending", paymentStatus: "pending", orderId: pay.order_id };
  }
  let data: any;
  try {
    data = await verifyTransaction(reference);
  } catch (err) {
    if (err instanceof PaystackError) {
      if (err.statusCode === 400 && /not found|no transaction/i.test(err.message)) {
        await finalizePaymentFailure(db, pay.id, `Paystack could not find transaction: ${err.message}`);
        return { alreadyProcessed: false, status: "failed", paymentStatus: "failed", orderId: pay.order_id, gateway: err.message };
      }
      throw new ApiError(502, "We could not verify this payment with Paystack right now. If you were debited, your order will update automatically once Paystack confirms the payment.");
    }
    throw err;
  }
  const st = String(data?.status || "").toLowerCase();
  if (st === "success") {
    return finalizePaymentSuccess(db, pay.id, data);
  }
  if (st === "failed" || st === "abandoned" || st === "reversed") {
    await finalizePaymentFailure(db, pay.id, data?.gateway_response || `Paystack status: ${st}`);
    return { alreadyProcessed: false, status: "failed", paymentStatus: "failed", orderId: pay.order_id, gateway: data?.gateway_response };
  }
  return { alreadyProcessed: false, status: "pending", paymentStatus: "pending", orderId: pay.order_id, gateway: st || "pending" };
}

/* ------------------------------------------------------- mock completion --- */
export async function completeMockPayment(
  db: Db,
  reference: string,
  outcome: "success" | "failed",
  actor?: { customerId?: string | null },
): Promise<FinalizeResult> {
  const res = await db.query("SELECT * FROM payments WHERE reference = $1", [reference]);
  const pay = res.rows[0] as PaymentRow | undefined;
  if (!pay) throw new ApiError(404, "Payment reference not found.");
  if (pay.provider !== "mock") throw new ApiError(400, "Only local mock payments can be completed with this endpoint.");
  const orderRes = await db.query("SELECT * FROM orders WHERE id = $1", [pay.order_id]);
  const order = orderRes.rows[0] as OrderRow | undefined;
  if (!order) throw new ApiError(404, "Order not found.");
  if (actor?.customerId && order.customer_id !== actor.customerId) throw new ApiError(403, "You cannot act on this payment.");
  if (pay.status === "success") {
    return { alreadyProcessed: true, status: "success", paymentStatus: "paid", orderId: order.id, orderNumber: order.order_number, splitApplied: false };
  }
  if (pay.status !== "pending") return { alreadyProcessed: true, status: "failed", paymentStatus: "failed", orderId: order.id, orderNumber: order.order_number };
  if (outcome === "success") {
    return finalizePaymentSuccess(db, pay.id, {
      id: `mock_${pay.reference}`,
      status: "success",
      reference: pay.reference,
      amount: Number(pay.amount_minor),
      currency: pay.currency,
      channel: "mock",
      fees: 0,
      gateway_response: "Mock approval (local mode)",
      paid_at: new Date().toISOString(),
      mock: true,
    });
  }
  await finalizePaymentFailure(db, pay.id, "Declined in mock checkout (simulated failure)");
  return { alreadyProcessed: false, status: "failed", paymentStatus: "failed", orderId: order.id, orderNumber: order.order_number };
}

/* ------------------------------------------------------------- expiry sweep --- */
export async function expireStaleOrders(db: Db, limit = 25): Promise<number> {
  const stale = await db.query<{ id: string }>(
    `SELECT id FROM orders WHERE status = 'pending_payment' AND payment_expires_at IS NOT NULL AND payment_expires_at < now() ORDER BY payment_expires_at ASC LIMIT ${Math.min(Math.max(limit, 1), 100)}`,
  );
  let count = 0;
  for (const row of stale.rows) {
    try {
      const done = await db.tx(async (q) => {
        const o = (await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [row.id])).rows[0] as OrderRow | undefined;
        if (!o || o.status !== "pending_payment") return false;
        if (o.payment_expires_at && new Date(o.payment_expires_at).getTime() >= Date.now()) return false;
        await markOrderExpired(q, o);
        return true;
      });
      if (done) {
        count += 1;
        await notify(db, {
          audience: "customer",
          recipientId: (await db.query<{ customer_id: string }>("SELECT customer_id FROM orders WHERE id = $1", [row.id])).rows[0]?.customer_id || "",
          type: "payment_expired",
          title: "Payment window expired",
          body: "Your unpaid order expired and its reserved stock was released. You can re-order at any time while stock lasts.",
          link: "/shop",
        }).catch(() => undefined);
      }
    } catch (err) {
      console.error("[orva:payments] failed to expire order", row.id, err instanceof Error ? err.message : err);
    }
  }
  return count;
}

/* ----------------------------------------------------------------- refunds --- */
export type RefundRow = {
  id: string;
  order_id: string;
  payment_id: string;
  amount_minor: number;
  reason: string;
  status: "pending" | "processing" | "processed" | "failed";
  restock: boolean;
  paystack_refund_id: string | null;
  paystack_response: any;
  error: string | null;
  requested_by: string | null;
  created_at: string;
  updated_at: string;
  processed_at: string | null;
};

export async function applyRefundProcessed(q: Queryable, refundId: string, providerResponse?: unknown): Promise<boolean> {
  // Must be called inside a transaction.
  const rRes = await q.query("SELECT * FROM refunds WHERE id = $1 FOR UPDATE", [refundId]);
  const refund = rRes.rows[0] as RefundRow | undefined;
  if (!refund) throw new ApiError(404, "Refund not found.");
  if (refund.status === "processed") return false;
  const oRes = await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [refund.order_id]);
  const order = oRes.rows[0] as OrderRow | undefined;
  if (!order) throw new ApiError(404, "Order not found for refund.");
  const payRes = await q.query("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [refund.payment_id]);
  const pay = payRes.rows[0] as PaymentRow | undefined;

  await q.query(
    "UPDATE refunds SET status = 'processed', processed_at = now(), error = NULL, paystack_response = COALESCE($1::jsonb, paystack_response), updated_at = now() WHERE id = $2",
    [providerResponse !== undefined ? JSON.stringify(providerResponse) : null, refund.id],
  );
  const newRefunded = Number(order.amount_refunded_minor) + Number(refund.amount_minor);
  const paid = Number(order.amount_paid_minor);
  const full = newRefunded >= paid;
  let newStatus = order.status;
  if (full) {
    newStatus = "refunded";
    if (order.stock_state === "deducted" && refund.restock) {
      // returns true only once; stock is restored exactly one time
      const restored = await releaseOrderStock(q, order.id, "restore");
      if (restored) await addOrderHistory(q, order.id, "stock_restored", "Stock returned to inventory after refund.");
    }
    await q.query("UPDATE payment_allocations SET status = 'reversed', updated_at = now() WHERE payment_id = $1 AND status IN ('paid','simulated','pending')", [refund.payment_id]);
    if (pay) await q.query("UPDATE payments SET status = 'reversed', updated_at = now() WHERE id = $1", [pay.id]);
  } else if (["paid", "processing", "shipped", "delivered", "completed"].includes(order.status)) {
    newStatus = "partially_refunded";
  }
  await q.query(
    "UPDATE orders SET status = $1, payment_status = $2, amount_refunded_minor = $3, updated_at = now() WHERE id = $4",
    [newStatus, full ? "refunded" : "partially_refunded", newRefunded, order.id],
  );
  await addOrderHistory(q, order.id, full ? "refunded" : "partially_refunded", `Refund of ${formatMoney(refund.amount_minor)} processed (${refund.reason}).${full && refund.restock ? " Stock restored." : ""}`);
  return true;
}

export async function createRefund(
  db: Db,
  input: { orderId: string; amountMinor: number; reason: string; restock: boolean; adminId?: string | null; adminEmail?: string | null },
): Promise<{ refundId: string; status: string; amountMinor: number; message: string }> {
  const amount = Math.round(Number(input.amountMinor));
  if (!Number.isFinite(amount) || amount <= 0) throw new ApiError(400, "Refund amount must be greater than zero.");
  const reason = String(input.reason || "").trim().slice(0, 500);
  if (reason.length < 3) throw new ApiError(400, "Please provide a reason for the refund.");

  // Phase 1: reserve the refund against the order (row lock prevents over-refunding).
  const prepared = await db.tx(async (q) => {
    const oRes = await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [input.orderId]);
    const order = oRes.rows[0] as OrderRow | undefined;
    if (!order) throw new ApiError(404, "Order not found.");
    if (Number(order.amount_paid_minor) <= 0) throw new ApiError(409, "This order has no captured payment to refund.");
    const payRes = await q.query("SELECT * FROM payments WHERE order_id = $1 AND status = 'success' ORDER BY created_at DESC LIMIT 1", [order.id]);
    const pay = payRes.rows[0] as PaymentRow | undefined;
    if (!pay) throw new ApiError(409, "No successful payment record was found for this order.");
    const pendingRes = await q.query<{ s: number }>("SELECT COALESCE(sum(amount_minor),0)::int AS s FROM refunds WHERE order_id = $1 AND status IN ('pending','processing')", [order.id]);
    const remaining = Number(order.amount_paid_minor) - Number(order.amount_refunded_minor) - Number(pendingRes.rows[0]?.s ?? 0);
    if (amount > remaining) throw new ApiError(400, `Refund exceeds the refundable balance of ${formatMoney(Math.max(remaining, 0))}.`);
    const refundId = newId("ref");
    await q.query(
      "INSERT INTO refunds (id, order_id, payment_id, amount_minor, reason, status, restock, requested_by) VALUES ($1,$2,$3,$4,$5,'pending',$6,$7)",
      [refundId, order.id, pay.id, amount, reason, input.restock, input.adminEmail || input.adminId || null],
    );
    return { refundId, order, pay };
  });

  const { refundId, order, pay } = prepared;

  // Phase 2a: mock / seeded payments are settled locally with an explicit note.
  if (pay.provider !== "paystack") {
    const marker = { mock: true, note: "Local mock refund — no funds moved through any payment provider." };
    await db.tx(async (q) => {
      await applyRefundProcessed(q, refundId, marker);
    });
    await afterRefundProcessed(db, refundId, order, amount, true);
    await audit(db, { actorType: "admin", actorId: input.adminId, actorEmail: input.adminEmail, action: "refund.processed_mock", entityType: "order", entityId: order.id, metadata: { refundId, amountMinor: amount } });
    return { refundId, status: "processed", amountMinor: amount, message: "Mock refund processed (no funds moved)." };
  }

  // Phase 2b: real Paystack refund via POST /refund.
  try {
    const res = await paystackCreateRefund({
      transaction: pay.paystack_transaction_id || pay.reference,
      amount,
      merchant_note: reason,
      customer_note: `ORVA refund for order ${order.order_number}`,
    });
    const providerStatus = String(res?.status || "").toLowerCase();
    const refundId_ = res?.id !== undefined ? String(res.id) : null;
    if (providerStatus === "processed") {
      await db.tx(async (q) => {
        await q.query("UPDATE refunds SET paystack_refund_id = $1 WHERE id = $2", [refundId_, refundId]);
        await applyRefundProcessed(q, refundId, res);
      });
      await afterRefundProcessed(db, refundId, order, amount, false);
      await audit(db, { actorType: "admin", actorId: input.adminId, actorEmail: input.adminEmail, action: "refund.processed", entityType: "order", entityId: order.id, metadata: { refundId, paystackRefundId: refundId_, amountMinor: amount } });
      return { refundId, status: "processed", amountMinor: amount, message: "Refund processed by Paystack." };
    }
    if (providerStatus === "failed") {
      const msg = res?.message || "Paystack reported the refund as failed.";
      await db.query("UPDATE refunds SET status = 'failed', paystack_refund_id = $1, paystack_response = $2::jsonb, error = $3, updated_at = now() WHERE id = $4", [refundId_, JSON.stringify(res), msg, refundId]);
      throw new ApiError(502, `Paystack refund failed: ${msg}`);
    }
    // pending / processing — Paystack will confirm via `refund.processed` webhook or manual reconcile.
    await db.query("UPDATE refunds SET status = 'processing', paystack_refund_id = $1, paystack_response = $2::jsonb, updated_at = now() WHERE id = $3", [refundId_, JSON.stringify(res), refundId]);
    await audit(db, { actorType: "admin", actorId: input.adminId, actorEmail: input.adminEmail, action: "refund.submitted", entityType: "order", entityId: order.id, metadata: { refundId, paystackRefundId: refundId_, amountMinor: amount } });
    return { refundId, status: "processing", amountMinor: amount, message: "Refund submitted to Paystack and is awaiting confirmation. Use Reconcile once Paystack has processed it." };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const msg = err instanceof PaystackError ? err.message : err instanceof Error ? err.message : "Refund request failed";
    await db.query("UPDATE refunds SET status = 'failed', error = $1, updated_at = now() WHERE id = $2", [msg.slice(0, 500), refundId]);
    await audit(db, { actorType: "admin", actorId: input.adminId, actorEmail: input.adminEmail, action: "refund.failed", entityType: "order", entityId: order.id, metadata: { refundId, error: msg } });
    throw new ApiError(502, `Paystack refund failed: ${msg}`);
  }
}

async function afterRefundProcessed(db: Db, refundId: string, orderBefore: OrderRow, amount: number, isMock: boolean): Promise<void> {
  try {
    const fresh = await db.query("SELECT * FROM orders WHERE id = $1", [orderBefore.id]);
    const order = fresh.rows[0] as OrderRow;
    const full = order.payment_status === "refunded";
    const settings = await getSettings(db);
    await notify(db, {
      audience: "customer",
      recipientId: order.customer_id,
      type: "refund_processed",
      title: `Refund processed — order ${order.order_number}`,
      body: `${formatMoney(amount)} has been refunded${isMock ? " (mock refund — no real funds moved)" : ""}${full ? "" : " as a partial refund"}. Allow a few business days for your bank or mobile money provider to reflect it.`,
      link: orderLinkFor(order),
      data: { orderId: order.id, refundId },
    });
    if (settings.notifications.customerPayment && settings.notifications.emailEnabled && order.email) {
      await deliverEmail(db, {
        to: order.email,
        subject: `Refund processed — ORVA order ${order.order_number}`,
        html: simpleEmailHtml(
          "Your refund has been processed",
          `<p>We've processed a refund of <strong>${esc(formatMoney(amount))}</strong> for order <strong>${esc(order.order_number)}</strong>.</p><p>${full ? "This was a full refund." : "This was a partial refund."}${isMock ? " (Local mock mode — no real funds were moved.)" : " Depending on your bank or mobile money provider, it may take a few business days to appear."}</p>`,
          { label: "View order", url: orderLinkFor(order) },
        ),
        text: `Refund of ${formatMoney(amount)} processed for order ${order.order_number}`,
        template: "refund_processed",
      });
    }
    await broadcast("orders", { orderId: order.id, status: order.status });
  } catch (err) {
    console.error("[orva:payments] refund notification failed", err instanceof Error ? err.message : err);
  }
}

export async function reconcileRefund(db: Db, refundId: string): Promise<{ status: string; message: string }> {
  const rRes = await db.query("SELECT * FROM refunds WHERE id = $1", [refundId]);
  const refund = rRes.rows[0] as RefundRow | undefined;
  if (!refund) throw new ApiError(404, "Refund not found.");
  if (refund.status === "processed") return { status: "processed", message: "Refund is already processed." };
  const payRes = await db.query("SELECT * FROM payments WHERE id = $1", [refund.payment_id]);
  const pay = payRes.rows[0] as PaymentRow | undefined;
  if (!pay) throw new ApiError(404, "Payment not found.");
  if (pay.provider !== "paystack") {
    await db.tx(async (q) => applyRefundProcessed(q, refund.id, { mock: true, reconciled: true }));
    const order = (await db.query("SELECT * FROM orders WHERE id = $1", [refund.order_id])).rows[0] as OrderRow;
    await afterRefundProcessed(db, refund.id, order, refund.amount_minor, true);
    return { status: "processed", message: "Mock refund marked processed." };
  }
  if (!refund.paystack_refund_id) throw new ApiError(400, "This refund has no Paystack refund ID to reconcile. It may have failed before reaching Paystack — retry by creating a new refund.");
  let res: any;
  try {
    res = await fetchRefund(refund.paystack_refund_id);
  } catch (err) {
    throw new ApiError(502, `Could not fetch refund from Paystack: ${err instanceof Error ? err.message : "unknown error"}`);
  }
  const st = String(res?.status || "").toLowerCase();
  if (st === "processed") {
    await db.tx(async (q) => applyRefundProcessed(q, refund.id, res));
    const order = (await db.query("SELECT * FROM orders WHERE id = $1", [refund.order_id])).rows[0] as OrderRow;
    await afterRefundProcessed(db, refund.id, order, refund.amount_minor, false);
    return { status: "processed", message: "Refund confirmed as processed by Paystack." };
  }
  if (st === "failed" || st === "reversed") {
    await db.query("UPDATE refunds SET status = 'failed', paystack_response = $1::jsonb, error = $2, updated_at = now() WHERE id = $3", [JSON.stringify(res), `Paystack reports refund status: ${st}`, refund.id]);
    return { status: "failed", message: `Paystack reports this refund as ${st}.` };
  }
  await db.query("UPDATE refunds SET status = 'processing', paystack_response = $1::jsonb, updated_at = now() WHERE id = $2", [JSON.stringify(res), refund.id]);
  return { status: "processing", message: `Paystack still shows this refund as "${st || "pending"}". Check again shortly.` };
}

/* ------------------------------------------------------------------ webhook --- */
export async function processPaystackWebhook(
  db: Db,
  event: { event?: string; data?: any },
  rawBody: string,
): Promise<{ status: number; body: { received: boolean; duplicate?: boolean; outcome?: string } }> {
  const eventName = String(event?.event || "unknown");
  const data = event?.data || {};
  const keyPart = data?.id ?? data?.reference ?? data?.transaction_reference ?? "unknown";
  const eventKey = `${eventName}:${keyPart}`;
  const eventId = newId("whk");
  const ins = await db.query(
    `INSERT INTO webhook_events (id, provider, event_key, event_type, payload, signature_valid, status)
     VALUES ($1,'paystack',$2,$3,$4::jsonb,TRUE,'received') ON CONFLICT (provider, event_key) DO NOTHING RETURNING id`,
    [eventId, eventKey, eventName, rawBody.slice(0, 100_000)],
  );
  if (ins.rowCount === 0) {
    return { status: 200, body: { received: true, duplicate: true, outcome: "duplicate_ignored" } };
  }
  try {
    let outcome = "ignored";
    if (eventName === "charge.success") {
      const reference = String(data?.reference || "");
      if (!reference) outcome = "ignored_no_reference";
      else {
        // Never trust the webhook payload alone — always re-verify server-side.
        const result = await verifyPaymentByReference(db, reference);
        outcome = `verified:${result.status}${result.latePayment ? ":late" : ""}`;
      }
    } else if (eventName === "charge.failed") {
      const reference = String(data?.reference || "");
      const pay = (await db.query("SELECT id, status FROM payments WHERE reference = $1", [reference])).rows[0];
      if (pay && pay.status === "pending") {
        await finalizePaymentFailure(db, pay.id, data?.gateway_response || "Paystack charge failed");
        outcome = "payment_failed";
      } else {
        outcome = "no_pending_payment";
      }
    } else if (eventName.startsWith("refund.")) {
      const refundId = data?.id !== undefined ? String(data.id) : "";
      const refund = (await db.query("SELECT * FROM refunds WHERE paystack_refund_id = $1", [refundId])).rows[0] as RefundRow | undefined;
      if (!refund) outcome = "refund_not_found";
      else if (eventName === "refund.processed" || String(data?.status || "").toLowerCase() === "processed") {
        const applied = await db.tx(async (q) => applyRefundProcessed(q, refund.id, data));
        outcome = applied ? "refund_processed" : "refund_already_processed";
        if (applied) {
          const order = (await db.query("SELECT * FROM orders WHERE id = $1", [refund.order_id])).rows[0] as OrderRow;
          await afterRefundProcessed(db, refund.id, order, refund.amount_minor, false);
        }
      } else if (eventName === "refund.failed" || String(data?.status || "").toLowerCase() === "failed") {
        await db.query("UPDATE refunds SET status = 'failed', error = $1, paystack_response = $2::jsonb, updated_at = now() WHERE id = $3", [data?.message || "Paystack refund failed", JSON.stringify(data), refund.id]);
        outcome = "refund_failed";
      } else {
        await db.query("UPDATE refunds SET status = 'processing', paystack_response = $1::jsonb, updated_at = now() WHERE id = $2", [JSON.stringify(data), refund.id]);
        outcome = "refund_pending";
      }
    } else if (eventName === "transfer.success" || eventName === "transfer.failed" || eventName === "transfer.reversed") {
      outcome = "transfer_event_logged";
    }
    await db.query("UPDATE webhook_events SET status = $1, processed_at = now() WHERE id = $2", [outcome.startsWith("verified:failed") ? "processed" : "processed", eventId]);
    return { status: 200, body: { received: true, outcome } };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Remove the dedupe row so Paystack's retry can be processed once the transient issue clears.
    await db.query("DELETE FROM webhook_events WHERE id = $1", [eventId]).catch(() => undefined);
    console.error(`[orva:webhook] ${eventKey} failed:`, message);
    return { status: 500, body: { received: false, outcome: "error" } };
  }
}
