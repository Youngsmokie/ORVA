import "server-only";
import type { Db, Queryable } from "./db";
import { ApiError } from "./http";
import { newId } from "./crypto";
import { audit } from "./auth";
import { notify, notifyAdmins } from "./notify";
import { getSettings } from "./settings";
import { formatMoney } from "../shared";

/**
 * Vendor settlements.
 *
 * Money reaches vendors in two complementary ways:
 *  1. Live Paystack split payments settle each vendor's share to their Paystack subaccount
 *     automatically at charge time (see payments.ts / vendor-accounts.ts).
 *  2. This ledger lets ORVA request, approve and record a payout of eligible vendor earnings
 *     (typically bank transfer), with a reference and full history. Nothing here moves money
 *     by itself: an administrator marks a settlement paid only after making the transfer.
 *
 * Eligible commission records are paid orders with no pending/processed refund, not already
 * attached to another open or paid settlement, for an approved vendor.
 */

const ELIGIBLE_SQL = `
  SELECT cr.id, cr.vendor_id, cr.order_id, cr.vendor_share_minor
  FROM commission_records cr
  JOIN orders o ON o.id = cr.order_id
  JOIN vendors v ON v.id = cr.vendor_id
  WHERE cr.vendor_id = $1
    AND v.status = 'approved'
    AND o.paid_at IS NOT NULL
    AND o.payment_status = 'paid'
    AND o.status NOT IN ('cancelled', 'refunded')
    AND NOT EXISTS (
      SELECT 1 FROM refunds r
      WHERE r.order_id = cr.order_id AND r.status IN ('processing', 'processed')
    )
    AND NOT EXISTS (
      SELECT 1 FROM settlement_items si WHERE si.commission_record_id = cr.id
    )
  ORDER BY cr.created_at ASC
`;

export async function eligibleEarnings(q: Queryable, vendorId: string): Promise<{ rows: { id: string; order_id: string; vendor_share_minor: number }[]; totalMinor: number }> {
  const res = await q.query<{ id: string; order_id: string; vendor_share_minor: number }>(ELIGIBLE_SQL, [vendorId]);
  const rows = res.rows.map((r) => ({ id: r.id, order_id: r.order_id, vendor_share_minor: Number(r.vendor_share_minor) }));
  return { rows, totalMinor: rows.reduce((s, r) => s + r.vendor_share_minor, 0) };
}

export async function vendorSettlementTotals(q: Queryable, vendorId: string): Promise<{ eligibleMinor: number; pendingMinor: number; paidMinor: number }> {
  const eligible = await eligibleEarnings(q, vendorId);
  const agg = await q.query<{ pending: string | number; paid: string | number }>(
    `SELECT COALESCE(SUM(amount_minor) FILTER (WHERE status IN ('pending_approval','approved','processing')), 0) AS pending,
            COALESCE(SUM(amount_minor) FILTER (WHERE status = 'paid'), 0) AS paid
     FROM settlements WHERE vendor_id = $1`,
    [vendorId],
  );
  return {
    eligibleMinor: eligible.totalMinor,
    pendingMinor: Number(agg.rows[0]?.pending ?? 0),
    paidMinor: Number(agg.rows[0]?.paid ?? 0),
  };
}

export type SettlementInput = {
  vendorId?: string;
  amountMinor?: number | string;
};

