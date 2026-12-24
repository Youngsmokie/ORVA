import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

const RANGE_DAYS: Record<string, number | null> = {
  "7": 7,
  "30": 30,
  "90": 90,
  "365": 365,
  all: null,
};

/** GET /api/admin/reports?range=7|30|90|365|all — live sales, vendor, payment and fulfilment reports. */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const requested = new URL(req.url).searchParams.get("range") || "30";
  const key = requested in RANGE_DAYS ? requested : "30";
  const days = RANGE_DAYS[key];
  const since = days === null ? null : new Date(Date.now() - days * 86_400_000).toISOString();

  // Paid orders inside the selected window. A null $1 means "all time".
  const inWindow = "($1::timestamptz IS NULL OR o.paid_at >= $1::timestamptz)";
  const PAID = `o.paid_at IS NOT NULL AND o.amount_paid_minor > 0 AND ${inWindow}`;
  const LIVE_SALE = `o.amount_paid_minor > 0 AND o.payment_status <> 'refunded' AND o.status NOT IN ('cancelled','refunded') AND ${inWindow}`;

  const [summaryRes, dailyRes, statusRes, paymentRes, topProductsRes, vendorsRes, refundsRes, deliveriesRes, settlementsRes, inventoryRes, customersRes] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*) FILTER (WHERE ${PAID})::int AS paid_orders,
         COALESCE(SUM(o.amount_paid_minor) FILTER (WHERE ${PAID}), 0)::int AS gross_paid,
         COALESCE(SUM(o.amount_refunded_minor) FILTER (WHERE ${PAID}), 0)::int AS refunded_total,
         COUNT(*) FILTER (WHERE o.status IN ('pending_payment','payment_failed'))::int AS unpaid_orders,
         COUNT(*) FILTER (WHERE o.status IN ('paid','processing','shipped'))::int AS in_progress_orders,
         COUNT(*) FILTER (WHERE o.status = 'delivered')::int AS delivered_orders,
         COUNT(*) FILTER (WHERE o.status = 'completed')::int AS completed_orders
       FROM orders o`,
      [since],
    ),
    db.query(
      `SELECT to_char(date_trunc('day', o.paid_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
              COALESCE(SUM(o.amount_paid_minor), 0)::int AS paid,
              COALESCE(SUM(o.amount_refunded_minor), 0)::int AS refunded,
              COUNT(*)::int AS orders
       FROM orders o
       WHERE ${PAID}
       GROUP BY 1 ORDER BY 1 DESC`,
      [since],
    ),
    db.query(
      `SELECT o.status, COUNT(*)::int AS c, COALESCE(SUM(o.total_minor), 0)::int AS value
       FROM orders o WHERE ${inWindow} GROUP BY o.status ORDER BY c DESC`,
      [since],
    ),
    db.query(
      `SELECT p.provider, p.mode, p.status, COUNT(*)::int AS c, COALESCE(SUM(p.amount_minor), 0)::int AS amount
       FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE ${inWindow} GROUP BY p.provider, p.mode, p.status ORDER BY c DESC`,
      [since],
    ),
    db.query(
      `SELECT oi.product_id, COALESCE(p.name, oi.product_name) AS name, p.slug,
              COALESCE(SUM(oi.quantity), 0)::int AS units,
              COALESCE(SUM(oi.line_total_minor), 0)::int AS revenue,
              COALESCE(SUM(oi.commission_minor), 0)::int AS commission,
              COALESCE(SUM(oi.vendor_earn_minor), 0)::int AS vendor_earn,
              COALESCE(SUM(oi.orva_earn_minor), 0)::int AS orva_earn
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE ${LIVE_SALE}
       GROUP BY oi.product_id, COALESCE(p.name, oi.product_name), p.slug
       ORDER BY revenue DESC LIMIT 25`,
      [since],
    ),
    db.query(
      `SELECT v.id, v.business_name, v.status,
              COALESCE(SUM(oi.line_total_minor) FILTER (WHERE o.id IS NOT NULL), 0)::int AS revenue,
              COALESCE(SUM(oi.commission_minor) FILTER (WHERE o.id IS NOT NULL), 0)::int AS commission,
              COALESCE(SUM(oi.vendor_earn_minor) FILTER (WHERE o.id IS NOT NULL), 0)::int AS vendor_earn,
              COUNT(DISTINCT oi.order_id) FILTER (WHERE o.id IS NOT NULL)::int AS orders
       FROM vendors v
       LEFT JOIN order_items oi ON oi.vendor_id = v.id
       LEFT JOIN orders o ON o.id = oi.order_id AND ${LIVE_SALE}
       GROUP BY v.id, v.business_name, v.status
       HAVING COUNT(oi.id) FILTER (WHERE o.id IS NOT NULL) > 0
       ORDER BY revenue DESC, v.business_name ASC LIMIT 25`,
      [since],
    ),
    db.query(
      `SELECT r.status, COUNT(*)::int AS c, COALESCE(SUM(r.amount_minor), 0)::int AS amount
       FROM refunds r JOIN orders o ON o.id = r.order_id
       WHERE ${inWindow} GROUP BY r.status ORDER BY c DESC`,
      [since],
    ),
    db.query(
      `SELECT d.status, d.delivery_type, COUNT(*)::int AS c
       FROM deliveries d JOIN orders o ON o.id = d.order_id
       WHERE ${inWindow} GROUP BY d.status, d.delivery_type ORDER BY c DESC`,
      [since],
    ),
    db.query(
      `SELECT s.status, COUNT(*)::int AS c, COALESCE(SUM(s.amount_minor), 0)::int AS amount
       FROM settlements s
       WHERE $1::timestamptz IS NULL OR s.created_at >= $1::timestamptz
       GROUP BY s.status ORDER BY c DESC`,
      [since],
    ),
    db.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'published' AND approval_status = 'approved')::int AS published,
         COUNT(*) FILTER (WHERE status = 'draft')::int AS drafts,
         COUNT(*) FILTER (WHERE status = 'archived')::int AS archived,
         COUNT(*) FILTER (WHERE approval_status = 'pending')::int AS pending_approval,
         COUNT(*) FILTER (WHERE status = 'published' AND approval_status = 'approved' AND stock_quantity = 0)::int AS out_of_stock,
         COUNT(*) FILTER (WHERE status = 'published' AND approval_status = 'approved' AND stock_quantity > 0 AND stock_quantity <= low_stock_threshold)::int AS low_stock
       FROM products`,
    ),
    db.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE $1::timestamptz IS NOT NULL AND created_at >= $1::timestamptz)::int AS joined,
              COUNT(*) FILTER (WHERE is_guest = FALSE)::int AS registered
       FROM customers`,
      [since],
    ),
  ]);

  const lowStock = await db.query(
    `SELECT p.id, p.name, p.slug, p.stock_quantity, p.low_stock_threshold, p.status,
            (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url
     FROM products p
     WHERE p.status = 'published' AND p.approval_status = 'approved' AND p.stock_quantity <= p.low_stock_threshold
     ORDER BY p.stock_quantity ASC, p.name ASC LIMIT 20`,
  );

  const s = summaryRes.rows[0] || {};
  const grossPaid = Number(s.gross_paid || 0);
  const refundedTotal = Number(s.refunded_total || 0);
  const paidOrders = Number(s.paid_orders || 0);

  const earnRes = await db.query(
    `SELECT COALESCE(SUM(oi.line_total_minor), 0)::int AS item_revenue,
            COALESCE(SUM(oi.commission_minor), 0)::int AS commission,
            COALESCE(SUM(oi.vendor_earn_minor), 0)::int AS vendor_earn,
            COALESCE(SUM(oi.orva_earn_minor), 0)::int AS orva_earn
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE ${LIVE_SALE}`,
    [since],
  );
  const earn = earnRes.rows[0] || {};

  return jsonOk({
    range: key,
    rangeDays: days,
    generatedAt: new Date().toISOString(),
    summary: {
      paidOrders,
      grossPaidMinor: grossPaid,
      refundedMinor: refundedTotal,
      netMinor: grossPaid - refundedTotal,
      averageOrderMinor: paidOrders > 0 ? Math.round(grossPaid / paidOrders) : 0,
      itemRevenueMinor: Number(earn.item_revenue || 0),
      commissionMinor: Number(earn.commission || 0),
      vendorEarnMinor: Number(earn.vendor_earn || 0),
      orvaEarnMinor: Number(earn.orva_earn || 0),
      unpaidOrders: Number(s.unpaid_orders || 0),
      inProgressOrders: Number(s.in_progress_orders || 0),
      deliveredOrders: Number(s.delivered_orders || 0),
      completedOrders: Number(s.completed_orders || 0),
      customersTotal: Number(customersRes.rows[0]?.total || 0),
      customersNew: Number(customersRes.rows[0]?.joined || 0),
      customersRegistered: Number(customersRes.rows[0]?.registered || 0),
    },
    daily: dailyRes.rows.map((r) => ({
      day: r.day,
      paidMinor: Number(r.paid),
      refundedMinor: Number(r.refunded),
      orders: Number(r.orders),
    })),
    orderStatus: statusRes.rows.map((r) => ({ status: r.status, count: Number(r.c), valueMinor: Number(r.value) })),
    payments: paymentRes.rows.map((r) => ({ provider: r.provider, mode: r.mode, status: r.status, count: Number(r.c), amountMinor: Number(r.amount) })),
    topProducts: topProductsRes.rows.map((r) => ({
      productId: r.product_id,
      name: r.name,
      slug: r.slug,
      units: Number(r.units),
      revenueMinor: Number(r.revenue),
      commissionMinor: Number(r.commission),
      vendorEarnMinor: Number(r.vendor_earn),
      orvaEarnMinor: Number(r.orva_earn),
    })),
    vendors: vendorsRes.rows.map((r) => ({
      id: r.id,
      name: r.business_name,
      status: r.status,
      revenueMinor: Number(r.revenue),
      commissionMinor: Number(r.commission),
      vendorEarnMinor: Number(r.vendor_earn),
      orders: Number(r.orders),
    })),
    refunds: refundsRes.rows.map((r) => ({ status: r.status, count: Number(r.c), amountMinor: Number(r.amount) })),
    deliveries: deliveriesRes.rows.map((r) => ({ status: r.status, deliveryType: r.delivery_type, count: Number(r.c) })),
    settlements: settlementsRes.rows.map((r) => ({ status: r.status, count: Number(r.c), amountMinor: Number(r.amount) })),
    inventory: {
      published: Number(inventoryRes.rows[0]?.published || 0),
      drafts: Number(inventoryRes.rows[0]?.drafts || 0),
      archived: Number(inventoryRes.rows[0]?.archived || 0),
      pendingApproval: Number(inventoryRes.rows[0]?.pending_approval || 0),
      outOfStock: Number(inventoryRes.rows[0]?.out_of_stock || 0),
      lowStock: Number(inventoryRes.rows[0]?.low_stock || 0),
      lowStockItems: lowStock.rows.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        stockQuantity: Number(p.stock_quantity),
        lowStockThreshold: Number(p.low_stock_threshold),
      })),
    },
  });
}, { csrf: false });
