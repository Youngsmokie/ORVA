import "server-only";
import type { Queryable } from "./db";
import { newId } from "./crypto";
import { getSupabaseConfig } from "./runtime-config";
import { getSettings } from "./settings";

/* ----------------------------------------------------------- realtime fan-out --- */
/** Broadcast a change event through Supabase Realtime (best-effort, never throws). */
export async function broadcast(topic: string, payload: Record<string, unknown> = {}): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.serviceRoleKey) return;
  try {
    await fetch(`${cfg.url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.serviceRoleKey,
        Authorization: `Bearer ${cfg.serviceRoleKey}`,
      },
      body: JSON.stringify({
        messages: [{ topic: `orva:${topic}`, event: "change", payload: { ...payload, at: new Date().toISOString() } }],
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    /* realtime is non-critical — clients also poll */
  }
}

/* ---------------------------------------------------------------- in-app feed --- */
export type NotifyInput = {
  audience: "customer" | "vendor" | "admin";
  recipientId: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  data?: Record<string, unknown>;
  topic?: string;
};

export async function notify(q: Queryable, n: NotifyInput): Promise<void> {
  try {
    await q.query(
      `INSERT INTO notifications (id, audience, recipient_id, type, title, body, link, data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [newId("ntf"), n.audience, n.recipientId, n.type, n.title, n.body || "", n.link || null, n.data ? JSON.stringify(n.data) : null],
    );
    void broadcast(n.topic || `${n.audience}:${n.recipientId}`, { type: n.type, link: n.link || null });
  } catch (err) {
    console.error("[orva:notify] failed", err instanceof Error ? err.message : err);
  }
}

export async function notifyAdmins(
  q: Queryable,
  n: { type: string; title: string; body?: string; link?: string; data?: Record<string, unknown>; roles?: string[]; email?: boolean },
): Promise<void> {
  const roles = n.roles ?? ["super_admin", "admin"];
  const admins = await q.query<{ id: string; email: string; name: string }>(
    `SELECT id, email, name FROM admins WHERE is_active = TRUE AND role = ANY($1::text[])`,
    [roles],
  );
  for (const a of admins.rows) {
    await notify(q, { audience: "admin", recipientId: a.id, type: n.type, title: n.title, body: n.body, link: n.link, data: n.data, topic: "admin" });
  }
  if (n.email) {
    const settings = await getSettings(q);
    if (settings.notifications.emailEnabled) {
      for (const a of admins.rows) {
        if (!a.email) continue;
        await deliverEmail(q, {
          to: a.email,
          subject: `[ORVA Admin] ${n.title}`,
          html: simpleEmailHtml(n.title, `<p>${escapeHtml(n.body || "")}</p>`, n.link ? { label: "Open in admin panel", url: n.link } : undefined),
          template: n.type,
        });
      }
    }
  }
}

