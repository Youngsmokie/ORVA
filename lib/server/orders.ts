import "server-only";
import type { Db, Queryable } from "./db";
import { ApiError } from "./http";
import { newId, hashPassword, guestPasswordPlaceholder } from "./crypto";
import { audit, startSession } from "./auth";
import { isEmail, str, formatMoney, formatDate, ORDER_STATUS_LABEL, FULFILMENT_STATUS_LABEL, type CommerceSettings } from "../shared";
import { getSettings } from "./settings";
import { regionDeliverySurchargeMinor } from "../delivery";
import { notify, notifyAdmins, deliverEmail, broadcast, simpleEmailHtml } from "./notify";
import { reserveOrderStock, releaseOrderStock, addOrderHistory } from "./order-stock";
import { effectiveCommissionRate } from "./vendor-accounts";
import { HOLD_MINUTES, holdIntervalSql, orderLinkFor, type OrderRow, type OrderItemRow, type RefundRow, type PaymentRow } from "./payments";

export type PlaceOrderInput = {
  fulfilmentType: string;
  fullName?: string;
  phone?: string;
  email?: string;
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  country?: string;
  postalCode?: string;
  note?: string;
  saveAddress?: boolean;
  addressId?: string;
  createAccount?: boolean;
  password?: string;
};

export type PlaceOrderCtx = { req: Request; customerId: string | null; guestToken: string | null; appUrl: string };

type CartLine = {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  name: string;
  slug: string;
  price_minor: number;
  compare_at_price_minor: number | null;
  product_stock: number;
  status: string;
  approval_status: string;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_status: string | null;
  vendor_commission_rate: string | number | null;
  image_url: string | null;
  variant_price_minor: number | null;
  variant_stock: number | null;
  variant_active: boolean | null;
  variant_sku: string | null;
  option1_name: string | null;
  option1_value: string | null;
  option2_name: string | null;
  option2_value: string | null;
};

