import "server-only";
import type { Queryable } from "./db";
import { ApiError } from "./http";
import { newId, randomToken, hashPassword, isGuestPasswordHash, passwordProblem } from "./crypto";
import { isEmail, str, formatMoney, formatDate, slugify, GHANA_REGIONS } from "../shared";
import { notifyAdmins, deliverEmail, simpleEmailHtml } from "./notify";

export type VendorApplyInput = {
  ownerName?: string;
  businessName?: string;
  email?: string;
  phone?: string;
  password?: string;
  description?: string;
  businessCategory?: string;
  location?: string;
  city?: string;
  region?: string;
  businessRegNo?: string;
  tin?: string;
  website?: string;
  settlementBankName?: string;
  settlementAccountNumber?: string;
  settlementAccountName?: string;
};

export const VENDOR_CATEGORIES = ["Home & Living", "Electronics", "Gifts & Stationery", "Beauty & Lifestyle", "Fashion & Accessories", "Food & Beverage", "Other"];

export async function uniqueVendorSlug(q: Queryable, businessName: string, excludeId?: string): Promise<string> {
  const root = slugify(businessName);
  for (let i = 0; i < 60; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const exists = await q.query("SELECT id FROM vendors WHERE slug = $1 AND ($2::text IS NULL OR id <> $2)", [candidate, excludeId ?? null]);
    if (!exists.rows[0]) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export function validateVendorApplication(input: VendorApplyInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!str(input.ownerName, 120)) errors.ownerName = "Owner's full name is required.";
  if (str(input.businessName, 160).length < 2) errors.businessName = "Business name is required.";
  if (!isEmail(String(input.email || ""))) errors.email = "Enter a valid business email address.";
  if (str(input.phone, 30).replace(/\D/g, "").length < 7) errors.phone = "Enter a valid phone number.";
  if (!str(input.description, 2000) || str(input.description, 2000).length < 30) errors.description = "Please describe your business in at least 30 characters.";
  if (!VENDOR_CATEGORIES.includes(str(input.businessCategory, 60))) errors.businessCategory = "Choose a business category.";
  if (!str(input.location, 160)) errors.location = "Enter your business location.";
  if (!str(input.region, 80)) errors.region = "Select your region.";
  if (!str(input.settlementBankName, 120)) errors.settlementBankName = "Settlement bank name is required.";
  if (!/^\d{8,20}$/.test(str(input.settlementAccountNumber, 30).replace(/\s/g, ""))) errors.settlementAccountNumber = "Enter a valid settlement account number (8–20 digits).";
  if (!str(input.settlementAccountName, 120)) errors.settlementAccountName = "Account name is required.";
  const pw = String(input.password || "");
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) errors.password = "Password must be at least 8 characters with a letter and a number.";
  return errors;
}

