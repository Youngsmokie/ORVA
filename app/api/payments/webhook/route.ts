import { getDb } from "@/lib/server/db";
import { jsonError, route } from "@/lib/server/http";
import { newId } from "@/lib/server/crypto";
import { isValidWebhookSignature } from "@/lib/server/paystack";
import { processPaystackWebhook } from "@/lib/server/payments";

export const dynamic = "force-dynamic";

/**
 * POST /api/payments/webhook — Paystack webhook receiver.
 * 1. Reads the RAW body (signature is computed over the exact bytes).
 * 2. Validates x-paystack-signature = HMAC-SHA512(rawBody, PAYSTACK_SECRET_KEY).
 * 3. De-duplicates by event key, then re-verifies the transaction with Paystack before
 *    marking anything paid (the event payload alone is never trusted).
 */
export const POST = route(
  async (req) => {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature");
    if (!isValidWebhookSignature(rawBody, signature)) {
      // Log the rejected attempt for admin visibility (payload is NOT trusted or parsed for actions).
      try {
        const db = await getDb();
        await db.query(
          "INSERT INTO webhook_events (id, provider, event_key, event_type, payload, signature_valid, status, error) VALUES ($1,'paystack',$2,'invalid_signature',NULL,FALSE,'failed','Invalid or missing x-paystack-signature header')",
          [newId("whk"), `invalid:${newId("sig")}`],
        );
      } catch {
        /* ignore logging failure */
      }
      return jsonError(401, "Invalid webhook signature.");
    }
    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return jsonError(400, "Invalid JSON payload.");
    }
    const db = await getDb();
    const result = await processPaystackWebhook(db, event, rawBody);
    return Response.json(result.body, { status: result.status });
  },
  { csrf: false },
);
