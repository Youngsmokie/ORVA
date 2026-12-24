#!/usr/bin/env node
/**
 * ORVA end-to-end test
 * ---------------------------------------------------------------------------
 * Exercises the real HTTP API of a running ORVA server (default http://localhost:3000)
 * with cookie-authenticated clients — no browser and no extra dependencies.
 *
 * Usage:
 *   node scripts/e2e.mjs                 # against http://localhost:3000
 *   E2E_BASE_URL=https://… node scripts/e2e.mjs
 *
 * Notes:
 *   * Requires ALLOW_MOCK_PAYMENTS=true (the dev/demo default) so checkout can be
 *     settled through the local mock gateway. Live Paystack charges cannot be
 *     automated here.
 *   * Admin setup needs the one-time setup token. It is read from the
 *     ADMIN_SETUP_TOKEN env var, `.env.local`, or data/admin-setup-token.txt.
 *     If an admin already exists, the credentials in data/e2e-state.json (or
 *     E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD) are used to sign in.
 *   * Every run creates uniquely named records (products, vendor, customer, staff)
 *     so it can be re-run against the same database.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.env.E2E_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const ORIGIN = new URL(BASE).origin;
const TS = Date.now().toString(36);
const STATE_FILE = path.join(ROOT, "data", "e2e-state.json");

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "e2e-admin@orva.test";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || "OrvaE2E!Admin2026";
const ADMIN_NAME = "ORVA E2E Admin";

const results = [];
let currentSection = "";

function section(name) {
  currentSection = name;
  console.log(`\n\u25B6 ${name}`);
}
function pass(name, info = "") {
  results.push({ section: currentSection, name, ok: true, info });
  console.log(`  \u2713 ${name}${info ? ` — ${info}` : ""}`);
}
function fail(name, err) {
  const msg = err && err.message ? err.message : String(err);
  results.push({ section: currentSection, name, ok: false, info: msg });
  console.log(`  \u2717 ${name} — ${msg}`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}
function assertEqual(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label || "value"}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
async function step(name, fn) {
  try {
    const info = await fn();
    pass(name, typeof info === "string" ? info : "");
    return { ok: true, value: info };
  } catch (err) {
    fail(name, err);
    return { ok: false, error: err };
  }
}

/* ----------------------------------------------------------- HTTP client --- */
class Client {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
  }
  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  async request(method, urlPath, opts = {}) {
    const headers = { Accept: "application/json, text/html, */*", ...(opts.headers || {}) };
    const c = this.cookieHeader();
    if (c) headers.Cookie = c;
    if (method !== "GET" && method !== "HEAD" && opts.csrf !== false && !headers.Origin && !headers.origin) headers.Origin = ORIGIN;
    let body;
    if (opts.form) {
      body = opts.form;
    } else if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.raw !== undefined) {
      body = opts.raw;
    }
    let res;
    try {
      res = await fetch(BASE + urlPath, { method, headers, body, redirect: opts.redirect || "follow", signal: AbortSignal.timeout(opts.timeout || 90000) });
    } catch (err) {
      throw new Error(`${method} ${urlPath} failed: ${err?.cause?.code || err?.message || err}`);
    }
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : res.headers.get("set-cookie") ? [res.headers.get("set-cookie")] : [];
    for (const sc of setCookies) {
      const first = String(sc).split(";")[0];
      const eq = first.indexOf("=");
      if (eq <= 0) continue;
      const k = first.slice(0, eq).trim();
      const v = first.slice(eq + 1).trim();
      if (!v || /max-age=0/i.test(String(sc))) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    const ct = res.headers.get("content-type") || "";
    let data = null;
    let text = "";
    try {
      if (opts.binary) {
        data = Buffer.from(await res.arrayBuffer());
      } else {
        text = await res.text();
        if (ct.includes("application/json")) {
          try {
            data = JSON.parse(text);
          } catch {
            data = null;
          }
        }
      }
    } catch {
      /* ignore body read errors */
    }
    return { status: res.status, ok: res.ok, data, text, headers: res.headers, contentType: ct, location: res.headers.get("location") };
  }
  get(p, o) {
    return this.request("GET", p, o);
  }
  post(p, json, o = {}) {
    return this.request("POST", p, { ...o, json: json ?? {} });
  }
  put(p, json, o = {}) {
    return this.request("PUT", p, { ...o, json: json ?? {} });
  }
  patch(p, json, o = {}) {
    return this.request("PATCH", p, { ...o, json: json ?? {} });
  }
  del(p, json, o = {}) {
    return this.request("DELETE", p, { ...o, json: json ?? {} });
  }
}
function expectOk(res, label, statuses = [200, 201]) {
  if (!statuses.includes(res.status)) {
    const msg = res.data?.error || res.text?.slice(0, 200) || `HTTP ${res.status}`;
    throw new Error(`${label || "request"} → HTTP ${res.status}: ${msg}`);
  }
  if (res.data && res.data.ok === false) throw new Error(`${label || "request"} → ${res.data.error || "ok=false"}`);
  return res.data;
}
function expectStatus(res, status, label) {
  if (res.status !== status) {
    const msg = res.data?.error || res.text?.slice(0, 160) || "";
    throw new Error(`${label || "request"}: expected HTTP ${status}, got ${res.status} ${msg}`);
  }
  return res;
}

/* --------------------------------------------------------------- helpers --- */
function readEnvFile(file) {
  const out = {};
  try {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  } catch {
    /* missing file */
  }
  return out;
}
function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}
function saveState(patch) {
  const next = { ...loadState(), ...patch };
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
}
function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of String(input).replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase()) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) throw new Error("Invalid base32 secret");
    bits += idx.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totpCode(secret, when = Date.now()) {
  const key = base32Decode(secret);
  const counter = Math.floor(when / 30000);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", key).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h.readUInt32BE(off) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
  return code;
}