export async function applyVendor(q: Queryable, input: VendorApplyInput): Promise<{ id: string; slug: string; email: string; businessName: string; ownerName: string }> {
  const errors = validateVendorApplication(input);
  if (Object.keys(errors).length > 0) throw new ApiError(400, Object.values(errors)[0], { fields: errors });
  const email = str(input.email, 200).toLowerCase();
  const businessName = str(input.businessName, 160);
  const ownerName = str(input.ownerName, 120);
  const dupVendor = await q.query("SELECT id FROM vendors WHERE lower(email) = $1", [email]);
  if (dupVendor.rows[0]) throw new ApiError(409, "A vendor application already exists for this email. Please sign in to your vendor dashboard.");
  const dupCustomer = await q.query("SELECT id, is_guest FROM customers WHERE lower(email) = $1", [email]);
  if (dupCustomer.rows[0] && !dupCustomer.rows[0].is_guest) throw new ApiError(409, "This email is already used by an ORVA customer account. Please apply with a different business email.");

  const id = newId("ven");
  const slug = await uniqueVendorSlug(q, businessName);
  const hash = await hashPassword(String(input.password));
  await q.query(
    `INSERT INTO vendors (id, slug, owner_name, business_name, email, phone, password_hash, description, business_category, location, city, region,
       business_reg_no, tin, website, status, settlement_bank_name, settlement_account_number, settlement_account_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'pending',$16,$17,$18)`,
    [
      id, slug, ownerName, businessName, email, str(input.phone, 30), hash, str(input.description, 2000), str(input.businessCategory, 60),
      str(input.location, 160), str(input.city, 100) || null, str(input.region, 80), str(input.businessRegNo, 80) || null, str(input.tin, 40) || null,
      str(input.website, 200) || null, str(input.settlementBankName, 120), str(input.settlementAccountNumber, 30).replace(/\s/g, ""), str(input.settlementAccountName, 120),
    ],
  );
  await q.query("INSERT INTO vendor_status_history (id, vendor_id, status, note, actor_type, actor_id) VALUES ($1,$2,'pending',$3,'vendor',$2)", [
    newId("vsh"), id, "Vendor application submitted and awaiting ORVA review.",
  ]);
  await notifyAdmins(q, {
    type: "vendor_application",
    title: `New vendor application — ${businessName}`,
    body: `${ownerName} (${email}) applied to sell in ${str(input.businessCategory, 60)}. Review the application, then approve or request more information.`,
    link: "/admin/vendors",
    data: { vendorId: id },
  });
  await deliverEmail(q, {
    to: email,
    subject: "We received your ORVA vendor application",
    html: simpleEmailHtml(
      "Application received",
      `<p>Hi ${ownerName},</p><p>Thank you for applying to sell on ORVA with <strong>${businessName}</strong>. Your application is now <strong>pending review</strong> by our partnerships team.</p><p>We may contact you if we need more information. You can track your application status by signing in to your vendor dashboard.</p>`,
      { label: "Open vendor dashboard", url: "/vendor" },
    ),
    text: `Thanks for applying to sell on ORVA with ${businessName}. Your application is pending review.`,
    template: "vendor_application_received",
  });
  return { id, slug, email, businessName, ownerName };
}

export type AdminVendorInput = VendorApplyInput & {
  status?: string;
  commissionRate?: number | string | null;
  settlementBankCode?: string;
};

/** Validate a vendor account created directly by an administrator. Settlements are optional here. */
export function validateAdminVendor(input: AdminVendorInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!str(input.ownerName, 120)) errors.ownerName = "Owner's full name is required.";
  if (str(input.businessName, 160).length < 2) errors.businessName = "Business name is required.";
  if (!isEmail(String(input.email || ""))) errors.email = "Enter a valid business email address.";
  if (str(input.phone, 30).replace(/\D/g, "").length < 7) errors.phone = "Enter a valid phone number.";
  if (!VENDOR_CATEGORIES.includes(str(input.businessCategory, 60))) errors.businessCategory = "Choose a business category.";
  if (!str(input.location, 160)) errors.location = "Enter a business location.";
  if (!GHANA_REGIONS.includes(str(input.region, 80))) errors.region = "Select a region.";
  const pw = String(input.password || "");
  if (pw) {
    const problem = passwordProblem(pw);
    if (problem) errors.password = problem;
  }
  if (input.commissionRate !== null && input.commissionRate !== undefined && String(input.commissionRate).trim() !== "") {
    const rate = Number(input.commissionRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50) errors.commissionRate = "Commission must be between 0 and 50 (%).";
  }
  const bankName = str(input.settlementBankName, 120);
  const accountNumber = str(input.settlementAccountNumber, 30).replace(/\s/g, "");
  const accountName = str(input.settlementAccountName, 120);
  const bankCode = str(input.settlementBankCode, 20);
  if (bankName || accountNumber || accountName || bankCode) {
    if (!bankName) errors.settlementBankName = "Bank name is required when settlement details are provided.";
    if (!/^\d{8,20}$/.test(accountNumber)) errors.settlementAccountNumber = "Enter a valid settlement account number (8–20 digits).";
    if (!accountName) errors.settlementAccountName = "Account name is required when settlement details are provided.";
  }
  return errors;
}

/**
 * Create an approved (or pending) vendor directly from the admin portal.
 * Unlike the public application, the admin supplies the details, so no email verification round-trip is required.
 */