/** Create a settlement request for all currently eligible earnings of a vendor. */
export async function requestSettlement(
  db: Db,
  vendorId: string,
  actor: { type: "vendor" | "admin"; id: string; email?: string; name?: string },
): Promise<{ id: string; amountMinor: number; status: string; message: string }> {
  if (!vendorId) throw new ApiError(400, "Vendor is required.");
  const settings = await getSettings(db);
  const autoApprove = settings.commerce.settlementMode === "auto";
  return db.tx(async (q) => {
    const vendorRes = await q.query("SELECT id, business_name, status, settlement_bank_name, settlement_account_number, settlement_account_name FROM vendors WHERE id = $1 FOR UPDATE", [vendorId]);
    const vendor = vendorRes.rows[0];
    if (!vendor) throw new ApiError(404, "Vendor not found.");
    if (vendor.status !== "approved") throw new ApiError(409, "Only approved vendors can request a settlement.");
    const eligible = await eligibleEarnings(q, vendorId);
    if (eligible.rows.length === 0 || eligible.totalMinor <= 0) throw new ApiError(409, "There are no eligible earnings to settle yet. Earnings become eligible once their order is paid in full and has no open refund.");
    const amount = eligible.totalMinor;
    const id = newId("stl");
    const status = autoApprove ? "approved" : "pending_approval";
    const accountLast4 = vendor.settlement_account_number ? String(vendor.settlement_account_number).slice(-4) : null;
    await q.query(
      `INSERT INTO settlements (id, vendor_id, amount_minor, currency, status, payout_method, bank_name, account_name, account_number_last4,
         requested_by, approved_by, approved_at)
       VALUES ($1,$2,$3,$4,$5,'manual_bank_transfer',$6,$7,$8,$9,$10,CASE WHEN $5 = 'approved' THEN now() ELSE NULL END)`,
      [id, vendorId, amount, settings.commerce.currency || "GHS", status, vendor.settlement_bank_name || null, vendor.settlement_account_name || null, accountLast4,
        `${actor.type}:${actor.id}`, autoApprove ? "auto-policy" : null],
    );
    for (const row of eligible.rows) {
      await q.query("INSERT INTO settlement_items (settlement_id, commission_record_id) VALUES ($1,$2)", [id, row.id]);
    }
    await audit(q, {
      actorType: actor.type,
      actorId: actor.id,
      actorEmail: actor.email,
      action: "settlement.requested",
      entityType: "settlement",
      entityId: id,
      metadata: { vendorId, amountMinor: amount, records: eligible.rows.length, autoApproved: autoApprove },
    });
    const message = autoApprove
      ? "Settlement request auto-approved under the current settlement policy. ORVA will transfer the funds and mark it paid."
      : "Settlement requested. It is waiting for an ORVA administrator to approve and record the payout.";
    await notify(q, {
      audience: "vendor",
      recipientId: vendorId,
      type: "settlement_requested",
      title: status === "approved" ? "Settlement approved" : "Settlement requested",
      body: `${formatMoney(amount)} — ${message}`,
      link: "/vendor/dashboard/settlements",
    });
    if (status === "pending_approval") {
      await notifyAdmins(q, {
        type: "settlement_requested",
        title: "Vendor settlement awaiting approval",
        body: `${vendor.business_name} requested a settlement of ${formatMoney(amount)}.`,
        link: "/admin/payments?tab=settlements",
        roles: ["super_admin", "admin"],
      });
    }
    return { id, amountMinor: amount, status, message };
  });
}

export async function approveSettlement(db: Db, id: string, admin: { id: string; email?: string }): Promise<{ message: string }> {
  return db.tx(async (q) => {
    const row = (await q.query("SELECT s.*, v.business_name FROM settlements s JOIN vendors v ON v.id = s.vendor_id WHERE s.id = $1 FOR UPDATE", [id])).rows[0];
    if (!row) throw new ApiError(404, "Settlement not found.");
    if (row.status !== "pending_approval") throw new ApiError(409, `This settlement is ${String(row.status).replace(/_/g, " ")} and cannot be approved.`);
    await q.query("UPDATE settlements SET status = 'approved', approved_by = $1, approved_at = now(), updated_at = now() WHERE id = $2", [admin.id, id]);
    await audit(q, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "settlement.approved", entityType: "settlement", entityId: id, metadata: { vendorId: row.vendor_id, amountMinor: Number(row.amount_minor) } });
    await notify(q, {
      audience: "vendor",
      recipientId: row.vendor_id,
      type: "settlement_approved",
      title: "Settlement approved",
      body: `Your settlement of ${formatMoney(Number(row.amount_minor))} was approved for payout.`,
      link: "/vendor/dashboard/settlements",
    });
    return { message: "Settlement approved. Transfer the funds, then record the payout reference." };
  });
}

