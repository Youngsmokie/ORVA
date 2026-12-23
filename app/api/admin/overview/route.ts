import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { getPaymentMode } from "@/lib/server/settings";
import { expireStaleOrders } from "@/lib/server/payments";

export const dynamic = "force-dynamic";

/** GET /api/admin/overview — every number here is aggregated from live database records. */
export const GET = route(async () => {
  await requireAdmin();
  const db = await getDb();
  // Opportunistic cleanup of expired unpaid orders (also runs via /api/cron/maintenance).
  await expireStaleOrders(db, 10).catch(() => 0);

  const PAID = "o.amount_paid_minor > 0 AND o.paid_at IS NOT NULL";
  const REFUNDED_OUT = "o.payment_status NOT IN ('refunded')";

  const [kpi, statusCounts, dailyRes, recentOrders, topProducts, topVendors, vendorCounts, productCounts, supportCounts, refundCounts, recentPayments, webhookIssues, recentAudit] = await Promise.all([
    db.query(
      `SELECT
         COALESCE(SUM(o.amount_paid_minor) FILTER (WHERE ${PAID}), 0)::int AS gross_paid,
         COALESCE(SUM(o.amount_refunded_minor) FILTER (WHERE ${PAID}), 0)::int AS refunded_total,
         COUNT(*) FILTER (WHERE ${PAID})::int AS paid_orders,
         COUNT(*) FILTER (WHERE ${PAID} AND o.paid_at >= now() - interval '30 days')::int AS paid_orders_30d,
         COALESCE(SUM(o.amount_paid_minor) FILTER (WHERE ${PAID} AND o.paid_at >= now() - interval '30 days'), 0)::int AS gross_paid_30d,
         COALESCE(SUM(o.amount_refunded_minor) FILTER (WHERE ${PAID} AND o.paid_at >= now() - interval '30 days'), 0)::int AS refunded_30d,
         COUNT(*) FILTER (WHERE o.status IN ('pending_payment','payment_failed'))::int AS unpaid_orders
       FROM orders o`,
    ),
    db.query("SELECT status, count(*)::int AS c FROM orders GROUP BY status"),
    db.query(
      `SELECT to_char(date_trunc('day', o.paid_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
              COALESCE(SUM(o.amount_paid_minor), 0)::int AS paid, COUNT(*)::int AS orders, COALESCE(SUM(o.amount_refunded_minor), 0)::int AS refunded
       FROM orders o WHERE ${PAID} AND o.paid_at >= now() - interval '14 days' GROUP BY 1 ORDER BY 1`,
    ),
    db.query(
      `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_minor, o.amount_paid_minor, o.placed_at, o.paid_at, o.fulfilment_type,
              cu.first_name, cu.last_name, cu.email,
              (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id) AS item_count
       FROM orders o JOIN customers cu ON cu.id = o.customer_id ORDER BY o.placed_at DESC LIMIT 8`,
    ),
    db.query(
      `SELECT p.id, p.name, p.slug, p.sold_count, p.stock_quantity, p.price_minor, p.rating_avg, p.status, p.approval_status,
              (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url,
              COALESCE((SELECT SUM(oi.line_total_minor) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND ${PAID}), 0)::int AS revenue
       FROM products p ORDER BY p.sold_count DESC, p.created_at DESC LIMIT 6`,
    ),
    db.query(
      `SELECT v.id, v.business_name, v.slug, v.status,
              COALESCE(SUM(oi.line_total_minor) FILTER (WHERE ${PAID}), 0)::int AS revenue,
              COALESCE(SUM(oi.vendor_earn_minor) FILTER (WHERE ${PAID}), 0)::int AS earnings,
              COALESCE(SUM(oi.commission_minor) FILTER (WHERE ${PAID}), 0)::int AS commission,
              COUNT(DISTINCT oi.order_id) FILTER (WHERE ${PAID})::int AS orders
       FROM vendors v LEFT JOIN order_items oi ON oi.vendor_id = v.id LEFT JOIN orders o ON o.id = oi.order_id
       GROUP BY v.id ORDER BY revenue DESC, v.business_name ASC LIMIT 6`,
    ),
    db.query("SELECT status, count(*)::int AS c FROM vendors GROUP BY status"),
    db.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'published' AND approval_status = 'approved')::int AS published,
         COUNT(*) FILTER (WHERE approval_status = 'pending')::int AS pending_approval,
         COUNT(*) FILTER (WHERE status = 'draft')::int AS drafts,
         COUNT(*) FILTER (WHERE status = 'archived')::int AS archived,
         COUNT(*) FILTER (WHERE status = 'published' AND approval_status = 'approved' AND stock_quantity <= low_stock_threshold)::int AS low_stock
       FROM products`,
    ),
    db.query("SELECT status, mode, count(*)::int AS c FROM support_conversations GROUP BY status, mode"),
    db.query("SELECT status, count(*)::int AS c, COALESCE(SUM(amount_minor),0)::int AS amount FROM refunds GROUP BY status"),
    db.query(
      `SELECT p.id, p.reference, p.provider, p.mode, p.status, p.amount_minor, p.split_applied, p.split_type, p.channel, p.created_at, p.paid_at,
              o.order_number, o.id AS order_id
       FROM payments p JOIN orders o ON o.id = p.order_id ORDER BY p.created_at DESC LIMIT 8`,
    ),
    db.query("SELECT count(*)::int AS c FROM webhook_events WHERE status = 'failed'"),
    db.query("SELECT id, actor_type, actor_email, action, entity_type, entity_id, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 8"),
  ]);

  const k = kpi.rows[0] || {};
  const grossPaid = Number(k.gross_paid || 0);
  const refundedTotal = Number(k.refunded_total || 0);
  const gross30 = Number(k.gross_paid_30d || 0);
  const refunded30 = Number(k.refunded_30d || 0);
  const paidOrders = Number(k.paid_orders || 0);
  const paidOrders30 = Number(k.paid_orders_30d || 0);

  // Revenue earned by ORVA: commissions on vendor items + full proceeds of ORVA-owned items (paid orders, net of refunds proportionally).
  const earn = await db.query(
    `SELECT COALESCE(SUM(oi.commission_minor), 0)::int AS commission, COALESCE(SUM(oi.vendor_earn_minor), 0)::int AS vendor_earnings,
            COALESCE(SUM(oi.orva_earn_minor), 0)::int AS orva_earn, COALESCE(SUM(oi.line_total_minor), 0)::int AS item_revenue
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.amount_paid_minor > 0 AND o.payment_status <> 'refunded'`,
  );
  const e = earn.rows[0] || {};
  const customersRes = await db.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE is_guest = FALSE)::int AS registered FROM customers");
  const c = customersRes.rows[0] || {};

  // Fill the 14-day chart window so gaps render as zero.
  const dayMap = new Map<string, { paid: number; orders: number; refunded: number }>();
  for (const row of dailyRes.rows) dayMap.set(row.day, { paid: Number(row.paid), orders: Number(row.orders), refunded: Number(row.refunded) });
  const salesSeries: { day: string; paidMinor: number; refundedMinor: number; orders: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    const hit = dayMap.get(d);
    salesSeries.push({ day: d, paidMinor: hit?.paid || 0, refundedMinor: hit?.refunded || 0, orders: hit?.orders || 0 });
  }

  const vc: Record<string, number> = {};
  for (const r of vendorCounts.rows) vc[r.status] = Number(r.c);
  const pc = productCounts.rows[0] || {};
  let openSupport = 0;
  let humanSupport = 0;
  let aiSupport = 0;
  let resolvedSupport = 0;
  for (const s of supportCounts.rows) {
    if (s.status === "resolved") resolvedSupport += Number(s.c);
    else {
      openSupport += Number(s.c);
      if (s.mode === "human") humanSupport += Number(s.c);
      else aiSupport += Number(s.c);
    }
  }
  const refunds = refundCounts.rows.map((r) => ({ status: r.status, count: Number(r.c), amountMinor: Number(r.amount) }));
  const sc: Record<string, number> = {};
  for (const r of statusCounts.rows) sc[r.status] = Number(r.c);

  return jsonOk({
    payment: { mode: getPaymentMode().mode, paystackMode: getPaymentMode().paystackMode },
    kpis: {
      grossPaidMinor: grossPaid,
      refundedMinor: refundedTotal,
      netRevenueMinor: grossPaid - refundedTotal,
      gross30Minor: gross30,
      net30Minor: gross30 - refunded30,
      paidOrders,
      paidOrders30,
      unpaidOrders: Number(k.unpaid_orders || 0),
      averageOrderMinor: paidOrders > 0 ? Math.round(grossPaid / paidOrders) : 0,
      orvaEarningsMinor: Number(e.orva_earn || 0),
      commissionMinor: Number(e.commission || 0),
      vendorEarningsMinor: Number(e.vendor_earnings || 0),
      itemRevenueMinor: Number(e.item_revenue || 0),
      customersTotal: Number(c.total || 0),
      customersRegistered: Number(c.registered || 0),
    },
    orderStatusCounts: sc,
    salesSeries,
    recentOrders: recentOrders.rows.map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      status: o.status,
      paymentStatus: o.payment_status,
      totalMinor: Number(o.total_minor),
      amountPaidMinor: Number(o.amount_paid_minor),
      placedAt: new Date(o.placed_at).toISOString(),
      paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
      customerName: `${o.first_name} ${o.last_name}`.trim(),
      email: o.email,
      itemCount: Number(o.item_count),
      fulfilmentType: o.fulfilment_type,
    })),
    topProducts: topProducts.rows.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      soldCount: Number(p.sold_count),
      stockQuantity: Number(p.stock_quantity),
      priceMinor: Number(p.price_minor),
      ratingAvg: Number(p.rating_avg),
      revenueMinor: Number(p.revenue),
      imageUrl: p.image_url,
      status: p.status,
      approvalStatus: p.approval_status,
    })),
    topVendors: topVendors.rows.map((v) => ({
      id: v.id,
      name: v.business_name,
      slug: v.slug,
      status: v.status,
      revenueMinor: Number(v.revenue),
      earningsMinor: Number(v.earnings),
      commissionMinor: Number(v.commission),
      orders: Number(v.orders),
    })),
    vendors: { approved: vc.approved || 0, pending: (vc.pending || 0) + (vc.more_info || 0), suspended: vc.suspended || 0, rejected: vc.rejected || 0, total: Object.values(vc).reduce((a, b) => a + b, 0) },
    products: {
      published: Number(pc.published || 0),
      pendingApproval: Number(pc.pending_approval || 0),
      drafts: Number(pc.drafts || 0),
      archived: Number(pc.archived || 0),
      lowStock: Number(pc.low_stock || 0),
    },
    support: { open: openSupport, awaitingHuman: humanSupport, aiActive: aiSupport, resolved: resolvedSupport },
    refunds,
    pendingRefunds: refunds.filter((r) => r.status === "pending" || r.status === "processing").reduce((s, r) => s + r.count, 0),
    recentPayments: recentPayments.rows.map((p) => ({
      id: p.id,
      reference: p.reference,
      provider: p.provider,
      mode: p.mode,
      status: p.status,
      amountMinor: Number(p.amount_minor),
      splitApplied: Boolean(p.split_applied),
      splitType: p.split_type,
      channel: p.channel,
      createdAt: new Date(p.created_at).toISOString(),
      paidAt: p.paid_at ? new Date(p.paid_at).toISOString() : null,
      orderNumber: p.order_number,
      orderId: p.order_id,
    })),
    webhookFailures: Number(webhookIssues.rows[0]?.c ?? 0),
    recentAudit: recentAudit.rows.map((a) => ({ id: a.id, actorType: a.actor_type, actorEmail: a.actor_email, action: a.action, entityType: a.entity_type, entityId: a.entity_id, createdAt: new Date(a.created_at).toISOString() })),
  });
}, { csrf: false });