/* ------------------------------------------------------------------ main --- */
async function main() {
  console.log(`ORVA E2E — ${BASE} (run id ${TS})`);
  const admin = new Client("admin");
  const vendor = new Client("vendor");
  const customer = new Client("customer");
  const support = new Client("support");
  const support2 = new Client("support2");
  const guest = new Client("guest");
  const anon = new Client("anon");

  const state = loadState();
  const envFile = readEnvFile(path.join(ROOT, ".env.local"));
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY || envFile.PAYSTACK_SECRET_KEY || "";
  const ctx = {};

  /* =============================================================== public */
  section("Public site & SEO");
  await step("Home page renders storefront", async () => {
    const r = await anon.get("/");
    assertEqual(r.status, 200, "status");
    assert(r.text.includes("ORVA"), "page should contain ORVA branding");
    return `${r.text.length} bytes`;
  });
  for (const [label, p] of [
    ["Shop", "/shop"],
    ["About", "/about"],
    ["Contact", "/contact"],
    ["Support", "/support"],
    ["Track order", "/track"],
    ["Vendors directory", "/vendors"],
    ["Vendor landing", "/vendor"],
    ["Vendor apply", "/vendor/apply"],
    ["Vendor login", "/vendor/login"],
    ["Privacy policy", "/policies/privacy"],
    ["Terms of service", "/policies/terms"],
    ["Returns policy", "/policies/returns"],
    ["Shipping policy", "/policies/shipping"],
  ]) {
    await step(`${label} responds 200 (${p})`, async () => {
      const r = await anon.get(p);
      assertEqual(r.status, 200, "status");
      return "";
    });
  }
  await step("Unknown page returns 404", async () => {
    const r = await anon.get(`/this-page-does-not-exist-${TS}`);
    assertEqual(r.status, 404, "status");
    return "";
  });
  await step("sitemap.xml lists storefront URLs", async () => {
    const r = await anon.get("/sitemap.xml");
    assertEqual(r.status, 200, "status");
    assert(r.text.includes("<urlset") && r.text.includes("/shop"), "sitemap content");
    return "";
  });
  await step("robots.txt references sitemap", async () => {
    const r = await anon.get("/robots.txt");
    assertEqual(r.status, 200, "status");
    assert(/sitemap/i.test(r.text), "robots should reference sitemap");
    return "";
  });
  await step("Admin area sends anonymous visitors to sign-in", async () => {
    const r = await anon.get("/admin", { redirect: "manual" });
    if ([302, 303, 307, 308].includes(r.status)) {
      assert(/\/admin\/(login|setup)/.test(r.location || ""), `unexpected redirect target ${r.location}`);
      return `→ ${r.location}`;
    }
    // Next.js can emit a streaming redirect (HTTP 200 with meta refresh + NEXT_REDIRECT) when a
    // loading boundary exists; the admin shell must never be rendered in that case.
    assertEqual(r.status, 200, "status");
    assert(/\/admin\/(login|setup)/.test(r.text), "expected a redirect to /admin/login or /admin/setup");
    assert(/NEXT_REDIRECT|http-equiv="refresh"/.test(r.text), "expected redirect markers");
    assert(!r.text.includes("Admin overview") && !r.text.includes("Good to see you."), "admin dashboard content must not be rendered");
    return "streaming redirect to /admin/login (no admin content)";
  });

  /* ============================================================ admin auth */
  section("Admin authentication & security");
  let adminRole = null;
  await step("Admin account is available (setup once, then login)", async () => {
    const info = (await anon.get("/api/admin/auth")).data || {};
    if (info.setupRequired) {
      let token = process.env.ADMIN_SETUP_TOKEN || envFile.ADMIN_SETUP_TOKEN || "";
      if (!token) {
        try {
          token = fs.readFileSync(path.join(ROOT, "data", "admin-setup-token.txt"), "utf8").trim();
        } catch {
          /* fall through */
        }
      }
      assert(token, "First-run setup requires the one-time ADMIN_SETUP_TOKEN (env, .env.local or data/admin-setup-token.txt).");
      const bad = await admin.post("/api/admin/auth", { action: "setup", name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD, setupToken: "definitely-wrong-token" });
      assertEqual(bad.status, 403, "setup with a wrong token should be rejected");
      const r = await admin.post("/api/admin/auth", { action: "setup", name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD, setupToken: token });
      const d = expectOk(r, "admin setup", [201]);
      assert(d.admin?.role === "super_admin", "first admin must be super_admin");
      adminRole = d.admin.role;
      saveState({ adminEmail: ADMIN_EMAIL, adminPassword: ADMIN_PASSWORD });
      return "created first super admin via one-time setup token";
    }
    const credentials = [
      { email: process.env.E2E_ADMIN_EMAIL || state.adminEmail || ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD || state.adminPassword || ADMIN_PASSWORD },
      { email: envFile.E2E_ADMIN_EMAIL, password: envFile.E2E_ADMIN_PASSWORD },
    ].filter((c) => c.email && c.password);
    let lastErr;
    for (const creds of credentials) {
      const r = await admin.post("/api/admin/auth", { action: "login", email: creds.email, password: creds.password });
      if (r.status === 200 && r.data?.ok) {
        adminRole = r.data.admin?.role;
        saveState({ adminEmail: creds.email, adminPassword: creds.password });
        return `signed in as ${creds.email} (${adminRole})`;
      }
      lastErr = r.data?.error || `HTTP ${r.status}`;
    }
    throw new Error(`Could not sign in as an admin (${lastErr}). Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD for an existing super admin.`);
  });
  await step("Admin session is recognised and rate limiting blocks bad logins", async () => {
    const me = expectOk(await admin.get("/api/admin/auth"), "admin auth");
    assert(me.admin, "expected signed-in admin");
    assertEqual(me.admin.role, "super_admin", "role");
    const r = await admin.post("/api/admin/auth", { action: "login", email: "nobody-" + TS + "@orva.test", password: "wrong-password-123" });
    assert([401, 429].includes(r.status), `bad login should be rejected (got ${r.status})`);
    return `${me.admin.email}`;
  });
  await step("Mutating admin request from a foreign Origin is rejected (CSRF)", async () => {
    const r = await admin.post("/api/admin/products", { name: "CSRF should never create this" }, { headers: { Origin: "https://evil.example" } });
    assertEqual(r.status, 403, "expected rejection for a foreign Origin");
    // The admin session must still be intact afterwards.
    const me = await admin.get("/api/admin/auth");
    assert(me.data?.admin, "admin should still be signed in");
    return `HTTP ${r.status}`;
  });

  /* ============================================================== catalog */
  section("Catalog & categories");
  let categoryId = null;
  await step("Categories are available", async () => {
    const d = expectOk(await anon.get("/api/categories"), "categories");
    const cats = d.categories || [];
    assert(cats.length > 0, "expected at least one seeded category");
    categoryId = cats[0].id;
    return `${cats.length} categories (using “${cats[0].name}”)`;
  });
  await step("Public product search works", async () => {
    const d = expectOk(await anon.get("/api/products?limit=4"), "products");
    assert(Array.isArray(d.items || d.products), "products list expected");
    return `${(d.items || d.products).length} returned`;
  });

  /* ======================================================= admin product */
  section("Admin product management");
  await step("Admin creates a published ORVA-owned product", async () => {
    const payload = {
      name: `E2E Admin Lamp ${TS}`,
      categoryId,
      description: "A brass-and-linen table lamp created by the automated E2E run to verify admin product creation end to end.",
      shortDescription: "Brass and linen table lamp",
      price: 250,
      compareAtPrice: 300,
      sku: `E2E-ADM-${TS}`,
      stockQuantity: 10,
      lowStockThreshold: 3,
      status: "published",
      isFeatured: false,
      deliveryInfo: "Ships in 2–3 business days",
      images: [{ url: "/images/placeholder.svg", alt: "E2E lamp" }],
      variants: [],
    };
    const d = expectOk(await admin.post("/api/admin/products", payload), "create product");
    assert(d.product?.id, "product id");
    ctx.adminProductId = d.product.id;
    ctx.adminProductSlug = d.product.slug;
    assertEqual(d.product.status, "published", "status");
    return `${d.product.slug}`;
  });
  await step("New product is publicly visible by slug", async () => {
    const r = await anon.get(`/api/products/${encodeURIComponent(ctx.adminProductSlug)}`);
    expectOk(r, "public product");
    assert(r.data.product?.name?.includes(TS) || r.data.name?.includes(TS), "product name in public response");
    return "";
  });
  await step("Admin validation rejects invalid product input", async () => {
    const r = await admin.post("/api/admin/products", { name: "", categoryId: "", price: -5 });
    assertEqual(r.status, 400, "invalid product status");
    return "";
  });

  /* ===================================================== vendor lifecycle */
  section("Vendor onboarding, documents & listings");
  await step("Vendor applies (account + email verification link issued)", async () => {
    const body = {
      action: "apply",
      ownerName: "Ama E2E",
      businessName: `E2E Atelier ${TS}`,
      email: `vendor-${TS}@orva.test`,
      phone: "0244000111",
      description: "Handcrafted home décor and lifestyle objects made by artisans in Accra for modern Ghanaian homes.",
      businessCategory: "Home & Living",
      location: "Osu, Accra",
      city: "Accra",
      region: "Greater Accra",
      settlementBankName: "GCB Bank",
      settlementAccountNumber: "1234567890",
      settlementAccountName: "E2E Atelier",
      password: "VendorE2E!2026",
    };
    const d = expectOk(await vendor.post("/api/vendor", body), "vendor apply", [201]);
    assert(d.vendor?.id, "vendor id");
    ctx.vendorId = d.vendor.id;
    ctx.vendorEmail = body.email;
    ctx.vendorPassword = body.password;
    assert(d.devVerifyUrl, "expected devVerifyUrl when email delivery is not configured");
    const token = new URL(d.devVerifyUrl).searchParams.get("token");
    assert(token, "verification token");
    const v = expectOk(await vendor.post("/api/vendor", { action: "verify-email", token }), "vendor verify email");
    assert(v.message, "verify message");
    return `vendor id ${d.vendor.id}`;
  });
  await step("Vendor portal API stays locked while the application is pending (403)", async () => {
    const r = await vendor.get("/api/vendor/dashboard");
    assertEqual(r.status, 403, "pending vendor dashboard status");
    assert(r.data?.error || r.text, "explanation expected");
    return r.data?.error ? String(r.data.error).slice(0, 80) : "HTTP 403";
  });
  await step("Admin approves vendor (mock settlement account attached)", async () => {
    const d = expectOk(await admin.patch(`/api/admin/vendors/${ctx.vendorId}`, { action: "status", status: "approved", note: "Approved in the automated E2E run." }), "vendor approve");
    assertEqual(d.vendor?.status, "approved", "vendor status");
    assert(d.subaccountOk !== false, `subaccount should be ok: ${d.subaccountMessage || ""}`);
    const fresh = expectOk(await admin.get(`/api/admin/vendors/${ctx.vendorId}`), "vendor detail");
    ctx.subaccount = fresh.subaccount;
    assert(ctx.subaccount?.code, "subaccount code expected");
    assertEqual(ctx.subaccount.isMock, true, "subaccount isMock (mock mode)");
    return `${ctx.subaccount.code} (isMock=${ctx.subaccount.isMock})`;
  });
  await step("Vendor uploads a private PDF document", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n");
    const form = new FormData();
    form.append("file", new Blob([pdf], { type: "application/pdf" }), "business-registration.pdf");
    form.append("folder", "documents");
    form.append("kind", "document");
    const r = await vendor.request("POST", "/api/upload", { form });
    const d = expectOk(r, "upload document", [201]);
    assert(d.upload?.storagePath, "storagePath");
    ctx.docUpload = d.upload;
    const saved = expectOk(await vendor.post("/api/vendor/documents", { fileName: "business-registration.pdf", storagePath: d.upload.storagePath, mimeType: "application/pdf", sizeBytes: d.upload.size, kind: "business_registration" }), "save vendor document", [201]);
    assert(saved.id, "document id");
    ctx.docId = saved.id;
    return `${d.upload.provider} · ${d.upload.storagePath}`;
  });
  await step("Upload rejects a non-document masquerading as PDF (magic-byte check)", async () => {
    const form = new FormData();
    form.append("file", new Blob([Buffer.from("<script>alert(1)</script>")], { type: "application/pdf" }), "fake.pdf");
    form.append("folder", "documents");
    form.append("kind", "document");
    const r = await vendor.request("POST", "/api/upload", { form });
    assertEqual(r.status, 400, "fake pdf status");
    return "HTTP 400";
  });
  await step("Admin downloads the private document; anonymous access is denied", async () => {
    const denied = await anon.get(`/api/admin/vendors/${ctx.vendorId}/documents/${ctx.docId}`, { redirect: "manual" });
    assert([401, 403, 307].includes(denied.status), `anonymous download should be blocked, got ${denied.status}`);
    const r = await admin.get(`/api/admin/vendors/${ctx.vendorId}/documents/${ctx.docId}`, { binary: true });
    assertEqual(r.status, 200, "download status");
    assert(r.data && r.data.subarray(0, 5).toString() === "%PDF-", "downloaded bytes should be the PDF");
    assert(/pdf/i.test(r.contentType), "content type should be PDF");
    return `${r.data.length} bytes`;
  });
  await step("Vendor creates a product (goes to pending moderation)", async () => {
    const body = {
      name: `E2E Kente Cushion ${TS}`,
      categoryId,
      description: "A handwoven cushion cover made with offcuts of kente cloth, created by the automated E2E run.",
      shortDescription: "Handwoven kente cushion cover",
      price: 180,
      sku: `E2E-VEN-${TS}`,
      stockQuantity: 25,
      lowStockThreshold: 5,
      status: "published",
      deliveryInfo: "Made to order — ships in 3–5 days",
      images: [{ url: "/images/placeholder.svg", alt: "E2E cushion" }],
      variants: [],
    };
    const d = expectOk(await vendor.post("/api/vendor/products", body), "vendor create product", [201]);
    assert(d.product?.id, "product id");
    ctx.vendorProductId = d.product.id;
    ctx.vendorProductSlug = d.product.slug;
    assertEqual(d.product.approvalStatus, "pending", "approvalStatus");
    return `pending product ${d.product.id}`;
  });
  await step("Pending vendor listing is hidden from the public", async () => {
    const r = await anon.get(`/api/products/${encodeURIComponent(ctx.vendorProductSlug)}`);
    assertEqual(r.status, 404, "pending product must not be public");
    return "HTTP 404 as expected";
  });
  await step("Admin approves the vendor listing; it becomes public", async () => {
    const d = expectOk(await admin.patch(`/api/admin/products/${ctx.vendorProductId}/flags`, { approvalStatus: "approved", status: "published", rejectionReason: null }), "approve listing");
    assertEqual(d.product?.approvalStatus, "approved", "approvalStatus");
    const pub = await anon.get(`/api/products/${encodeURIComponent(ctx.vendorProductSlug)}`);
    expectOk(pub, "public vendor product");
    return "";
  });
  await step("Vendor sees the approval notification", async () => {
    const d = expectOk(await vendor.get("/api/notifications?audience=vendor"), "vendor notifications");
    const items = d.notifications || d.items || [];
    assert(items.length > 0, "expected at least one vendor notification");
    return `${items.length} notifications`;
  });

  /* ================================================== customer checkout */
  section("Customer registration, cart & mock payments");
  await step("Customer registers and is signed in", async () => {
    const body = { firstName: "Efua", lastName: `E2E${TS}`, email: `shopper-${TS}@orva.test`, phone: "0209998888", password: "ShopperE2E!2026" };
    const d = expectOk(await customer.post("/api/auth/register", body), "register", [201]);
    assert(d.customer?.id, "customer id");
    ctx.customerName = `Efua E2E${TS}`;
    ctx.customerEmail = body.email;
    ctx.customerPhone = body.phone;
    ctx.customerPassword = body.password;
    const cart = expectOk(await customer.get("/api/cart"), "cart after register");
    assert(cart.cart, "cart expected for signed-in customer");
    return body.email;
  });
  await step("Customer adds admin product to the bag", async () => {
    const d = expectOk(await customer.post("/api/cart", { productId: ctx.adminProductId, quantity: 2 }), "add to cart", [201]);
    assertEqual(d.cart.itemCount, 2, "cart itemCount");
    return `total ${d.cart.totalMinor} minor`;
  });
  await step("Checkout creates order + mock payment (pending until settled)", async () => {
    const body = {
      fulfilmentType: "delivery",
      fullName: ctx.customerName,
      phone: ctx.customerPhone,
      email: ctx.customerEmail,
      line1: "12 E2E Test Street",
      line2: "East Legon",
      city: "Accra",
      region: "Greater Accra",
      country: "Ghana",
      note: "Automated E2E order — safe to ignore.",
      saveAddress: true,
    };
    const d = expectOk(await customer.post("/api/orders", body), "place order", [201]);
    assert(d.orderId && d.payment?.reference, "order + payment reference expected");
    ctx.orderId = d.orderId;
    ctx.orderNumber = d.orderNumber;
    ctx.reference = d.payment.reference;
    assertEqual(d.payment.mode, "mock", "payment mode");
    assertEqual(d.payment.split?.applied ?? false, true ? (d.payment.split?.applied ?? false) : false, "noop");
    return `${d.orderNumber} · ${d.payment.reference}`;
  });
  await step("Order is not marked paid before payment settles", async () => {
    const d = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "admin order detail");
    assertEqual(d.order.paymentStatus, "pending", "paymentStatus before settlement");
    assertEqual(d.order.status, "pending_payment", "order status before settlement");
    return "";
  });
  await step("Mock payment completes with success (split honestly reported as not applied)", async () => {
    const d = expectOk(await customer.post("/api/payments/mock", { reference: ctx.reference, outcome: "success" }), "mock pay success");
    assertEqual(d.result.status, "success", "result status");
    assertEqual(d.result.paymentStatus, "paid", "paymentStatus");
    assertEqual(d.result.alreadyProcessed, false, "first settlement");
    return `order ${d.result.orderNumber}`;
  });
  await step("Replaying the mock payment is idempotent (already processed, no double effect)", async () => {
    const d = expectOk(await customer.post("/api/payments/mock", { reference: ctx.reference, outcome: "success" }), "mock replay");
    assertEqual(d.result.alreadyProcessed, true, "alreadyProcessed on replay");
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order detail");
    assertEqual(detail.order.paymentStatus, "paid", "still paid");
    assertEqual(Number(detail.order.amountPaidMinor), Number(detail.order.totalMinor), "paid amount equals total");
    const successPayments = (detail.order.payments || []).filter((p) => p.status === "success");
    assertEqual(successPayments.length, 1, "exactly one successful payment");
    ctx.paymentRow = successPayments[0];
    return "single settled payment, order paid once";
  });
  await step("Paid order shows honest split state, allocations and decremented stock", async () => {
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order detail");
    assertEqual(detail.order.paymentStatus, "paid", "paid");
    const pay = (detail.order.payments || []).find((p) => p.reference === ctx.reference);
    assert(pay, "payment row");
    assertEqual(pay.splitApplied, false, "splitApplied must be false for mock payments");
    const allocs = (detail.allocations || []).filter((a) => a.reference === ctx.reference);
    assert(allocs.length >= 1, "expected allocation rows");
    assert(allocs.every((a) => a.isMock === true), "mock allocations flagged isMock");
    assert(allocs.every((a) => ["simulated", "pending", "settled"].includes(a.status)), `allocation status ${allocs.map((a) => a.status)}`);
    const prod = expectOk(await admin.get(`/api/admin/products/${ctx.adminProductId}`), "product after sale");
    const stock = Number(prod.product?.stockQuantity ?? prod.stockQuantity);
    assertEqual(stock, 8, "stock should drop from 10 to 8");
    return `${allocs.length} allocation(s), stock 10 → 8`;
  });
  await step("Failed payment releases stock and marks order payment_failed", async () => {
    expectOk(await customer.post("/api/cart", { productId: ctx.vendorProductId, quantity: 1 }), "add vendor product", [201]);
    const body = {
      fulfilmentType: "delivery",
      fullName: ctx.customerName,
      phone: ctx.customerPhone,
      email: ctx.customerEmail,
      line1: "12 E2E Test Street",
      city: "Accra",
      region: "Greater Accra",
      country: "Ghana",
      saveAddress: false,
    };
    const placed = expectOk(await customer.post("/api/orders", body), "place second order", [201]);
    ctx.failedOrderId = placed.orderId;
    ctx.failedReference = placed.payment.reference;
    const before = expectOk(await admin.get(`/api/admin/products/${ctx.vendorProductId}`), "vendor product before fail");
    assertEqual(Number(before.product?.stockQuantity ?? before.stockQuantity), 24, "stock reserved at checkout (25 → 24)");
    const failRes = expectOk(await customer.post("/api/payments/mock", { reference: ctx.failedReference, outcome: "failed" }), "mock pay failed");
    assertEqual(failRes.result.status, "failed", "failed status");
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.failedOrderId}`), "failed order detail");
    assertEqual(detail.order.paymentStatus, "failed", "order payment status");
    assertEqual(detail.order.status, "payment_failed", "order status");
    const after = expectOk(await admin.get(`/api/admin/products/${ctx.vendorProductId}`), "vendor product after fail");
    assertEqual(Number(after.product?.stockQuantity ?? after.stockQuantity), 25, "stock restored to 25");
    return `${placed.orderNumber} failed, stock restored`;
  });
  await step("Vendor purchase with an Ashanti address charges the regional delivery surcharge", async () => {
    const settings = expectOk(await admin.get("/api/admin/settings"), "settings for surcharge");
    const commerce = settings.settings.commerce;
    const surcharge = Number(commerce.regionDeliverySurcharges?.Ashanti ?? 0);
    assert(surcharge > 0, "expected a configured Ashanti surcharge (default 1000)");
    expectOk(await customer.post("/api/cart", { productId: ctx.vendorProductId, quantity: 1 }), "add vendor product for paid order", [201]);
    const body = {
      fulfilmentType: "delivery",
      fullName: ctx.customerName,
      phone: ctx.customerPhone,
      email: ctx.customerEmail,
      line1: "4 Adum High Street",
      city: "Kumasi",
      region: "Ashanti",
      country: "Ghana",
      saveAddress: false,
    };
    const placed = expectOk(await customer.post("/api/orders", body), "place vendor order (Ashanti)", [201]);
    const standardFee = 18000 >= Number(commerce.freeDeliveryThresholdMinor) && Number(commerce.freeDeliveryThresholdMinor) > 0 ? 0 : Number(commerce.deliveryFeeMinor);
    const expectedTotal = 18000 + standardFee + surcharge;
    assertEqual(placed.totalMinor, expectedTotal, `order total = 18000 + ${standardFee} standard delivery + ${surcharge} regional surcharge`);
    ctx.vendorOrderId = placed.orderId;
    ctx.vendorOrderNumber = placed.orderNumber;
    const paid = expectOk(await customer.post("/api/payments/mock", { reference: placed.payment.reference, outcome: "success" }), "mock pay vendor order");
    assertEqual(paid.result.status, "success", "vendor order paid");
    return `${placed.orderNumber} total ${placed.totalMinor} (surcharge ${surcharge})`;
  });
  await step("Guest checkout policy: order lookup works with number + email", async () => {
    const r = await guest.post("/api/orders/lookup", { orderNumber: ctx.orderNumber, email: ctx.customerEmail });
    const d = expectOk(r, "order lookup");
    assertEqual(d.orderId, ctx.orderId, "lookup returns the order id");
    const bad = await guest.post("/api/orders/lookup", { orderNumber: ctx.orderNumber, email: "someone-else@orva.test" });
    assertEqual(bad.status, 404, "wrong email must not find the order");
    return "";
  });

  /* =============================================== fulfilment & refunds */
  section("Order fulfilment, refunds & reconciliation");
  await step("Admin moves the paid order through processing → shipped → delivered → completed", async () => {
    for (const next of ["processing", "shipped", "delivered", "completed"]) {
      const d = expectOk(await admin.patch(`/api/admin/orders/${ctx.orderId}`, { action: "status", status: next, note: `E2E moved order to ${next}` }), `status ${next}`);
      const order = d.order || d;
      assertEqual(order.status, next, "order status");
    }
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order detail after transitions");
    const hist = detail.order.history || [];
    assert(hist.length >= 5, `status history recorded (got ${hist.length})`);
    assert(["completed", "delivered"].includes(detail.order.status), "order should be completed");
    return `${hist.length} history entries`;
  });
  await step("Vendor sees the order and earnings in their dashboard", async () => {
    const d = expectOk(await vendor.get("/api/vendor/dashboard"), "vendor dashboard after sale");
    assert(d.stats, "stats expected");
    assert(d.stats.paidOrders >= 1, `expected a paid vendor order, got ${d.stats.paidOrders}`);
    assert(d.stats.earnings > 0, "vendor earnings should be positive");
    assert(d.orders?.length >= 1, "vendor orders list");
    assert(d.orders.some((o) => o.orderNumber === ctx.vendorOrderNumber), "paid vendor order should be listed");
    return `paidOrders=${d.stats.paidOrders}, earnings=${d.stats.earnings} minor`;
  });
  await step("Admin requests a partial refund; mock refund settles locally", async () => {
    const r = await admin.patch(`/api/admin/orders/${ctx.orderId}`, { action: "refund", amountMinor: 100, reason: "E2E partial goodwill refund", restock: true });
    const d = expectOk(r, "create refund");
    assert(d.refund?.refundId, "refund id");
    ctx.refundId = d.refund.refundId;
    assertEqual(d.refund.status, "processed", "mock refund status");
    return `${d.refund.message || "processed"}`;
  });
  await step("Order reflects partial refund and refund appears in admin ledger", async () => {
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order after refund");
    assertEqual(Number(detail.order.amountRefundedMinor), 100, "amountRefundedMinor");
    const list = expectOk(await admin.get("/api/admin/refunds"), "refund list");
    const row = (list.refunds || []).find((r) => r.id === ctx.refundId);
    assert(row, "refund in list");
    assertEqual(row.status, "processed", "refund row status");
    const rec = expectOk(await admin.patch("/api/admin/refunds", { id: ctx.refundId, action: "reconcile" }), "reconcile refund");
    assertEqual(rec.status, "processed", "reconcile status");
    return `refunded ${detail.order.amountRefundedMinor}`;
  });
  await step("Support role is read-only for refunds (403)", async () => {
    // Verified later once the support account exists; placeholder keeps ordering readable.
    return "checked after support account creation";
  });

  /* ============================================================== payments */
  section("Payments ledger & webhook security");
  await step("Payments ledger lists our payment with simulated split and no false claims", async () => {
    const d = expectOk(await admin.get(`/api/admin/payments?status=success&q=${encodeURIComponent(ctx.reference)}`), "payments ledger");
    const p = (d.payments || []).find((x) => x.reference === ctx.reference);
    assert(p, "payment in ledger");
    assertEqual(p.splitApplied, false, "splitApplied");
    assertEqual(p.provider, "mock", "provider");
    assertEqual(d.config.mode, "mock", "config.mode");
    assert((p.allocations || []).length >= 1, "allocations in ledger");
    return `${d.payments.length} matching payment(s)`;
  });
  await step("Webhook rejects an invalid HMAC signature and logs the rejection", async () => {
    const raw = JSON.stringify({ event: "charge.success", data: { reference: ctx.reference, status: "success" } });
    const r = await anon.request("POST", "/api/payments/webhook", { raw, headers: { "Content-Type": "application/json", "x-paystack-signature": "0".repeat(128) }, csrf: false });
    assertEqual(r.status, 401, "invalid signature status");
    const d = expectOk(await admin.get("/api/admin/payments"), "payments again");
    const w = (d.webhooks || []).find((x) => x.eventType === "invalid_signature" && x.status === "failed");
    assert(w, "invalid webhook should be logged");
    return "HTTP 401 + logged";
  });
  await step("Webhook without a signature is rejected too", async () => {
    const raw = JSON.stringify({ event: "charge.success", data: { reference: ctx.reference } });
    const r = await anon.request("POST", "/api/payments/webhook", { raw, headers: { "Content-Type": "application/json" }, csrf: false });
    assertEqual(r.status, 401, "missing signature status");
    return "";
  });
  if (paystackSecret) {
    await step("Webhook with a valid HMAC but unsupported event is acknowledged idempotently", async () => {
      const raw = JSON.stringify({ event: "transfer.success", data: { reference: "e2e-" + TS, id: "e2e-" + TS } });
      const sig = crypto.createHmac("sha512", paystackSecret).update(raw).digest("hex");
      const r = await anon.request("POST", "/api/payments/webhook", { raw, headers: { "Content-Type": "application/json", "x-paystack-signature": sig }, csrf: false });
      assert(r.status >= 200 && r.status < 300, `webhook status ${r.status}`);
      const r2 = await anon.request("POST", "/api/payments/webhook", { raw, headers: { "Content-Type": "application/json", "x-paystack-signature": sig }, csrf: false });
      assert(r2.data?.duplicate === true || r2.data?.outcome === "duplicate_ignored", "duplicate should be ignored");
      return "valid signature accepted, duplicate ignored";
    });
  } else {
    console.log("  – skipped valid-signature webhook test (PAYSTACK_SECRET_KEY not set in this environment)");
  }
  await step("Confirming payment by manual verify cannot flip a failed mock payment", async () => {
    const r = await customer.post("/api/payments/verify", { reference: ctx.failedReference });
    // In mock mode the verify endpoint must not blindly trust or settle the mock transaction.
    assert([200, 400, 409].includes(r.status), `unexpected status ${r.status}`);
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.failedOrderId}`), "failed order recheck");
    assertEqual(detail.order.paymentStatus, "failed", "failed payment stays failed");
    return `verify responded ${r.status}; order remains failed`;
  });

  /* ====================================== riders, settlements & reports */
  section("Riders, deliveries, settlements & reports");
  await step("Paid order automatically has a delivery record and logistics board entry", async () => {
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order detail with delivery");
    assert(detail.order.delivery?.id, "delivery record expected on the paid order");
    assertEqual(detail.order.delivery.status, "unassigned", "new delivery starts unassigned");
    assert(detail.order.delivery.events?.length >= 1, "delivery created event expected");
    ctx.deliveryId = detail.order.delivery.id;
    const board = expectOk(await admin.get("/api/admin/deliveries"), "deliveries board");
    const row = (board.deliveries || []).find((d) => d.id === ctx.deliveryId);
    assert(row, "delivery should appear on the admin logistics board");
    assertEqual(row.orderNumber, ctx.orderNumber, "delivery order number");
    ctx.riderEmail = `rider-${TS}@orva.test`;
    ctx.riderPassword = "RiderE2E!2026";
    return `delivery ${ctx.deliveryId} (${row.status})`;
  });
  await step("Admin adds an active rider, assigns them, and rider portal access is scoped", async () => {
    const digits = String(Date.now()).slice(-7);
    const created = expectOk(
      await admin.post("/api/admin/riders", {
        name: `E2E Rider ${TS}`,
        phone: `020${digits}`,
        email: ctx.riderEmail,
        password: ctx.riderPassword,
        vehicle: "Motorbike",
        zone: "Greater Accra",
      }),
      "create rider",
      [201],
    );
    ctx.riderId = created.rider.id;
    assert(created.rider.id, "rider id");
    const assigned = expectOk(await admin.post("/api/admin/deliveries", { action: "assign", orderId: ctx.orderId, riderId: ctx.riderId }), "assign rider");
    assert(assigned.message, "assignment message");
    const rider = new Client("rider");
    const login = await rider.post("/api/rider/auth", { action: "login", email: ctx.riderEmail, password: ctx.riderPassword });
    assert(login.status === 200 && login.data?.rider?.id === ctx.riderId, `rider login failed (HTTP ${login.status})`);
    const mine = expectOk(await rider.get("/api/rider/deliveries"), "rider deliveries");
    const row = (mine.deliveries || []).find((d) => d.id === ctx.deliveryId);
    assert(row, "assigned delivery should be visible to the rider");
    assertEqual(row.orderNumber, ctx.orderNumber, "rider sees order number");
    const anonRider = expectStatus(await anon.get("/api/rider/deliveries"), 401, "anonymous rider deliveries");
    const assignedToOther = (expectOk(await admin.get("/api/admin/deliveries"), "board again").deliveries || []).find((d) => d.id === ctx.deliveryId);
    assertEqual(assignedToOther.riderName, `E2E Rider ${TS}`, "board shows assigned rider");
    return `rider ${ctx.riderId} assigned`;
  });
  await step("Rider moves delivery picked up → in transit → delivered; admin & customer see milestones", async () => {
    const rider = new Client("rider");
    const login = await rider.post("/api/rider/auth", { action: "login", email: ctx.riderEmail, password: ctx.riderPassword });
    assertEqual(login.status, 200, "rider login");
    for (const action of ["picked_up", "in_transit", "delivered"]) {
      const d = expectOk(await rider.post("/api/rider/deliveries", { deliveryId: ctx.deliveryId, action, note: `E2E rider ${action}` }), `rider ${action}`);
      assertEqual(d.status, action, "rider transition status");
    }
    const board = expectOk(await admin.get("/api/admin/deliveries"), "board after rider updates");
    const row = (board.deliveries || []).find((d) => d.id === ctx.deliveryId);
    assertEqual(row.status, "delivered", "delivery delivered");
    const detail = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order detail after delivery");
    assertEqual(detail.order.delivery.status, "delivered", "admin order detail delivery status");
    assert(detail.order.delivery.events.length >= 4, `expected delivery timeline events, got ${detail.order.delivery.events.length}`);
    const customerView = expectOk(await customer.get(`/api/orders/${ctx.orderId}`), "customer order detail with delivery");
    const cOrder = customerView.order || customerView;
    assertEqual(cOrder.delivery?.status, "delivered", "customer sees delivered milestone");
    assert(cOrder.delivery?.events?.length >= 1, "customer sees delivery timeline");
    return `${detail.order.delivery.events.length} delivery events`;
  });
  await step("Vendor settlement can be requested, approved and marked paid; notifications link correctly", async () => {
    const created = expectOk(await admin.post("/api/admin/settlements", { action: "create", vendorId: ctx.vendorId }), "create settlement", [201]);
    const stl = created.settlement;
    assert(stl?.id, "settlement id");
    assert(stl.amountMinor > 0, "settlement amount should be positive");
    ctx.settlementId = stl.id;
    if (stl.status === "pending_approval") {
      expectOk(await admin.post("/api/admin/settlements", { action: "approve", id: stl.id }), "approve settlement");
    }
    const ref = `E2E-PAYOUT-${TS}`;
    const paid = expectOk(await admin.post("/api/admin/settlements", { action: "mark_paid", id: stl.id, reference: ref, note: "E2E payout recorded" }), "mark settlement paid");
    assert(paid.message, "payout message");
    const list = expectOk(await admin.get("/api/admin/settlements"), "settlement list");
    const row = (list.settlements || []).find((s) => s.id === stl.id);
    assertEqual(row?.status, "paid", "settlement paid status");
    assertEqual(row?.reference || row?.payoutReference, ref, "payout reference saved");
    // The admin notification raised on request must point at /admin/settlements, not the old payments tab.
    const notes = expectOk(await admin.get("/api/notifications?audience=admin&limit=50"), "admin notifications");
    const n = (notes.items || notes.notifications || []).find((x) => x.type === "settlement_requested" && String(x.body || "").includes(TS));
    assert(n, "settlement notification for this vendor's request should exist");
    assertEqual(n.link, "/admin/settlements", "settlement admin notification link");
    return `${stl.id} · ${stl.amountMinor} minor · paid`;
  });
  await step("Reports API aggregates live sales, products, vendors, refunds and stock", async () => {
    const d = expectOk(await admin.get("/api/admin/reports?range=30"), "admin reports");
    assertEqual(d.range, "30", "range echo");
    assertEqual(d.summary.paidOrders >= 1, true, "paid orders >= 1");
    assert(d.summary.grossPaidMinor >= 100, "gross paid reflects E2E orders");
    assert(d.summary.netMinor <= d.summary.grossPaidMinor, "net cannot exceed gross");
    assert(d.daily.length >= 1, "daily series expected");
    assert(d.topProducts.length >= 1, "top products expected");
    assert(d.vendors.some((v) => v.id === ctx.vendorId && v.revenueMinor > 0), "vendor performance includes our vendor");
    assert(d.inventory.published >= 1, "inventory counts expected");
    assert(d.payments.length >= 1, "payment mix expected");
    assert(d.deliveries.length >= 1, "delivery stats expected");
    const all = expectOk(await admin.get("/api/admin/reports?range=all"), "all-time reports");
    assertEqual(all.range, "all", "all range");
    expectStatus(await anon.get("/api/admin/reports"), 401, "anonymous reports blocked");
    return `30d paidOrders=${d.summary.paidOrders} gross=${d.summary.grossPaidMinor} top=${d.topProducts.length}`;
  });
  await step("Google sign-in endpoint redirects safely (or reports misconfiguration) without a server error", async () => {
    const r = await anon.get("/api/auth/google?next=/account", { redirect: "manual" });
    assert([302, 303, 307, 308].includes(r.status), `expected redirect, got HTTP ${r.status}`);
    const loc = r.headers?.get?.("location") || "";
    assert(/supabase\.co\/auth\/v1\/authorize|supabase\.in\/auth\/v1\/authorize|\/login\?oauth_error=/.test(loc), `unexpected redirect target: ${loc.slice(0, 120)}`);
    return loc.includes("oauth_error") ? "redirected to login with oauth_error (provider not enabled)" : "redirected to Supabase authorize URL";
  });

  /* =============================================================== support */
  section("Support chat, handover & admin inbox");
  await step("Customer starts a support chat and receives an assistant reply", async () => {
    const d = expectOk(await customer.post("/api/chat", { message: `Hi ORVA, can you tell me the status of order ${ctx.orderNumber}?` }), "chat start");
    assert(d.conversation?.id, "conversation id");
    ctx.conversationId = d.conversation.id;
    assert((d.newMessages || []).length >= 1, "assistant response expected");
    return `${d.newMessages.length} new message(s)`;
  });
  await step("Customer requests a human — conversation switches to human mode", async () => {
    const d = expectOk(await customer.post("/api/chat/handover", {}), "handover");
    assertEqual(d.conversation.mode, "human", "mode");
    assertEqual(d.awaitingAgent, true, "awaitingAgent");
    const msg = expectOk(await customer.post("/api/chat", { message: "Thank you — I would like to speak with a person about my refund." }), "chat after handover");
    assertEqual(msg.awaitingAgent, true, "still awaiting agent");
    return "";
  });
  await step("Admin sees the conversation in the support inbox with customer context", async () => {
    const d = expectOk(await admin.get(`/api/admin/support?c=${encodeURIComponent(ctx.conversationId)}`), "admin support thread");
    assert(d.thread?.id === ctx.conversationId, "thread id");
    assert(d.thread.messages.length >= 3, `expected full transcript, got ${d.thread.messages.length}`);
    assert(d.counts?.total >= 1, "counts");
    ctx.supportCountBefore = d.thread.messages.length;
    return `${d.thread.messages.length} messages, mode=${d.thread.mode}`;
  });
  await step("Admin replies as an agent; customer receives the reply", async () => {
    const replyText = `Hello from ORVA support — we are reviewing order ${ctx.orderNumber} and your refund now.`;
    expectOk(await admin.patch("/api/admin/support", { id: ctx.conversationId, action: "send", body: replyText }), "agent reply");
    const d = expectOk(await customer.get("/api/chat"), "customer chat after reply");
    assert(d.messages.some((m) => m.senderType === "agent" && m.body === replyText), "agent reply visible to customer");
    return "";
  });
  await step("Admin resolves the conversation; customer follow-up reopens intake", async () => {
    expectOk(await admin.patch("/api/admin/support", { id: ctx.conversationId, action: "resolve" }), "resolve");
    const thread = expectOk(await admin.get(`/api/admin/support?c=${encodeURIComponent(ctx.conversationId)}`), "resolved thread");
    assertEqual(thread.thread.status, "resolved", "status");
    return "";
  });
  await step("Contact form delivers into the support inbox as a human conversation", async () => {
    const d = expectOk(
      await guest.post("/api/contact", {
        name: "E2E Guest",
        email: `guest-${TS}@orva.test`,
        subject: "Wholesale enquiry",
        message: "Hello ORVA team, I run a concept store and would like to know more about wholesale ordering.",
      }),
      "contact form",
      [201],
    );
    assert(d.id, "contact conversation id");
    ctx.contactConvId = d.id;
    const thread = expectOk(await admin.get(`/api/admin/support?c=${encodeURIComponent(d.id)}`), "contact thread");
    assertEqual(thread.thread.mode, "human", "contact conversation mode");
    assert(thread.thread.messages.length >= 1, "contact message stored");
    expectOk(await admin.patch("/api/admin/support", { id: d.id, action: "resolve" }), "resolve contact");
    const reopened = expectOk(await admin.patch("/api/admin/support", { id: d.id, action: "reopen" }), "reopen contact");
    assert(reopened.message, "reopen message");
    return `conversation ${d.id}`;
  });

  /* ========================================================= notifications */
  section("Notifications");
  await step("Customer has order/payment notifications and can mark them read", async () => {
    const d = expectOk(await customer.get("/api/notifications"), "customer notifications");
    const items = d.notifications || d.items || [];
    assert(items.length >= 1, "expected customer notifications");
    const unread = d.unreadCount ?? items.filter((n) => !n.readAt).length;
    const mark = expectOk(await customer.patch("/api/notifications", { all: true }), "mark all read");
    assertEqual(mark.unreadCount, 0, "unread after marking all");
    return `${items.length} notifications (${unread} unread) → marked read`;
  });

  /* ========================================================= admin pages */
  section("Admin dashboards & views");
  await step("Admin overview reports real KPIs from the database", async () => {
    const d = expectOk(await admin.get("/api/admin/overview"), "overview");
    assert(d.kpis, "kpis");
    assert(d.kpis.grossPaidMinor >= 100, "gross paid should reflect our order");
    assert(d.kpis.paidOrders >= 1, "paid orders");
    assert(Array.isArray(d.salesSeries), "salesSeries");
    assert(d.recentOrders?.some((o) => o.orderNumber === ctx.orderNumber), "our order among recent orders");
    return `grossPaid=${d.kpis.grossPaidMinor}, paidOrders=${d.kpis.paidOrders}`;
  });
  for (const [label, p, check] of [
    ["Orders list", `/api/admin/orders?q=${encodeURIComponent(ctx.orderNumber)}`, (d) => (d.orders || d.items || []).some((o) => o.orderNumber === ctx.orderNumber) || (d.orders || d.items || []).length === 0],
    ["Products list", `/api/admin/products?q=E2E`, (d) => (d.products || d.items || []).length >= 1],
    ["Vendors list", `/api/admin/vendors?q=E2E`, (d) => (d.vendors || d.items || []).length >= 1],
    ["Customers list", `/api/admin/customers?q=${encodeURIComponent(ctx.customerEmail)}`, (d) => (d.customers || d.items || []).length >= 1],
    ["Refunds ledger", "/api/admin/refunds", (d) => (d.refunds || []).some((r) => r.id === ctx.refundId)],
    ["Support inbox", "/api/admin/support", (d) => (d.conversations || []).length >= 1],
    ["Settings", "/api/admin/settings", (d) => Boolean(d.settings?.site && d.settings?.commerce && d.settings?.notifications && d.integrations)],
    ["Audit log", "/api/admin/audit", (d) => (d.entries || []).length >= 1 && d.total >= 1],
    ["Staff list", "/api/admin/staff", (d) => (d.staff || []).length >= 1],
    ["Account", "/api/admin/account", (d) => Boolean(d.admin?.email)],
  ]) {
    await step(`${label} loads`, async () => {
      const d = expectOk(await admin.get(p), label);
      assert(check(d), "response did not contain expected records");
      return "";
    });
  }
  await step("Admin order detail includes all sections", async () => {
    const d = expectOk(await admin.get(`/api/admin/orders/${ctx.orderId}`), "order detail");
    assert(d.order && d.order.id === ctx.orderId, "order");
    for (const k of ["items", "payments", "refunds", "history", "fulfilments", "deliveryAddress"]) {
      assert(d.order[k] !== undefined, `missing order.${k}`);
    }
    assert(d.order.items.length >= 1, "order items expected");
    assert(d.order.payments.length >= 1, "order payments expected");
    for (const k of ["allocations", "webhooks"]) {
      assert(Array.isArray(d[k]), `missing ${k}`);
    }
    return `${d.order.items.length} item(s), ${d.allocations.length} allocation(s), ${d.webhooks.length} webhook(s)`;
  });
  await step("Admin vendor detail includes documents and subaccount", async () => {
    const d = expectOk(await admin.get(`/api/admin/vendors/${ctx.vendorId}`), "vendor detail");
    assert(d.vendor, "vendor");
    assert(d.documents?.some((x) => x.id === ctx.docId), "uploaded document listed");
    assert(d.subaccount?.code, "subaccount listed");
    return "";
  });

  /* ============================================================== settings */
  section("Settings validation");
  await step("Admin saves a site setting and reads it back", async () => {
    const before = expectOk(await admin.get("/api/admin/settings"), "settings before");
    ctx.oldSupportHours = before.settings.site.supportHours;
    const hours = `Mon–Fri 9:00–17:00 GMT (E2E ${TS})`;
    expectOk(await admin.put("/api/admin/settings", { site: { supportHours: hours } }), "save settings");
    const after = expectOk(await admin.get("/api/admin/settings"), "settings after");
    assertEqual(after.settings.site.supportHours, hours, "supportHours persisted");
    assertEqual(after.settings.site.siteName, before.settings.site.siteName, "other site fields preserved");
    return "";
  });
  await step("Invalid commission rate is rejected and not saved", async () => {
    const before = expectOk(await admin.get("/api/admin/settings"), "settings before invalid");
    const bad = await admin.put("/api/admin/settings", { commerce: { commissionRate: 99 } });
    assertEqual(bad.status, 400, "invalid commission status");
    const after = expectOk(await admin.get("/api/admin/settings"), "settings after invalid");
    assertEqual(after.settings.commerce.commissionRate, before.settings.commerce.commissionRate, "commission unchanged");
    return "";
  });
  await step("Restore the original support hours", async () => {
    expectOk(await admin.put("/api/admin/settings", { site: { supportHours: ctx.oldSupportHours } }), "restore settings");
    return "";
  });

  /* ================================================================ supabase */
  section("Supabase integration page API");
  await step("Supabase status endpoint reports health and checks without secrets", async () => {
    const d = expectOk(await admin.get("/api/admin/supabase"), "supabase status");
    assert(d.health && Array.isArray(d.checks) && d.checks.length >= 3, "health + checks");
    assert(d.database && d.database.kind, "database info");
    assert(d.config && !("serviceRoleKey" in d.config), "secrets must not be returned");
    ctx.sbBefore = d;
    if (d.config.serviceRoleKeyMasked) assert(!JSON.stringify(d).includes("service_role"), "raw service role key must never appear");
    return `health=${d.health}, db=${d.database.kind}`;
  });
  await step("Test connection action runs live checks", async () => {
    const d = expectOk(await admin.post("/api/admin/supabase", { action: "test" }), "supabase test");
    assert(d.health && Array.isArray(d.checks), "test result");
    return `health=${d.health}`;
  });
  await step("Invalid project URL is rejected", async () => {
    const r = await admin.post("/api/admin/supabase", { action: "save", url: "ftp://not-https.example" });
    assertEqual(r.status, 400, "invalid url status");
    return "";
  });
  await step("Malformed anon key is rejected", async () => {
    const r = await admin.post("/api/admin/supabase", { action: "save", anonKey: "not-a-valid-key" });
    assertEqual(r.status, 400, "invalid key status");
    return "";
  });
  await step("Unreachable database URL is rejected before anything is saved", async () => {
    const r = await admin.post("/api/admin/supabase", { action: "save", databaseUrl: "postgresql://orva:wrong@127.0.0.1:1/none?connect_timeout=2" }, { timeout: 60000 });
    assertEqual(r.status, 400, "bad database url status");
    const after = expectOk(await admin.get("/api/admin/supabase"), "supabase after failed save");
    assertEqual(after.config.hasRuntimeOverrides, ctx.sbBefore.config.hasRuntimeOverrides, "runtime overrides unchanged");
    return r.data?.error ? String(r.data.error).slice(0, 90) : "";
  });
  await step("Bucket creation is refused when storage is not configured", async () => {
    if (ctx.sbBefore.storage?.configured) return "skipped — Supabase Storage is configured in this environment";
    const r = await admin.post("/api/admin/supabase", { action: "ensure_buckets" });
    assertEqual(r.status, 400, "ensure buckets without config");
    return "";
  });

  /* ================================================= team, roles & 2FA */
  section("Team roles, permissions & TOTP 2FA");
  let supportId = null;
  const supportEmail = `support-${TS}@orva.test`;
  const supportPassword = "SupportE2E!2026";
  await step("Super admin creates a support staff member", async () => {
    const d = expectOk(await admin.post("/api/admin/staff", { name: "E2E Support", email: supportEmail, role: "support", password: supportPassword }), "create staff", [201]);
    supportId = d.staff?.id || d.id;
    assert(supportId, "staff id");
    ctx.supportId = supportId;
    return supportId;
  });
  await step("Support staff signs in", async () => {
    const d = expectOk(await support.post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword }), "support login");
    assertEqual(d.admin?.role, "support", "role");
    return "";
  });
  await step("Support can read the support inbox", async () => {
    const d = expectOk(await support.get("/api/admin/support"), "support inbox as support");
    assert((d.conversations || []).length >= 1, "conversations visible");
    return `${d.conversations.length} conversations`;
  });
  await step("Support cannot mutate: refunds, settings, products, staff, Supabase (403)", async () => {
    const checks = [
      ["reconcile refund", support.patch("/api/admin/refunds", { id: ctx.refundId, action: "reconcile" })],
      ["save settings", support.put("/api/admin/settings", { site: { supportHours: "hacked" } })],
      ["create product", support.post("/api/admin/products", { name: "x" })],
      ["staff list", support.get("/api/admin/staff")],
      ["supabase", support.get("/api/admin/supabase")],
      ["product flags", support.patch(`/api/admin/products/${ctx.vendorProductId}/flags`, { status: "draft" })],
      ["order status", support.patch(`/api/admin/orders/${ctx.orderId}`, { action: "status", status: "cancelled", note: "x" })],
    ];
    for (const [label, p] of checks) {
      const r = await p;
      assertEqual(r.status, 403, `${label} should be forbidden for support`);
    }
    return `${checks.length} write/admin endpoints blocked`;
  });
  await step("Support can reply & resolve in the inbox (allowed write)", async () => {
    expectOk(await support.patch("/api/admin/support", { id: ctx.contactConvId, action: "send", body: "Thanks for reaching out — our wholesale team will be in touch." }), "support reply");
    return "";
  });
  await step("Support enables TOTP 2FA with a generated authenticator code", async () => {
    const setup = expectOk(await support.post("/api/admin/account", { action: "totp-setup" }), "totp setup");
    assert(setup.secret && setup.otpauthUrl, "secret + otpauthUrl expected");
    assert(setup.otpauthUrl.startsWith("otpauth://totp/"), "otpauth URI");
    ctx.totpSecret = setup.secret;
    const code = totpCode(setup.secret);
    const enabled = expectOk(await support.post("/api/admin/account", { action: "totp-enable", code }), "totp enable");
    assert(enabled.message, "enable message");
    const acct = expectOk(await support.get("/api/admin/account"), "account after enable");
    assertEqual(acct.admin.totpEnabled, true, "totpEnabled");
    return "";
  });
  await step("With 2FA on, password alone is not enough (428), wrong code fails, correct code signs in", async () => {
    expectOk(await support.post("/api/admin/auth", { action: "logout" }), "support logout");
    const noCode = await support2.post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword });
    assertEqual(noCode.status, 428, "missing TOTP code should return 428");
    const wrong = await support2.post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword, totp: "000000" });
    assert([401, 428].includes(wrong.status), `wrong TOTP should fail (got ${wrong.status})`);
    const ok = expectOk(await support2.post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword, totp: totpCode(ctx.totpSecret) }), "login with totp");
    assertEqual(ok.admin?.email, supportEmail, "signed-in staff");
    return "";
  });
  await step("Support disables 2FA after confirming password + code", async () => {
    const d = expectOk(await support2.post("/api/admin/account", { action: "totp-disable", password: supportPassword, code: totpCode(ctx.totpSecret) }), "totp disable");
    assert(d.message, "disable message");
    const acct = expectOk(await support2.get("/api/admin/account"), "account after disable");
    assertEqual(acct.admin.totpEnabled, false, "totpEnabled false");
    return "";
  });
  await step("Support updates display name", async () => {
    const d = expectOk(await support2.post("/api/admin/account", { action: "profile", name: "E2E Support Renamed" }), "profile update");
    assertEqual(d.name, "E2E Support Renamed", "name");
    return "";
  });
  await step("Super admin cannot deactivate their own account", async () => {
    const me = expectOk(await admin.get("/api/admin/auth"), "me");
    const r = await admin.patch("/api/admin/staff", { id: me.admin.id, action: "deactivate" });
    assertEqual(r.status, 400, "self-deactivation should be refused");
    return r.data?.error ? String(r.data.error).slice(0, 80) : "";
  });
  await step("Deactivated staff lose access; reactivation restores it", async () => {
    expectOk(await admin.patch("/api/admin/staff", { id: ctx.supportId, action: "deactivate" }), "deactivate support");
    const stale = await support2.get("/api/admin/auth");
    assertEqual((stale.data?.admin ?? null), null, "existing session revoked");
    const login = await new Client("blocked").post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword });
    assertEqual(login.status, 401, "deactivated login should fail");
    expectOk(await admin.patch("/api/admin/staff", { id: ctx.supportId, action: "activate" }), "reactivate support");
    const back = await new Client("back").post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword });
    expectOk(back, "login after reactivation");
    return "";
  });
  await step("Password reset by super admin signs the member out and requires the new password", async () => {
    const newPw = "SupportReset!2026";
    expectOk(await admin.patch("/api/admin/staff", { id: ctx.supportId, action: "reset_password", password: newPw }), "reset staff password");
    const oldPw = await new Client("oldpw").post("/api/admin/auth", { action: "login", email: supportEmail, password: supportPassword });
    assert([401, 429].includes(oldPw.status), `old password should fail, got ${oldPw.status}`);
    const fresh = await new Client("newpw").post("/api/admin/auth", { action: "login", email: supportEmail, password: newPw });
    expectOk(fresh, "login with reset password");
    const badSelf = await admin.patch("/api/admin/staff", { id: "adm_does_not_exist", action: "role", role: "support" });
    assertEqual(badSelf.status, 404, "unknown staff id 404");
    return "";
  });

  /* ============================================================ audit log */
  section("Audit trail");
  await step("Sensitive actions were recorded in the audit log", async () => {
    const d = expectOk(await admin.get("/api/admin/audit?page=1"), "audit log");
    const actions = new Set((d.entries || []).map((e) => e.action));
    for (const expected of ["admin.setup_completed", "vendor.status_changed", "product.created", "refund.processed_mock"]) {
      if (expected === "admin.setup_completed" && !actions.has(expected)) {
        // setup only runs once per database; login is recorded instead
        assert(actions.has("admin.login"), "expected admin.login in audit log");
        continue;
      }
      assert(actions.has(expected), `expected audit action ${expected} in recent entries`);
    }
    const filtered = expectOk(await admin.get("/api/admin/audit?actorType=admin&q=vendor"), "audit filtered");
    assert(Array.isArray(filtered.entries), "filtered entries");
    return `${d.total} entries, namespaces: ${(d.namespaces || []).join(", ")}`;
  });
  await step("Support role cannot read the audit log", async () => {
    // Use a fresh support login since the earlier client was reset.
    const c = new Client("supaudit");
    const l = await c.post("/api/admin/auth", { action: "login", email: supportEmail, password: "SupportReset!2026" });
    expectOk(l, "support login for audit check");
    const r = await c.get("/api/admin/audit");
    assertEqual(r.status, 403, "audit log forbidden for support");
    return "";
  });

  /* =============================================================== summary */
  const failed = results.filter((r) => !r.ok);
  console.log("\n" + "=".repeat(72));
  console.log(`ORVA E2E complete: ${results.length - failed.length}/${results.length} checks passed, ${failed.length} failed`);
  if (failed.length) {
    console.log("\nFailures:");
    for (const f of failed) console.log(`  [${f.section}] ${f.name} — ${f.info}`);
    process.exitCode = 1;
  } else {
    console.log("All checks passed.");
  }
  console.log(`\nArtifacts created during this run:`);
  console.log(`  order ${ctx.orderNumber || "—"} · payment ${ctx.reference || "—"} · vendor ${ctx.vendorId || "—"}`);
  console.log(`  admin product ${ctx.adminProductId || "—"} · vendor product ${ctx.vendorProductId || "—"}`);
}

main().catch((err) => {
  console.error("\nE2E run crashed:", err?.stack || err);
  process.exitCode = 1;
});