export async function markSettlementPaid(
  db: Db,
  id: string,
  input: { reference?: string; note?: string },
  admin: { id: string; email?: string },
): Promise<{ message: string }> {
  const reference = String(input.reference || "").trim().slice(0, 120);
  const note = String(input.note || "").trim().slice(0, 500) || null;
  if (!reference) throw new ApiError(400, "Enter the bank/Paystack transfer reference before marking the settlement paid.");
  return db.tx(async (q) => {
    const row = (await q.query("SELECT * FROM settlements WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!row) throw new ApiError(404, "Settlement not found.");
    if (!["approved", "processing"].includes(row.status)) throw new ApiError(409, `Only approved settlements can be marked paid (this one is ${String(row.status).replace(/_/g, " ")}).`);
    await q.query(
      "UPDATE settlements SET status = 'paid', payout_reference = $1, payout_note = $2, paid_at = now(), failed_at = NULL, error = NULL, updated_at = now() WHERE id = $3",
      [reference, note, id],
    );
    await audit(q, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "settlement.paid", entityType: "settlement", entityId: id, metadata: { vendorId: row.vendor_id, amountMinor: Number(row.amount_minor), reference } });
    await notify(q, {
      audience: "vendor",
      recipientId: row.vendor_id,
      type: "settlement_paid",
      title: "Settlement paid",
      body: `Your settlement of ${formatMoney(Number(row.amount_minor))} was paid. Reference: ${reference}.`,
      link: "/vendor/dashboard/settlements",
    });
    return { message: `Settlement marked paid (${reference}).` };
  });
}

export async function markSettlementFailed(db: Db, id: string, reason: string, admin: { id: string; email?: string }): Promise<{ message: string }> {
  return db.tx(async (q) => {
    const row = (await q.query("SELECT * FROM settlements WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!row) throw new ApiError(404, "Settlement not found.");
    if (!["approved", "processing"].includes(row.status)) throw new ApiError(409, "Only approved or processing settlements can be marked failed.");
    const why = String(reason || "").trim().slice(0, 500) || "Marked failed by an administrator.";
    // Release the commission records so the vendor can request the unsettled earnings again.
    await q.query("DELETE FROM settlement_items WHERE settlement_id = $1", [id]);
    await q.query("UPDATE settlements SET status = 'failed', error = $1, failed_at = now(), updated_at = now() WHERE id = $2", [why, id]);
    await audit(q, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "settlement.failed", entityType: "settlement", entityId: id, metadata: { vendorId: row.vendor_id, amountMinor: Number(row.amount_minor), reason: why } });
    await notify(q, {
      audience: "vendor",
      recipientId: row.vendor_id,
      type: "settlement_failed",
      title: "Settlement failed",
      body: `Your settlement of ${formatMoney(Number(row.amount_minor))} did not complete. Reason: ${why}. The earnings are available to request again.`,
      link: "/vendor/dashboard/settlements",
    });
    return { message: "Settlement marked failed. Its earnings are eligible to be requested again." };
  });
}

export async function cancelSettlement(db: Db, id: string, admin: { id: string; email?: string }): Promise<{ message: string }> {
  return db.tx(async (q) => {
    const row = (await q.query("SELECT * FROM settlements WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!row) throw new ApiError(404, "Settlement not found.");
    if (!["pending_approval", "approved"].includes(row.status)) throw new ApiError(409, "Only pending or approved settlements can be cancelled.");
    await q.query("DELETE FROM settlement_items WHERE settlement_id = $1", [id]);
    await q.query("UPDATE settlements SET status = 'cancelled', updated_at = now() WHERE id = $1", [id]);
    await audit(q, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "settlement.cancelled", entityType: "settlement", entityId: id, metadata: { vendorId: row.vendor_id, amountMinor: Number(row.amount_minor) } });
    return { message: "Settlement cancelled. Its earnings are eligible to be requested again." };
  });
}
