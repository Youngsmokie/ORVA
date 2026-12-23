# Paystack Split Payments

ORVA collects payments on behalf of multiple vendors and splits each transaction automatically using
Paystack **subaccounts** and **dynamic (per-transaction) flat splits**. This document explains how the
integration works, how to go live, how to test it, and what to verify after connecting real keys.

## How the money flows

1. A shopper checks out with items from one or more vendors plus ORVA-owned items.
2. ORVA computes, per vendor line: `vendor_earn = line_total − commission` and records the commission
   at the order's commission rate (the global default from admin settings or the vendor's override at
   the time of purchase). ORVA-owned items have no vendor share.
3. When the order is placed, ORVA creates the order (status `pending_payment`), reserves stock, records
   the order items with their commission breakdown, and initialises a Paystack transaction:
   - `amount` = order total in pesewas (minor units), `currency` = `GHS`
   - `reference` = unique per attempt (`ORVA-…`)
   - `callback_url` = `<APP_URL>/checkout/callback`
   - `metadata` = order id / order number / customer id (no secrets)
   - `split` (only when the order contains vendor items whose vendor has an active subaccount):
     ```json
     {
       "type": "flat",
       "bearer_type": "account",
       "subaccounts": [
         { "subaccount": "ACCT_xxx", "share": 16200 },
         { "subaccount": "ACCT_yyy", "share": 9000 }
       ]
     }
     ```
     `share` is the vendor's earnings for this order in minor units. Paystack settles each vendor's
     share to their subaccount; the remainder stays with ORVA's main account. `bearer_type: "account"`
     makes ORVA carry Paystack's transaction fee.
   - If a vendor with a positive share is not approved or has no active subaccount, checkout refuses to
     start the payment with a clear message (`409`) rather than silently paying the wrong party.
4. The shopper is redirected to Paystack's hosted checkout. They may also cancel and return to the order
   page, where a **Retry payment** action creates a fresh attempt (the old pending attempt is superseded).
5. Paystack redirects back to `/checkout/callback?reference=…`. That page **never** marks the order
   paid — it calls `POST /api/payments/verify {reference}`. The server:
   - calls Paystack `GET /transaction/verify/:reference`,
   - requires `status = "success"`, matching currency and `amount ≥ order.total_minor`,
   - checks the transaction belongs to this order's reference,
   - settles the order inside a database transaction (payment → `success`, order → `paid`,
     `amount_paid_minor`, stock state `committed`, vendor fulfilments created, notifications, status
     history, allocation rows updated from the actual split data, `split_applied` set only if Paystack
     confirms the split),
   - is **idempotent**: re-running verify, replaying the callback, or receiving the webhook afterwards
     returns "already processed" and changes nothing.
6. A webhook may also settle the order (e.g. shopper closes the browser before returning).

## Vendor subaccounts

- Created when an admin **approves** a vendor (`Admin → Vendors → [vendor] → Approve`). ORVA calls
  Paystack `POST /subaccount` with the vendor's settlement bank details (`business_name`,
  `settlement_bank`, `account_number`, `percentage_charge`), using the vendor's business name and
  contact details. If the call fails, the vendor is still approved but the admin UI shows the
  subaccount error and a **Create/Refresh subaccount** button.
- Vendor settlement bank details are collected at application time (bank, account number, account
  name) and can be corrected by an admin. Changing settlement details marks the subaccount for refresh.
- Each vendor has one `vendor_subaccounts` row storing the code, status, verification state, last error
  and whether the account is a **mock** account (`ACCT_mock_…`, created in mock mode only).
- In **live/test Paystack mode**, checkout only accepts non-mock, `active` subaccounts. In **mock mode**
  only mock subaccounts are usable. Mixing modes is impossible by design.

## Commission

- The default commission rate lives in **Admin → Settings → Commission, delivery & tax** (`0–50%`,
  never hardcoded). A per-vendor override can be set on the vendor page (or cleared to use the default).
- The applied rate is copied onto every `order_items` row at checkout. Changing the setting later does
  not alter historical orders or splits.
- ORVA's share = order total − sum(vendor shares). It includes commission, ORVA-owned items, delivery
  and tax, minus Paystack fees (carried by ORVA).

## Configuration

```env
APP_URL=https://your-domain.com
PAYSTACK_SECRET_KEY=sk_live_xxxxxxxxxxxxxxxxxxxxxxxx
PAYSTACK_PUBLIC_KEY=pk_live_xxxxxxxxxxxxxxxxxxxxxxxx   # optional, status display only
PAYSTACK_CHANNELS=card,mobile_money,bank                # optional, Paystack defaults otherwise
ALLOW_MOCK_PAYMENTS=false                               # production
PAYMENT_HOLD_MINUTES=30
```

- There is no separate webhook secret in Paystack: the webhook signature is HMAC-SHA512 of the raw
  request body keyed with your **secret key**. Rotating the key changes the expected signature
  automatically.
- After changing env vars, restart the server. `APP_URL` must be the public HTTPS origin, otherwise
  callback links and CSRF origin checks may reject real browser requests.

### Webhook

1. Paystack Dashboard → **Settings → API Keys & Webhooks** (or the integration page for your account).
2. Set the webhook URL to:

   ```
   https://your-domain.com/api/payments/webhook
   ```