export async function createVendorByAdmin(
  q: Queryable,
  input: AdminVendorInput,
  actor: { id: string; email?: string },
): Promise<{ id: string; slug: string; email: string; businessName: string; ownerName: string; status: string; temporaryPassword?: string }> {
  const errors = validateAdminVendor(input);
  if (Object.keys(errors).length > 0) throw new ApiError(400, Object.values(errors)[0], { fields: errors });
  const email = str(input.email, 200).toLowerCase();
  const businessName = str(input.businessName, 160);
  const ownerName = str(input.ownerName, 120);
  const dupVendor = await q.query("SELECT id FROM vendors WHERE lower(email) = $1", [email]);
  if (dupVendor.rows[0]) throw new ApiError(409, "A vendor account already exists for this email.");
  const dupCustomer = await q.query("SELECT id, is_guest FROM customers WHERE lower(email) = $1", [email]);
  if (dupCustomer.rows[0] && !dupCustomer.rows[0].is_guest) throw new ApiError(409, "This email is already used by an ORVA customer account. Use a different business email.");
  const suppliedPassword = String(input.password || "");
  const temporaryPassword = suppliedPassword ? undefined : `Orva-${randomToken(9)}-7`;
  const password = suppliedPassword || temporaryPassword!;
  const status = input.status === "pending" ? "pending" : "approved";
  const commissionRate =
    input.commissionRate === null || input.commissionRate === undefined || String(input.commissionRate).trim() === ""
      ? null
      : Number(input.commissionRate);
  const id = newId("ven");
  const slug = await uniqueVendorSlug(q, businessName);
  const description = str(input.description, 2000) || `${businessName} is an independent vendor on ORVA.`;
  const bankName = str(input.settlementBankName, 120) || null;
  const bankCode = str(input.settlementBankCode, 20) || null;
  const accountNumber = str(input.settlementAccountNumber, 30).replace(/\s/g, "") || null;
  const accountName = str(input.settlementAccountName, 120) || null;

  await q.query(
    `INSERT INTO vendors (id, slug, owner_name, business_name, email, phone, password_hash, description, business_category, location, city, region,
       business_reg_no, tin, website, status, settlement_bank_code, settlement_bank_name, settlement_account_number, settlement_account_name,
       commission_rate, approved_at, approved_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,
       CASE WHEN $16 = 'approved' THEN now() ELSE NULL END, CASE WHEN $16 = 'approved' THEN $22 ELSE NULL END)`,
    [
      id, slug, ownerName, businessName, email, str(input.phone, 30), await hashPassword(password), description, str(input.businessCategory, 60),
      str(input.location, 160), str(input.city, 100) || null, str(input.region, 80), str(input.businessRegNo, 80) || null, str(input.tin, 40) || null,
      str(input.website, 200) || null, status, bankCode, bankName, accountNumber, accountName, commissionRate, actor.id,
    ],
  );
  await q.query("INSERT INTO vendor_status_history (id, vendor_id, status, note, actor_type, actor_id) VALUES ($1,$2,$3,$4,'admin',$5)", [
    newId("vsh"), id, status, status === "approved" ? "Vendor account created and approved by an ORVA administrator." : "Vendor account created by an ORVA administrator and awaiting review.", actor.id,
  ]);
  const approved = status === "approved";
  const title = approved ? "Your ORVA vendor account is ready" : "Your ORVA vendor account is under review";
  const body = approved
    ? "An ORVA administrator created your vendor store. You can now sign in to your vendor dashboard with the email and temporary password provided by ORVA, add products and start selling."
    : "An ORVA administrator created your vendor store. Your account is pending review; we will let you know once it is approved.";
  await q.query("INSERT INTO notifications (id, audience, recipient_id, type, title, body, link) VALUES ($1,'vendor',$2,$3,$4,$5,'/vendor')", [
    newId("ntf"), id, `vendor_${status}`, title, body,
  ]);
  await deliverEmail(q, {
    to: email,
    subject: approved ? "Your ORVA vendor store is ready" : "Your ORVA vendor account was created",
    html: simpleEmailHtml(title, `<p>Hi ${ownerName},</p><p>${body}</p>`, { label: "Open vendor dashboard", url: "/vendor" }),
    text: `${title}: ${body}`,
    template: "vendor_account_created",
  });
  return { id, slug, email, businessName, ownerName, status, temporaryPassword };
}

