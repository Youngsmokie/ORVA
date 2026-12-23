import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, route } from "@/lib/server/http";
import { timingSafeEqualStr } from "@/lib/server/crypto";
import { expireStaleOrders } from "@/lib/server/payments";

/**
 * Maintenance endpoint: releases stock reserved by unpaid orders whose payment window expired.
 * Call from a scheduler (e.g. Vercel Cron every 5 minutes) with:
 *   Authorization: Bearer <CRON_SECRET>
 * The same routine also runs opportunistically when dashboards/checkouts load.
 */
async function run(req: Request) {
  const secret = (process.env.CRON_SECRET || "").trim();
  let authorised = !secret;
  if (secret) {
    const header = req.headers.get("authorization") || "";
    const token = header.replace(/^Bearer\s+/i, "").trim();
    authorised = timingSafeEqualStr(token, secret);
  }
  if (!authorised) throw new ApiError(401, "Unauthorised cron request.");
  const db = await getDb();
  const expired = await expireStaleOrders(db, 50);
  return jsonOk({ expired, ranAt: new Date().toISOString() });
}

export const GET = route(run, { csrf: false });
export const POST = route(run, { csrf: false });