3. ORVA validates `x-paystack-signature` over the exact raw body. Invalid or missing signatures receive
   HTTP 401 and are logged to `webhook_events` (visible in **Admin → Payments & splits → Recent webhook
   events**). Valid events are de-duplicated by event id; the payload alone is never trusted — ORVA
   re-verifies the transaction with Paystack before settling anything.
4. Relevant events: `charge.success` (settles), `charge.failed` / `transfer` style events are recorded
   and ignored for settlement unless they reference a known ORVA payment.

## Refunds

Refunds are requested from **Admin → Orders → [order] → Refund** (amount in GH₵ or minor units, reason
required, optional restock). They also appear in **Admin → Refunds**.

- **Mock mode** — refunds settle immediately (`status = processed`, "no funds moved") and update the
  order's refunded amount.
- **Live Paystack** — ORVA calls Paystack `POST /refund` with the transaction reference and amount.
  - If Paystack processes it immediately, the refund is `processed`.
  - If Paystack accepts it for asynchronous processing, the refund is stored as `processing` and the
    order's refunded amount is only advanced once confirmed. Use **Reconcile** (order page or Refunds
    page) to fetch Paystack's current status for that refund.
  - Paystack errors leave the refund `pending`/`failed` with the provider response stored and visible
    in the refund detail drawer, so nothing is falsely claimed as refunded.
- Multiple partial refunds are allowed up to the amount paid. The order moves to
  `partially_refunded` or `refunded` accordingly. Stock is restocked when requested and the refund is
  confirmed.

## Mock mode (local evaluation)

When `PAYSTACK_SECRET_KEY` is not set and `ALLOW_MOCK_PAYMENTS !== "false"`:

- Checkout redirects to `/checkout/mock?reference=…` with two explicit buttons: **Approve successful
  payment** and **Simulate failed payment**.
- `POST /api/payments/mock {reference, outcome}` settles the order through the same finalisation logic
  as live payments, but:
  - the payment is stored with `provider = "mock"`, `mode = "mock"`, `split_applied = false`;
  - allocation rows are marked `is_mock = true`, `status = "simulated"`;
  - the admin UI labels these clearly: **"simulated — not applied"** and **"Mock gateway — no real
    money moves"**.
- Subaccounts created in mock mode use `ACCT_mock_…` codes and are flagged as mock.
- `POST /api/payments/verify` in mock mode does not turn a mock payment into a real settlement; the
  mock outcome endpoint is the only way to settle a mock payment (and it requires the buyer's session
  or guest-order access cookie).
- Setting `ALLOW_MOCK_PAYMENTS=false` disables mock checkout entirely.

## Going live — verification checklist

Real Paystack keys were **not** available while this build was produced, so the live path has been
implemented and reviewed but must be exercised once with real keys (use **test mode** keys first — the
flow is identical):

- [ ] Set `PAYSTACK_SECRET_KEY=sk_test_…`, `PAYSTACK_PUBLIC_KEY=pk_test_…`, `APP_URL` to your public
      URL (use an HTTPS tunnel such as ngrok/Cloudflare Tunnel for local testing of webhooks),
      `ALLOW_MOCK_PAYMENTS=false`. Restart.
- [ ] **Admin → Payments & splits** shows "Paystack configured (test mode)".
- [ ] Approve a test vendor with a real test bank account; confirm the subaccount is created (no error)
      and `subaccount.isMock = false`. Check the Paystack dashboard shows the subaccount.
- [ ] Add a vendor product and an ORVA-owned product to a bag; check out with a Paystack test card
      (e.g. `4084 0840 8408 4081`, any future expiry, CVV `408`, PIN `0000`, OTP `123456` — see
      Paystack docs for current test cards).
- [ ] Confirm the Paystack dashboard shows the split: vendor share to the subaccount, remainder to
      ORVA. Confirm **Admin → Payments & splits** shows `split applied · flat` and the allocation rows
      match vendor share / commission / ORVA earn.
- [ ] Confirm the order page, customer order history and vendor dashboard show the order as paid with
      the right amounts.
- [ ] Replay the webhook from the Paystack dashboard — verify it is accepted, recorded as duplicate and
      does not double-settle.
- [ ] Send a webhook with a wrong signature — verify HTTP 401 and a logged `invalid_signature` event.
- [ ] Trigger a failed payment (declined test card) — verify payment/order marked failed, stock
      released, and retry from the order page creates a new attempt.
- [ ] Request a partial refund — verify it reaches `processed` (or reconcile until it does) and the
      order shows `partially_refunded` with the correct refunded amount.
- [ ] Switch to live keys only after the test-mode pass, and re-check one small live transaction.

### Environment-specific gotchas

- **Currency**: Paystack Ghana accounts settle GHS. Amounts are sent in pesewas (minor units). If your
  Paystack account is not enabled for GHS, Paystack returns an error which ORVA surfaces as a checkout
  payment error on the order page.
- **Subaccount percentage**: ORVA sends the vendor's effective commission configuration only in the
  dynamic split `share`; the subaccount `percentage_charge` is set for reporting and does not override
  the dynamic flat split. Always confirm the split in the Paystack dashboard during the test pass.
- **Channels**: if you enable Mobile Money, make sure your Paystack account supports it; otherwise
  remove `mobile_money` from `PAYSTACK_CHANNELS`.
- **Webhooks on localhost**: Paystack cannot reach `localhost`; use a tunnel and set `APP_URL` to the
  tunnel URL during testing (callback URL and CSRF origin use `APP_URL`).