export async function changeVendorStatus(
  q: Queryable,
  vendorId: string,
  status: "pending" | "more_info" | "approved" | "rejected" | "suspended",
  note: string,
  actor: { id: string; email?: string },
): Promise<void> {
  const v = (await q.query("SELECT * FROM vendors WHERE id = $1", [vendorId])).rows[0];
  if (!v) throw new ApiError(404, "Vendor not found.");
  if (v.status === status) throw new ApiError(409, `This vendor is already marked "${status.replace("_", " ")}".`);
  const allowed: Record<string, string[]> = {
    pending: ["more_info", "approved", "rejected"],
    more_info: ["approved", "rejected", "suspended"],
    approved: ["suspended"],
    suspended: ["approved", "rejected"],
    rejected: ["approved", "more_info"],
  };
  if (!(allowed[v.status] || []).includes(status)) throw new ApiError(409, `A vendor cannot move from "${v.status.replace("_", " ")}" to "${status.replace("_", " ")}".`);

  await q.query(
    `UPDATE vendors SET status = $2, status_note = $3, approved_at = CASE WHEN $2 = 'approved' THEN COALESCE(approved_at, now()) ELSE approved_at END,
       approved_by = CASE WHEN $2 = 'approved' THEN $4 ELSE approved_by END,
       rejected_at = CASE WHEN $2 = 'rejected' THEN now() ELSE rejected_at END, updated_at = now() WHERE id = $1`,
    [vendorId, status, note || null, actor.id],
  );
  await q.query("INSERT INTO vendor_status_history (id, vendor_id, status, note, actor_type, actor_id) VALUES ($1,$2,$3,$4,'admin',$5)", [newId("vsh"), vendorId, status, note || null, actor.id]);

  const settingsNote = note ? ` Note from ORVA: ${note}` : "";
  const messages: Record<string, { title: string; body: string; subject: string }> = {
    approved: { title: "Your ORVA store is approved", body: "Congratulations — your vendor application has been approved. You can now add products, manage inventory and start selling on ORVA.", subject: "Your ORVA vendor store is approved" },
    rejected: { title: "Update on your ORVA vendor application", body: `Unfortunately your application was not approved at this time.${settingsNote} You may re-apply with updated information.`, subject: "Update on your ORVA vendor application" },
    more_info: { title: "ORVA needs more information", body: `We need a little more information before we can approve your store.${settingsNote}`, subject: "More information needed for your ORVA vendor application" },
    suspended: { title: "Your ORVA vendor account is suspended", body: `Your vendor account has been suspended and your listings are hidden from customers.${settingsNote}`, subject: "Your ORVA vendor account has been suspended" },
    pending: { title: "Your application is under review", body: "Your application has been moved back to review.", subject: "Your ORVA application is under review" },
  };
  const m = messages[status];
  await q.query("INSERT INTO notifications (id, audience, recipient_id, type, title, body, link) VALUES ($1,'vendor',$2,$3,$4,$5,'/vendor')", [newId("ntf"), vendorId, `vendor_${status}`, m.title, m.body]);
  await deliverEmail(q, {
    to: v.email,
    subject: m.subject,
    html: simpleEmailHtml(m.title, `<p>Hi ${v.owner_name},</p><p>${m.body.replace(/[<>&]/g, "")}</p>`, { label: "Open vendor dashboard", url: "/vendor" }),
    text: `${m.title}: ${m.body}`,
    template: `vendor_${status}`,
  });

  if (status === "approved") {
    // Bring the store live: approved vendor listings become visible immediately.
    await q.query("UPDATE vendor_subaccounts SET updated_at = now() WHERE vendor_id = $1", [vendorId]).catch(() => undefined);
  }
  if (status === "suspended" || status === "rejected") {
    // Listings are hidden automatically by the public catalog queries because vendor.status != 'approved'.
  }
}