/* ---------------------------------------------------------------------- email --- */
function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function simpleEmailHtml(title: string, bodyHtml: string, cta?: { label: string; url: string }): string {
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const absolute = cta ? (/^https?:\/\//.test(cta.url) ? cta.url : `${appUrl}${cta.url}`) : null;
  const sans = `'Inter','Helvetica Neue',Arial,Helvetica,sans-serif`;
  return `<!doctype html><html><body style="margin:0;background:#f3eee6;font-family:${sans};color:#0d1c2b;font-variant-numeric:tabular-nums lining-nums">
  <div style="max-width:600px;margin:0 auto;padding:32px 16px">
    <div style="background:#0b1b2b;color:#f3eee6;padding:24px 32px;text-align:center;letter-spacing:.18em;font-size:23px;font-weight:700">ORVA.</div>
    <div style="background:#fffdf9;padding:34px 32px;border:1px solid #e7dfd2">
      <h1 style="margin:0 0 16px;font-size:26px;font-weight:700;line-height:1.2;letter-spacing:-.02em">${escapeHtml(title)}</h1>
      <div style="font-family:${sans};font-size:15px;line-height:1.65;color:#33414f">${bodyHtml}</div>
      ${absolute ? `<p style="margin:26px 0 6px"><a href="${escapeHtml(absolute)}" style="display:inline-block;background:#0b1b2b;color:#f3eee6;text-decoration:none;padding:13px 28px;border-radius:999px;font-family:${sans};font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase">${escapeHtml(cta!.label)}</a></p>` : ""}
    </div>
    <p style="font-family:${sans};font-size:12px;line-height:1.6;color:#7a8188;text-align:center;margin-top:18px">ORVA — More to Discover.<br/>This is an automated message. Contact details and legal information are configured by ORVA in the admin panel.</p>
  </div></body></html>`;
}

export async function deliverEmail(
  q: Queryable,
  msg: { to: string; subject: string; html: string; text?: string; template?: string },
): Promise<{ status: "sent" | "skipped" | "failed"; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (process.env.EMAIL_FROM || "").trim();
  const settings = await getSettings(q);
  const configured = Boolean(apiKey && from) && settings.notifications.emailEnabled;
  let status: "sent" | "skipped" | "failed" = "skipped";
  let error: string | null = null;
  let provider: string | null = null;
  if (!configured) {
    console.info(`[orva:email:skipped] to=${msg.to} subject="${msg.subject}" (email provider not configured or disabled)`);
    if (msg.text) console.info(`[orva:outbox] ${msg.subject} -> ${msg.to}: ${msg.text}`);
  } else {
    provider = "resend";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) status = "sent";
      else {
        status = "failed";
        error = `Resend HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
      }
    } catch (err) {
      status = "failed";
      error = err instanceof Error ? err.message : "Email request failed";
    }
    if (status === "failed") console.error(`[orva:email:failed] to=${msg.to} ${error}`);
  }
  try {
    await q.query(
      `INSERT INTO notification_deliveries (id, channel, recipient, subject, body, template, status, provider, error, sent_at)
       VALUES ($1,'email',$2,$3,$4,$5,$6,$7,$8,$9)`,
      [newId("dlv"), msg.to, msg.subject, msg.text || msg.html, msg.template || null, status, provider, error, status === "sent" ? new Date() : null],
    );
  } catch (err) {
    console.error("[orva:delivery-log] failed", err instanceof Error ? err.message : err);
  }
  return { status, error: error ?? undefined };
}

/* ---------------------------------------------------------------- whatsapp --- */
export async function deliverWhatsApp(
  q: Queryable,
  msg: { to: string; body: string; template?: string },
): Promise<{ status: "sent" | "skipped" | "failed"; error?: string }> {
  const token = (process.env.WHATSAPP_TOKEN || "").trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
  const version = (process.env.WHATSAPP_API_VERSION || "v21.0").trim();
  const settings = await getSettings(q);
  const configured = Boolean(token && phoneNumberId) && settings.notifications.whatsappEnabled;
  let status: "sent" | "skipped" | "failed" = "skipped";
  let error: string | null = null;
  if (!configured) {
    console.info(`[orva:whatsapp:skipped] to=${msg.to} (WhatsApp API credentials not configured or channel disabled)`);
  } else {
    try {
      const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: msg.to.replace(/[^\d]/g, ""), type: "text", text: { body: msg.body } }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) status = "sent";
      else {
        status = "failed";
        error = `WhatsApp HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
      }
    } catch (err) {
      status = "failed";
      error = err instanceof Error ? err.message : "WhatsApp request failed";
    }
    if (status === "failed") console.error(`[orva:whatsapp:failed] to=${msg.to} ${error}`);
  }
  try {
    await q.query(
      `INSERT INTO notification_deliveries (id, channel, recipient, body, template, status, provider, error, sent_at)
       VALUES ($1,'whatsapp',$2,$3,$4,$5,$6,$7,$8)`,
      [newId("dlv"), msg.to, msg.body, msg.template || null, status, configured ? "meta_cloud_api" : null, error, status === "sent" ? new Date() : null],
    );
  } catch (err) {
    console.error("[orva:delivery-log] failed", err instanceof Error ? err.message : err);
  }
  return { status, error: error ?? undefined };
}

/** In-app notification event used by dashboards for lightweight polling. */
export async function unreadCount(q: Queryable, audience: "customer" | "vendor" | "admin", recipientId: string): Promise<number> {
  const r = await q.query<{ c: number }>(
    "SELECT count(*)::int AS c FROM notifications WHERE audience = $1 AND recipient_id = $2 AND read_at IS NULL",
    [audience, recipientId],
  );
  return Number(r.rows[0]?.c ?? 0);
}