export async function placeOrderFromCart(db: Db, input: PlaceOrderInput, ctx: PlaceOrderCtx) {
  const fulfilment = input.fulfilmentType === "pickup" ? "pickup" : "delivery";
  const note = str(input.note, 500);
  const passwordHash = input.createAccount && !ctx.customerId && input.password ? await hashPassword(String(input.password)) : null;
  const wantsAccount = Boolean(input.createAccount && !ctx.customerId && passwordHash);
  const guestEmail = str(input.email, 200).toLowerCase();
  const guestName = str(input.fullName, 120);
  const [guestFirst, ...guestRest] = guestName.split(/\s+/).filter(Boolean);
  const guestLast = guestRest.join(" ") || "";

  const prepared = await db.tx(async (q) => {
    const settings = await getSettings(q);
    const commerce = settings.commerce;
    if (fulfilment === "pickup" && !commerce.pickupEnabled) throw new ApiError(400, "Pickup is not available right now. Please choose delivery.");

    // ---- customer / guest resolution ----
    let customer: any = null;
    let customerId = ctx.customerId as string | null;
    if (ctx.customerId) {
      customer = (await q.query("SELECT * FROM customers WHERE id = $1 AND status = 'active'", [ctx.customerId])).rows[0];
      if (!customer) throw new ApiError(403, "Your account is not active. Please sign in again or contact support.");
    } else {
      if (!isEmail(guestEmail)) throw new ApiError(400, "Please enter a valid email address.");
      if (!guestFirst) throw new ApiError(400, "Please enter your full name.");
      const existing = (await q.query("SELECT * FROM customers WHERE lower(email) = $1", [guestEmail])).rows[0];
      if (wantsAccount) {
        if (existing && !existing.is_guest) throw new ApiError(409, "An ORVA account already exists for this email. Please sign in first, then complete your order.");
        customerId = existing ? existing.id : newId("cus");
        customer = existing ?? null;
        await q.query(
          `INSERT INTO customers (id, first_name, last_name, email, phone, password_hash, is_guest, email_verified_at)
           VALUES ($1,$2,$3,$4,$5,$6,FALSE,now())
           ON CONFLICT (id) DO UPDATE SET first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, phone = EXCLUDED.phone,
             password_hash = EXCLUDED.password_hash, is_guest = FALSE, updated_at = now()`,
          [customerId, guestFirst, guestLast, guestEmail, str(input.phone || "", 30) || null, passwordHash],
        );
      } else if (existing) {
        if (existing.status !== "active") throw new ApiError(403, "This account has been suspended. Please contact ORVA support.");
        customerId = existing.id;
        customer = existing;
      } else {
        // Lightweight guest-checkout record: keeps the order tied to an email address that can later be claimed.
        customerId = newId("cus");
        await q.query(
          "INSERT INTO customers (id, first_name, last_name, email, phone, password_hash, is_guest) VALUES ($1,$2,$3,$4,$5,$6,TRUE)",
          [customerId, guestFirst, guestLast, guestEmail, str(input.phone || "", 30) || null, guestPasswordPlaceholder()],
        );
      }
    }
    const accountEmail = customer ? customer.email : guestEmail;

    // ---- cart ----
    const cartRow = ctx.customerId
      ? (await q.query("SELECT * FROM carts WHERE customer_id = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT 1", [ctx.customerId])).rows[0]
      : ctx.guestToken
        ? (await q.query("SELECT * FROM carts WHERE guest_token = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT 1", [ctx.guestToken])).rows[0]
        : null;
    if (!cartRow) throw new ApiError(400, "Your bag is empty.");
    const cartLines = (
      await q.query<CartLine>(
        `SELECT ci.id, ci.product_id, ci.variant_id, ci.quantity, p.name, p.slug, p.price_minor, p.compare_at_price_minor,
                p.stock_quantity AS product_stock, p.status, p.approval_status, p.vendor_id, v.business_name AS vendor_name,
                v.status AS vendor_status, v.commission_rate AS vendor_commission_rate,
                (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS image_url,
                pv.price_minor AS variant_price_minor, pv.stock_quantity AS variant_stock, pv.is_active AS variant_active, pv.sku AS variant_sku,
                pv.option1_name, pv.option1_value, pv.option2_name, pv.option2_value
         FROM cart_items ci JOIN products p ON p.id = ci.product_id LEFT JOIN vendors v ON v.id = p.vendor_id
         LEFT JOIN product_variants pv ON pv.id = ci.variant_id
         WHERE ci.cart_id = $1 ORDER BY ci.created_at ASC`,
        [cartRow.id],
      )
    ).rows;
    if (cartLines.length === 0) throw new ApiError(400, "Your bag is empty.");

    // ---- delivery details ----
    let address: Record<string, string> | null = null;
    let phone = str(input.phone || customer?.phone || "", 30);
    if (fulfilment === "delivery") {
      if (ctx.customerId && input.addressId) {
        const a = (await q.query("SELECT * FROM customer_addresses WHERE id = $1 AND customer_id = $2", [input.addressId, ctx.customerId])).rows[0];
        if (!a) throw new ApiError(400, "The selected delivery address could not be found.");
        address = { fullName: a.full_name, phone: a.phone, line1: a.line1, line2: a.line2 || "", city: a.city, region: a.region, country: a.country || "Ghana", postalCode: a.postal_code || "" };
        phone = a.phone;
      } else {
        address = {
          fullName: str(input.fullName || (customer ? `${customer.first_name} ${customer.last_name}` : ""), 120),
          phone: str(input.phone || "", 30),
          line1: str(input.line1, 200),
          line2: str(input.line2, 200),
          city: str(input.city, 100),
          region: str(input.region, 100),
          country: str(input.country || "Ghana", 80) || "Ghana",
          postalCode: str(input.postalCode, 30),
        };
        phone = address.phone;
        if (!address.fullName || address.fullName.length < 2) throw new ApiError(400, "Please enter the recipient's full name.");
        if (!address.line1) throw new ApiError(400, "Please enter the delivery address.");
        if (!address.city) throw new ApiError(400, "Please enter the city or town.");
        if (!address.region) throw new ApiError(400, "Please select the region.");
      }
    }
    if (!phone || phone.replace(/\D/g, "").length < 7) throw new ApiError(400, "Please enter a valid phone number.");

    // ---- atomic stock reservation (also blocks overselling) ----
    calculateTotals(cartLines, commerce, fulfilment); // throws 409 with the offending item if unavailable
    const orderId = newId("ord");
    const seqRes = await q.query<{ n: string }>("SELECT nextval('order_number_seq')::text AS n");
    const orderNumber = `ORV-${seqRes.rows[0].n}`;
    const email = ctx.customerId ? customer.email : accountEmail;

    if (input.saveAddress !== false && address && (wantsAccount || (ctx.customerId && !input.addressId))) {
      const countRes = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM customer_addresses WHERE customer_id = $1", [customerId]);
      await q.query(
        `INSERT INTO customer_addresses (id, customer_id, label, full_name, phone, line1, line2, city, region, country, postal_code, is_default)
         VALUES ($1,$2,'Delivery',$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [newId("adr"), customerId, address.fullName, address.phone, address.line1, address.line2 || null, address.city, address.region, address.country, address.postalCode || null, Number(countRes.rows[0]?.c ?? 0) === 0],
      );
    }

    const totals = calculateTotals(cartLines, commerce, fulfilment, address?.region);
    const expiry = new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString();
    await q.query(
      `INSERT INTO orders (id, order_number, customer_id, email, phone, status, payment_status, fulfilment_type, subtotal_minor, discount_minor,
         delivery_fee_minor, tax_minor, total_minor, currency, delivery_address, customer_note, stock_state, payment_expires_at)
       VALUES ($1,$2,$3,$4,$5,'pending_payment','pending',$6,$7,0,$8,$9,$10,$11,$12::jsonb,$13,'reserved',$14)`,
      [orderId, orderNumber, customerId, email, phone, fulfilment, totals.subtotal, totals.deliveryFee, totals.tax, totals.total, commerce.currency || "GHS", address ? JSON.stringify(address) : null, note || null, expiry],
    );

    const vendorGroups = new Map<string, { earn: number; commission: number; subtotal: number }>();
    for (const line of cartLines) {
      const unit = line.variant_price_minor !== null && line.variant_price_minor !== undefined ? Number(line.variant_price_minor) : Number(line.price_minor);
      const compare = line.compare_at_price_minor === null ? null : Number(line.compare_at_price_minor);
      const lineTotal = unit * Number(line.quantity);
      const rate = line.vendor_id ? effectiveCommissionRate(commerce, line.vendor_commission_rate) : 0;
      const commission = line.vendor_id ? Math.round((lineTotal * rate) / 100) : 0;
      const vendorEarn = line.vendor_id ? lineTotal - commission : 0;
      const orvaEarn = line.vendor_id ? commission : lineTotal;
      const label = [line.option1_name ? `${line.option1_name}: ${line.option1_value}` : line.option1_value, line.option2_name ? `${line.option2_name}: ${line.option2_value}` : line.option2_value]
        .filter(Boolean)
        .join(" · ") || null;
      await q.query(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, vendor_id, product_name, variant_label, sku, image_url, unit_price_minor,
           compare_at_price_minor, quantity, line_total_minor, commission_rate, commission_minor, vendor_earn_minor, orva_earn_minor)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [newId("oi"), orderId, line.product_id, line.variant_id, line.vendor_id, line.name, label, line.variant_sku || null, line.image_url, unit, compare, line.quantity, lineTotal, rate, commission, vendorEarn, orvaEarn],
      );
      if (line.vendor_id) {
        const g = vendorGroups.get(line.vendor_id) || { earn: 0, commission: 0, subtotal: 0 };
        g.earn += vendorEarn;
        g.commission += commission;
        g.subtotal += lineTotal;
        vendorGroups.set(line.vendor_id, g);
      }
    }
    for (const [vendorId, g] of vendorGroups) {
      await q.query(
        "INSERT INTO vendor_fulfillments (id, order_id, vendor_id, status, items_subtotal_minor, vendor_earn_minor, commission_minor) VALUES ($1,$2,$3,'pending',$4,$5,$6)",
        [newId("ful"), orderId, vendorId, g.subtotal, g.earn, g.commission],
      );
    }

    await reserveOrderStock(q, orderId);
    await addOrderHistory(q, orderId, "order_placed", `Order placed — awaiting payment. Stock reserved for ${HOLD_MINUTES} minutes.`, "customer", customerId);

    // Cart is consumed; a fresh active cart is created lazily on the next add-to-cart.
    await q.query("UPDATE carts SET status = 'converted', updated_at = now() WHERE id = $1", [cartRow.id]);

    return { orderId, orderNumber, totals, expiry, customerId, email, isNewCustomer: wantsAccount, phone, address, customerName: ctx.customerId ? `${customer.first_name} ${customer.last_name}`.trim() : guestName, items: cartLines };
  });

  // Post-transaction side effects (never block the order itself).
  try {
    if (prepared.isNewCustomer && prepared.customerId) {
      await startSession(db, "customer", prepared.customerId, ctx.req);
      await notify(db, {
        audience: "customer",
        recipientId: prepared.customerId,
        type: "welcome",
        title: "Welcome to ORVA",
        body: "Your account is ready. Track orders, save favourites and check out faster.",
        link: "/account",
      });
      await notifyAdmins(db, { type: "new_customer", title: "New customer registration", body: `${prepared.customerName} (${prepared.email}) created an account at checkout.`, link: "/admin/customers", roles: ["super_admin", "admin", "support"] });
    }
    await notifyAdmins(db, {
      type: "order_placed",
      title: `New order ${prepared.orderNumber} — awaiting payment`,
      body: `${prepared.customerName || prepared.email} started checkout for ${formatMoney(prepared.totals.total)}.`,
      link: `/admin/orders/${prepared.orderId}`,
      roles: ["super_admin", "admin", "support"],
    });
    await broadcast("orders", { orderId: prepared.orderId, status: "pending_payment" });
    await audit(db, { actorType: ctx.customerId || prepared.customerId ? "customer" : "system", actorId: prepared.customerId, actorEmail: prepared.email, action: "order.placed", entityType: "order", entityId: prepared.orderId, metadata: { orderNumber: prepared.orderNumber, totalMinor: prepared.totals.total } });
  } catch (err) {
    console.error("[orva:orders] post-place effects failed", err instanceof Error ? err.message : err);
  }

  return prepared;
}

function isLineAvailable(l: CartLine): string | null {
  if (l.status !== "published" || l.approval_status !== "approved" || (l.vendor_id && l.vendor_status !== "approved")) return "no longer available";
  if (l.variant_id && l.variant_active !== true) return "selected option is no longer available";
  const stock = l.variant_id ? Number(l.variant_stock ?? 0) : Number(l.product_stock);
  if (stock <= 0) return "out of stock";
  if (stock < Number(l.quantity)) return `only ${stock} left in stock`;
  return null;
}

function calculateTotals(lines: CartLine[], commerce: CommerceSettings, fulfilment: "delivery" | "pickup", region?: string | null) {
  let subtotal = 0;
  for (const l of lines) {
    const problem = isLineAvailable(l);
    if (problem) throw new ApiError(409, `"${l.name}" is ${problem}. Please update your bag and try again.`);
    const unit = l.variant_price_minor !== null && l.variant_price_minor !== undefined ? Number(l.variant_price_minor) : Number(l.price_minor);
    subtotal += unit * Number(l.quantity);
  }
  const threshold = Number(commerce.freeDeliveryThresholdMinor || 0);
  const standardFee = threshold > 0 && subtotal >= threshold ? 0 : Number(commerce.deliveryFeeMinor || 0);
  // The free-delivery threshold waives the standard fee; a regional surcharge (outside Greater Accra) still applies.
  const surcharge = fulfilment === "pickup" ? 0 : regionDeliverySurchargeMinor(region, commerce.regionDeliverySurcharges);
  const deliveryFee = fulfilment === "pickup" ? 0 : standardFee + surcharge;
  const tax = Math.round((subtotal * Number(commerce.taxRatePercent || 0)) / 100);
  return { subtotal, deliveryFee, standardFee, surcharge, tax, total: subtotal + deliveryFee + tax };
}

/* ---------------------------------------------------------- order detail --- */
export type OrderDetail = {
  id: string;
  orderNumber: string;
  customerId: string;
  email: string;
  phone: string;
  status: string;
  paymentStatus: string;
  fulfilmentType: string;
  subtotalMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  taxMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
  currency: string;
  deliveryAddress: any;
  customerNote: string | null;
  stockState: string;
  paymentExpiresAt: string | null;
  placedAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  items: any[];
  fulfilments: any[];
  history: any[];
  payments: any[];
  refunds: any[];
  delivery: {
    id: string;
    status: string;
    deliveryType: string;
    recipientName: string;
    recipientPhone: string;
    addressText: string;
    region: string;
    riderName: string;
    riderVehicle: string;
    assignedAt: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    failedAt: string | null;
    failureReason: string;
    createdAt: string;
    events: { id: string; status: string; note: string; actorType: string; createdAt: string }[];
  } | null;
  customer?: { id: string; name: string; email: string; phone: string | null; status: string };
};

export async function getOrderDetail(db: Db, orderId: string): Promise<OrderDetail | null> {
  const oRes = await db.query("SELECT * FROM orders WHERE id = $1", [orderId]);
  const o = oRes.rows[0];
  if (!o) return null;
  const [items, fulfilments, history, payments, refunds, customer, deliveries, deliveryEvents] = await Promise.all([
    db.query(
      `SELECT oi.*, v.business_name AS vendor_name, p.slug AS product_slug
       FROM order_items oi LEFT JOIN vendors v ON v.id = oi.vendor_id LEFT JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = $1 ORDER BY oi.created_at ASC`,
      [orderId],
    ),
    db.query("SELECT vf.*, v.business_name AS vendor_name, v.email AS vendor_email FROM vendor_fulfillments vf JOIN vendors v ON v.id = vf.vendor_id WHERE vf.order_id = $1 ORDER BY vf.created_at ASC", [orderId]),
    db.query("SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC", [orderId]),
    db.query("SELECT id, reference, provider, mode, status, amount_minor, currency, channel, fees_minor, gateway_response, failure_reason, paid_at, split_type, split_applied, verify_response, created_at FROM payments WHERE order_id = $1 ORDER BY created_at DESC", [orderId]),
    db.query("SELECT * FROM refunds WHERE order_id = $1 ORDER BY created_at DESC", [orderId]),
    db.query("SELECT id, first_name, last_name, email, phone, status FROM customers WHERE id = $1", [o.customer_id]),
    db.query(
      `SELECT d.*, r.name AS rider_name, r.vehicle AS rider_vehicle
       FROM deliveries d LEFT JOIN riders r ON r.id = d.rider_id WHERE d.order_id = $1 LIMIT 1`,
      [orderId],
    ),
    db.query(
      `SELECT e.id, e.status, e.note, e.actor_type, e.created_at
       FROM delivery_events e WHERE e.delivery_id IN (SELECT id FROM deliveries WHERE order_id = $1)
       ORDER BY e.created_at ASC`,
      [orderId],
    ),
  ]);
  const c = customer.rows[0];
  const dv = deliveries.rows[0];
  const delivery = dv
    ? {
        id: dv.id as string,
        status: dv.status as string,
        deliveryType: dv.delivery_type as string,
        recipientName: (dv.recipient_name || "") as string,
        recipientPhone: (dv.recipient_phone || "") as string,
        addressText: (dv.address_text || "") as string,
        region: (dv.region || "") as string,
        riderName: (dv.rider_name || "") as string,
        riderVehicle: (dv.rider_vehicle || "") as string,
        assignedAt: dv.assigned_at ? new Date(dv.assigned_at).toISOString() : null,
        pickedUpAt: dv.picked_up_at ? new Date(dv.picked_up_at).toISOString() : null,
        deliveredAt: dv.delivered_at ? new Date(dv.delivered_at).toISOString() : null,
        failedAt: dv.failed_at ? new Date(dv.failed_at).toISOString() : null,
        failureReason: (dv.failure_reason || "") as string,
        createdAt: new Date(dv.created_at).toISOString(),
        events: deliveryEvents.rows.map((e) => ({
          id: e.id as string,
          status: e.status as string,
          note: (e.note || "") as string,
          actorType: e.actor_type as string,
          createdAt: new Date(e.created_at).toISOString(),
        })),
      }
    : null;
  return {
    id: o.id,
    orderNumber: o.order_number,
    customerId: o.customer_id,
    email: o.email,
    phone: o.phone,
    status: o.status,
    paymentStatus: o.payment_status,
    fulfilmentType: o.fulfilment_type,
    subtotalMinor: Number(o.subtotal_minor),
    discountMinor: Number(o.discount_minor),
    deliveryFeeMinor: Number(o.delivery_fee_minor),
    taxMinor: Number(o.tax_minor),
    totalMinor: Number(o.total_minor),
    amountPaidMinor: Number(o.amount_paid_minor),
    amountRefundedMinor: Number(o.amount_refunded_minor),
    currency: o.currency,
    deliveryAddress: o.delivery_address,
    customerNote: o.customer_note,
    stockState: o.stock_state,
    paymentExpiresAt: o.payment_expires_at ? new Date(o.payment_expires_at).toISOString() : null,
    placedAt: new Date(o.placed_at).toISOString(),
    paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
    shippedAt: o.shipped_at ? new Date(o.shipped_at).toISOString() : null,
    deliveredAt: o.delivered_at ? new Date(o.delivered_at).toISOString() : null,
    completedAt: o.completed_at ? new Date(o.completed_at).toISOString() : null,
    cancelledAt: o.cancelled_at ? new Date(o.cancelled_at).toISOString() : null,
    items: items.rows.map((it) => ({
      id: it.id,
      productId: it.product_id,
      variantId: it.variant_id,
      vendorId: it.vendor_id,
      vendorName: it.vendor_id ? it.vendor_name || "Vendor" : "ORVA",
      isOrva: !it.vendor_id,
      productName: it.product_name,
      variantLabel: it.variant_label,
      sku: it.sku,
      imageUrl: it.image_url,
      productSlug: it.product_slug,
      unitPriceMinor: Number(it.unit_price_minor),
      compareAtPriceMinor: it.compare_at_price_minor === null ? null : Number(it.compare_at_price_minor),
      quantity: Number(it.quantity),
      lineTotalMinor: Number(it.line_total_minor),
      commissionRate: Number(it.commission_rate),
      commissionMinor: Number(it.commission_minor),
      vendorEarnMinor: Number(it.vendor_earn_minor),
      orvaEarnMinor: Number(it.orva_earn_minor),
    })),
    fulfilments: fulfilments.rows.map((f) => ({
      id: f.id,
      vendorId: f.vendor_id,
      vendorName: f.vendor_name,
      vendorEmail: f.vendor_email,
      status: f.status,
      itemsSubtotalMinor: Number(f.items_subtotal_minor),
      vendorEarnMinor: Number(f.vendor_earn_minor),
      commissionMinor: Number(f.commission_minor),
      courier: f.courier,
      trackingNumber: f.tracking_number,
      shippedAt: f.shipped_at ? new Date(f.shipped_at).toISOString() : null,
      deliveredAt: f.delivered_at ? new Date(f.delivered_at).toISOString() : null,
      updatedAt: new Date(f.updated_at).toISOString(),
    })),
    history: history.rows.map((h) => ({ id: h.id, status: h.status, note: h.note, actorType: h.actor_type, createdAt: new Date(h.created_at).toISOString() })),
    payments: payments.rows.map((p) => ({
      id: p.id,
      reference: p.reference,
      provider: p.provider,
      mode: p.mode,
      status: p.status,
      amountMinor: Number(p.amount_minor),
      currency: p.currency,
      channel: p.channel,
      feesMinor: Number(p.fees_minor),
      gatewayResponse: p.gateway_response,
      failureReason: p.failure_reason,
      paidAt: p.paid_at ? new Date(p.paid_at).toISOString() : null,
      splitType: p.split_type,
      splitApplied: Boolean(p.split_applied),
      verifyResponse: p.verify_response,
      createdAt: new Date(p.created_at).toISOString(),
    })),
    refunds: refunds.rows.map((r) => ({
      id: r.id,
      amountMinor: Number(r.amount_minor),
      reason: r.reason,
      status: r.status,
      restock: Boolean(r.restock),
      paystackRefundId: r.paystack_refund_id,
      error: r.error,
      createdAt: new Date(r.created_at).toISOString(),
      processedAt: r.processed_at ? new Date(r.processed_at).toISOString() : null,
    })),
    delivery,
    customer: c ? { id: c.id, name: `${c.first_name} ${c.last_name}`.trim(), email: c.email, phone: c.phone, status: c.status } : undefined,
  };
}

/* ---------------------------------------------------- status transitions --- */
const ADMIN_TRANSITIONS: Record<string, string[]> = {
  paid: ["processing", "shipped", "delivered", "completed"],
  processing: ["shipped", "delivered", "completed"],
  shipped: ["delivered", "completed"],
  delivered: ["completed"],
  completed: [],
  pending_payment: ["cancelled"],
  payment_failed: ["cancelled"],
  cancelled: [],
  refunded: [],
  partially_refunded: [],
};

export async function changeOrderStatus(
  db: Db,
  orderId: string,
  input: { status: string; note?: string; actorType: "admin" | "vendor"; actorId: string; actorEmail?: string; vendorId?: string },
): Promise<{ status: string; message: string }> {
  const target = String(input.status || "");
  const note = str(input.note, 400);

  if (input.actorType === "vendor") {
    return vendorUpdateFulfilment(db, orderId, input.vendorId as string, { status: target, note, actorId: input.actorId, actorEmail: input.actorEmail });
  }

  const info = await db.tx(async (q) => {
    const oRes = await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
    const o = oRes.rows[0] as OrderRow | undefined;
    if (!o) throw new ApiError(404, "Order not found.");
    if (o.status === target) throw new ApiError(409, `Order is already marked "${ORDER_STATUS_LABEL[target] || target}".`);
    if (target === "cancelled" && o.status !== "pending_payment" && o.status !== "payment_failed") {
      if (!["cancelled", "refunded", "partially_refunded"].includes(o.status)) {
        throw new ApiError(409, "This order has been paid. Process a refund in the Payments section first — the order will be marked refunded automatically, keeping funds and stock in sync.");
      }
    }
    const allowed = ADMIN_TRANSITIONS[o.status] || [];
    if (!allowed.includes(target)) {
      throw new ApiError(409, `Cannot change an order from "${ORDER_STATUS_LABEL[o.status] || o.status}" to "${ORDER_STATUS_LABEL[target] || target}".`);
    }
    if (target === "cancelled") {
      await q.query("UPDATE orders SET status = 'cancelled', cancelled_at = now(), payment_expires_at = NULL, updated_at = now() WHERE id = $1", [orderId]);
      const released = await releaseOrderStock(q, orderId, "release");
      await q.query("UPDATE vendor_fulfillments SET status = 'cancelled', updated_at = now() WHERE order_id = $1 AND status <> 'cancelled'", [orderId]);
      await addOrderHistory(q, orderId, "cancelled", `${note || "Order cancelled by ORVA."}${released ? " Reserved stock released." : ""}`, "admin", input.actorId);
    } else {
      const sets = ["status = $2", "updated_at = now()"];
      const params: any[] = [orderId, target];
      if (target === "shipped") sets.push("shipped_at = COALESCE(shipped_at, now())");
      if (target === "delivered") sets.push("delivered_at = COALESCE(delivered_at, now())");
      if (target === "completed") sets.push("completed_at = COALESCE(completed_at, now())");
      await q.query(`UPDATE orders SET ${sets.join(", ")} WHERE id = $1`, params);
      if (target === "shipped" || target === "delivered") {
        await q.query("UPDATE vendor_fulfillments SET status = $2, updated_at = now() WHERE order_id = $1 AND status NOT IN ('cancelled')", [orderId, target]);
        if (target === "shipped") await q.query("UPDATE vendor_fulfillments SET shipped_at = COALESCE(shipped_at, now()) WHERE order_id = $1 AND status = 'shipped'", [orderId]);
        if (target === "delivered") await q.query("UPDATE vendor_fulfillments SET delivered_at = COALESCE(delivered_at, now()) WHERE order_id = $1 AND status = 'delivered'", [orderId]);
      }
      if (target === "processing") {
        await q.query("UPDATE vendor_fulfillments SET status = 'processing', updated_at = now() WHERE order_id = $1 AND status = 'pending'", [orderId]);
      }
      await addOrderHistory(q, orderId, target, note || `Order marked ${ORDER_STATUS_LABEL[target] || target} by ORVA.`, "admin", input.actorId);
    }
    return { order: o, status: target };
  });

  await audit(db, { actorType: "admin", actorId: input.actorId, actorEmail: input.actorEmail, action: "order.status_changed", entityType: "order", entityId: orderId, metadata: { from: info.order.status, to: target, note } });
  await afterOrderStatusChange(db, orderId, target, note);
  return { status: target, message: `Order updated to "${ORDER_STATUS_LABEL[target] || target}".` };
}

export async function vendorUpdateFulfilment(
  db: Db,
  orderId: string,
  vendorId: string,
  input: { status: string; note?: string; courier?: string; trackingNumber?: string; actorId: string; actorEmail?: string },
): Promise<{ status: string; message: string }> {
  const target = String(input.status || "");
  const allowed = ["processing", "shipped", "delivered"];
  if (!allowed.includes(target)) throw new ApiError(400, "Vendors can mark their items as processing, shipped or delivered.");
  const courier = str(input.courier, 80);
  const tracking = str(input.trackingNumber, 120);
  const info = await db.tx(async (q) => {
    const fRes = await q.query("SELECT * FROM vendor_fulfillments WHERE order_id = $1 AND vendor_id = $2 FOR UPDATE", [orderId, vendorId]);
    const f = fRes.rows[0];
    if (!f) throw new ApiError(404, "No fulfilment record found for your store on this order.");
    const o = (await q.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0] as OrderRow;
    if (!o) throw new ApiError(404, "Order not found.");
    if (!["paid", "processing", "shipped"].includes(o.status)) throw new ApiError(409, "This order is not open for fulfilment right now.");
    const order = ["pending", "processing", "shipped", "delivered"];
    if (target === f.status) throw new ApiError(409, `Your fulfilment is already marked "${FULFILMENT_STATUS_LABEL[target]}".`);
    if (order.indexOf(target) < order.indexOf(f.status)) throw new ApiError(409, "Fulfilment status cannot move backwards.");
    if (target === "delivered" && f.status !== "shipped" && !["shipped", "delivered"].includes(o.status)) {
      // allow vendors to jump straight to delivered only if they record dispatch details
    }
    const sets = ["status = $3", "updated_at = now()"];
    const params: any[] = [orderId, vendorId, target];
    if (courier) { params.push(courier); sets.push(`courier = $${params.length}`); }
    if (tracking) { params.push(tracking); sets.push(`tracking_number = $${params.length}`); }
    if (target === "shipped") sets.push("shipped_at = COALESCE(shipped_at, now())");
    if (target === "delivered") sets.push("delivered_at = COALESCE(delivered_at, now())");
    await q.query(`UPDATE vendor_fulfillments SET ${sets.join(", ")} WHERE order_id = $1 AND vendor_id = $2`, params);
    await addOrderHistory(q, orderId, `fulfilment_${target}`, `Vendor fulfilment marked ${FULFILMENT_STATUS_LABEL[target]}${courier ? ` via ${courier}` : ""}${tracking ? ` (tracking ${tracking})` : ""}.${input.note ? ` ${str(input.note, 200)}` : ""}`, "vendor", vendorId);

    // Roll the overall order status forward when every vendor fulfilment has progressed.
    const all = (await q.query<{ status: string }>("SELECT status FROM vendor_fulfillments WHERE order_id = $1", [orderId])).rows.map((r) => r.status);
    const active = all.filter((s) => s !== "cancelled");
    let newOrderStatus: string | null = null;
    if (active.length > 0 && active.every((s) => s === "delivered")) newOrderStatus = "delivered";
    else if (active.length > 0 && active.every((s) => s === "delivered" || s === "shipped")) newOrderStatus = "shipped";
    else if (o.status === "paid" && active.some((s) => s === "processing" || s === "shipped" || s === "delivered")) newOrderStatus = "processing";
    if (newOrderStatus && newOrderStatus !== o.status) {
      const extra = newOrderStatus === "shipped" ? ", shipped_at = COALESCE(shipped_at, now())" : newOrderStatus === "delivered" ? ", delivered_at = COALESCE(delivered_at, now())" : "";
      await q.query(`UPDATE orders SET status = $2${extra}, updated_at = now() WHERE id = $1`, [orderId, newOrderStatus]);
      await addOrderHistory(q, orderId, newOrderStatus, `Order marked ${ORDER_STATUS_LABEL[newOrderStatus]} — all vendor fulfilments updated.`, "system");
    }
    return { prev: f.status, newOrderStatus: newOrderStatus || o.status, status: target, order: o };
  });
  await audit(db, { actorType: "vendor", actorId: input.actorId, actorEmail: input.actorEmail, action: "fulfilment.updated", entityType: "order", entityId: orderId, metadata: { vendorId, from: info.prev, to: target, courier, tracking } });
  await afterOrderStatusChange(db, orderId, info.status, "", { vendorUpdate: true });
  return { status: target, message: `Your fulfilment was marked "${FULFILMENT_STATUS_LABEL[target]}".` };
}

async function afterOrderStatusChange(db: Db, orderId: string, changed: string, note: string, opts: { vendorUpdate?: boolean } = {}): Promise<void> {
  try {
    const o = (await db.query("SELECT * FROM orders WHERE id = $1", [orderId])).rows[0] as OrderRow | undefined;
    if (!o) return;
    const settings = await getSettings(db);
    const link = orderLinkFor(o);
    const titles: Record<string, string> = {
      processing: "Your order is being prepared",
      shipped: "Your order is on its way",
      delivered: "Your order has been delivered",
      completed: "Your order is complete",
      cancelled: "Your order was cancelled",
    };
    const title = titles[changed];
    const body =
      changed === "shipped"
        ? `Order ${o.order_number} has been handed to the courier.${opts.vendorUpdate ? " One of our vendors has dispatched their items." : ""}`
        : changed === "delivered"
          ? `Order ${o.order_number} was delivered. We hope you love it.`
          : changed === "completed"
            ? `Order ${o.order_number} is complete. Thank you for shopping with ORVA.`
            : changed === "cancelled"
              ? `Order ${o.order_number} was cancelled.${o.payment_status === "pending" || o.payment_status === "failed" ? " No payment was taken." : ""} ${note || ""}`.trim()
              : `Order ${o.order_number} is now ${ORDER_STATUS_LABEL[changed] || changed}.`;
    if (title) {
      await notify(db, { audience: "customer", recipientId: o.customer_id, type: "order_status", title, body, link, data: { orderId, status: changed } });
      if (settings.notifications.customerOrderUpdates && settings.notifications.emailEnabled && o.email) {
        await deliverEmail(db, {
          to: o.email,
          subject: `${title} — ORVA order ${o.order_number}`,
          html: simpleEmailHtml(title, `<p>Hi ${esc(String(o.first_name || "there"))},</p><p>${esc(body)}</p>`, { label: "Track order", url: link }),
          text: `${title}: ${body}`,
          template: `order_${changed}`,
        });
      }
    }
    await broadcast("orders", { orderId, status: o.status, customerId: o.customer_id });
  } catch (err) {
    console.error("[orva:orders] status change notification failed", err instanceof Error ? err.message : err);
  }
}

function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/* ------------------------------------------------------ guest order access --- */
export const GUEST_ORDERS_COOKIE = "orva_guest_orders";

/** Remember a guest order id in a signed, httpOnly cookie so the buyer can return to it. */
export async function rememberGuestOrder(orderId: string): Promise<void> {
  const { cookies } = await import("next/headers");
  const { guestSecret } = await import("./runtime-config");
  const { hmacSha256Hex } = await import("./crypto");
  const jar = await cookies();
  const existing = jar.get(GUEST_ORDERS_COOKIE)?.value || "";
  let ids: string[] = [];
  const [payload, sig] = existing.split(".");
  if (payload && sig && hmacSha256Hex(guestSecret(), payload) === sig) {
    ids = payload.split(",").filter(Boolean);
  }
  if (!ids.includes(orderId)) ids.push(orderId);
  ids = ids.slice(-25);
  const newPayload = ids.join(",");
  const value = `${newPayload}.${hmacSha256Hex(guestSecret(), newPayload)}`;
  jar.set(GUEST_ORDERS_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: (process.env.APP_URL || "").startsWith("https://"),
  });
}

export async function guestCanAccessOrder(orderId: string): Promise<boolean> {
  try {
    const { cookies } = await import("next/headers");
    const { guestSecret } = await import("./runtime-config");
    const { hmacSha256Hex } = await import("./crypto");
    const jar = await cookies();
    const raw = jar.get(GUEST_ORDERS_COOKIE)?.value || "";
    const [payload, sig] = raw.split(".");
    if (!payload || !sig) return false;
    if (hmacSha256Hex(guestSecret(), payload) !== sig) return false;
    return payload.split(",").includes(orderId);
  } catch {
    return false;
  }
}

export function formatOrderStatus(status: string): string {
  return ORDER_STATUS_LABEL[status] || status;
}