/** Attach a pending/resolved note from the vendor in response to an info request. */
export async function vendorSupplyInfo(q: Queryable, vendorId: string, message: string): Promise<void> {
  const v = (await q.query("SELECT * FROM vendors WHERE id = $1", [vendorId])).rows[0];
  if (!v) throw new ApiError(404, "Vendor not found.");
  if (v.status !== "more_info" && v.status !== "pending") throw new ApiError(409, "Your application is not awaiting information.");
  const note = str(message, 1500);
  if (note.length < 5) throw new ApiError(400, "Please describe the information you are providing.");
  await q.query("INSERT INTO vendor_status_history (id, vendor_id, status, note, actor_type, actor_id) VALUES ($1,$2,$3,$4,'vendor',$2)", [newId("vsh"), vendorId, v.status, `Vendor response: ${note}`]);
  if (v.status === "more_info") await q.query("UPDATE vendors SET status = 'pending', status_note = NULL, updated_at = now() WHERE id = $1", [vendorId]);
  await notifyAdmins(q, {
    type: "vendor_response",
    title: `${v.business_name} provided additional information`,
    body: note.slice(0, 200),
    link: "/admin/vendors",
    data: { vendorId },
  });
}

/* -------------------------------------------------------------- vendor views --- */
export async function vendorDashboardData(q: Queryable, vendorId: string) {
  const [totals, recentOrders, products, lowStock, ratingsRes, notifRes, accountRes, payoutsRes] = await Promise.all([
    q.query(
      `SELECT
         COALESCE(SUM(oi.line_total_minor) FILTER (WHERE o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded')), 0)::int AS revenue_gross,
         COALESCE(SUM(oi.vendor_earn_minor) FILTER (WHERE o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded')), 0)::int AS earnings,
         COALESCE(SUM(oi.commission_minor) FILTER (WHERE o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded')), 0)::int AS commission,
         COUNT(DISTINCT oi.order_id) FILTER (WHERE o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded'))::int AS paid_orders,
         COUNT(DISTINCT oi.order_id) FILTER (WHERE o.created_at >= now() - interval '30 days' AND o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded'))::int AS paid_orders_30d,
         COALESCE(SUM(oi.vendor_earn_minor) FILTER (WHERE o.paid_at >= now() - interval '30 days' AND o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded')), 0)::int AS earnings_30d
       FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.vendor_id = $1`,
      [vendorId],
    ),
    q.query(
      `SELECT vf.id AS fulfilment_id, vf.status AS fulfilment_status, vf.items_subtotal_minor, vf.vendor_earn_minor, vf.courier, vf.tracking_number,
              o.id AS order_id, o.order_number, o.status AS order_status, o.payment_status, o.placed_at, o.paid_at,
              cu.first_name, cu.last_name, o.delivery_address, o.fulfilment_type, o.phone
       FROM vendor_fulfillments vf JOIN orders o ON o.id = vf.order_id JOIN customers cu ON cu.id = o.customer_id
       WHERE vf.vendor_id = $1 ORDER BY o.placed_at DESC LIMIT 8`,
      [vendorId],
    ),
    q.query(
      `SELECT p.id, p.name, p.slug, p.price_minor, p.stock_quantity, p.status, p.approval_status, p.rejection_reason, p.sold_count, p.is_featured, p.updated_at, c.name AS category_name,
              (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url
       FROM products p JOIN categories c ON c.id = p.category_id WHERE p.vendor_id = $1 ORDER BY p.updated_at DESC`,
      [vendorId],
    ),
    q.query(
      `SELECT p.id, p.name, p.stock_quantity, p.low_stock_threshold FROM products p WHERE p.vendor_id = $1 AND p.status = 'published' AND p.approval_status = 'approved' AND p.stock_quantity <= p.low_stock_threshold ORDER BY p.stock_quantity ASC`,
      [vendorId],
    ),
    q.query(
      `SELECT r.id, r.rating, r.title, r.body, r.vendor_reply, r.created_at, p.name AS product_name, p.id AS product_id, cu.first_name
       FROM reviews r JOIN products p ON p.id = r.product_id JOIN customers cu ON cu.id = r.customer_id
       WHERE p.vendor_id = $1 AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 8`,
      [vendorId],
    ),
    q.query("SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE audience = 'vendor' AND recipient_id = $1 ORDER BY created_at DESC LIMIT 8", [vendorId]),
    q.query("SELECT * FROM vendor_subaccounts WHERE vendor_id = $1", [vendorId]),
    q.query(
      `SELECT pa.id, pa.amount_minor, pa.status, pa.created_at, pa.order_id, o.order_number, p.reference, p.status AS payment_status
       FROM payment_allocations pa JOIN orders o ON o.id = pa.order_id JOIN payments p ON p.id = pa.payment_id
       WHERE pa.vendor_id = $1 ORDER BY pa.created_at DESC LIMIT 8`,
      [vendorId],
    ),
  ]);
  const t = totals.rows[0] || {};
  const paidOrderIds = (await q.query<{ c: number }>(
    `SELECT count(DISTINCT vf.order_id)::int AS c FROM vendor_fulfillments vf JOIN orders o ON o.id = vf.order_id
     WHERE vf.vendor_id = $1 AND vf.status IN ('pending','processing') AND o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded')`,
    [vendorId],
  )).rows[0];
  const completedOrders = (await q.query<{ c: number }>(
    "SELECT count(*)::int AS c FROM vendor_fulfillments vf WHERE vf.vendor_id = $1 AND vf.status = 'delivered'",
    [vendorId],
  )).rows[0];
  const pendingReview = products.rows.filter((p) => p.approval_status === "pending").length;
  return {
    stats: {
      earnings: Number(t.earnings || 0),
      revenueGross: Number(t.revenue_gross || 0),
      commission: Number(t.commission || 0),
      paidOrders: Number(t.paid_orders || 0),
      paidOrders30d: Number(t.paid_orders_30d || 0),
      earnings30d: Number(t.earnings_30d || 0),
      pendingOrders: Number(paidOrderIds?.c ?? 0),
      completedOrders: Number(completedOrders?.c ?? 0),
      totalProducts: products.rows.length,
      pendingReview,
    },
    orders: recentOrders.rows.map((o) => ({
      fulfilmentId: o.fulfilment_id,
      fulfilmentStatus: o.fulfilment_status,
      itemsSubtotalMinor: Number(o.items_subtotal_minor),
      vendorEarnMinor: Number(o.vendor_earn_minor),
      courier: o.courier,
      trackingNumber: o.tracking_number,
      orderId: o.order_id,
      orderNumber: o.order_number,
      orderStatus: o.order_status,
      paymentStatus: o.payment_status,
      placedAt: new Date(o.placed_at).toISOString(),
      paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
      customerName: `${o.first_name} ${o.last_name}`.trim(),
      address: o.delivery_address,
      fulfilmentType: o.fulfilment_type,
      phone: o.phone,
    })),
    products: products.rows.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      priceMinor: Number(p.price_minor),
      stockQuantity: Number(p.stock_quantity),
      status: p.status,
      approvalStatus: p.approval_status,
      rejectionReason: p.rejection_reason,
      soldCount: Number(p.sold_count),
      isFeatured: Boolean(p.is_featured),
      updatedAt: new Date(p.updated_at).toISOString(),
      categoryName: p.category_name,
      imageUrl: p.image_url,
    })),
    lowStock: lowStock.rows.map((p) => ({ id: p.id, name: p.name, stock: Number(p.stock_quantity), threshold: Number(p.low_stock_threshold) })),
    reviews: ratingsRes.rows.map((r) => ({ id: r.id, rating: Number(r.rating), title: r.title, body: r.body, vendorReply: r.vendor_reply, createdAt: new Date(r.created_at).toISOString(), productName: r.product_name, productId: r.product_id, customerName: r.first_name })),
    notifications: notifRes.rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, read: Boolean(n.read_at), createdAt: new Date(n.created_at).toISOString() })),
    subaccount: accountRes.rows[0]
      ? {
          code: accountRes.rows[0].paystack_subaccount_code,
          status: accountRes.rows[0].status,
          isVerified: Boolean(accountRes.rows[0].is_verified),
          isMock: Boolean(accountRes.rows[0].is_mock),
          bankName: accountRes.rows[0].bank_name,
          bankCode: accountRes.rows[0].bank_code,
          accountLast4: accountRes.rows[0].account_number_last4,
          percentage: Number(accountRes.rows[0].percentage_charge),
          lastError: accountRes.rows[0].last_error,
        }
      : null,
    payouts: payoutsRes.rows.map((p) => ({ id: p.id, amountMinor: Number(p.amount_minor), status: p.status, createdAt: new Date(p.created_at).toISOString(), orderNumber: p.order_number, reference: p.reference, paymentStatus: p.payment_status })),
  };
}

export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export { isGuestPasswordHash, formatMoney, formatDate };
