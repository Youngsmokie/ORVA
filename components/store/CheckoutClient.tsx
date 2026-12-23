"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { formatMoney, GHANA_REGIONS, passwordProblem } from "@/lib/shared";
import { deliveryEstimate as estimateWindow, regionDeliverySurchargeMinor } from "@/lib/delivery";
import { useCart, useToast } from "@/components/Providers";

type Address = {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  country: string;
  postalCode: string;
  isDefault: boolean;
};
type Item = { id: string; name: string; imageUrl: string | null; variantLabel: string | null; quantity: number; lineTotalMinor: number; unitPriceMinor: number; vendorName: string | null };
type Cart = { items: Item[]; itemCount: number; subtotalMinor: number; deliveryFeeMinor: number; freeDeliveryThresholdMinor: number; freeDeliveryRemainingMinor: number; taxMinor: number; totalMinor: number; hasUnavailable: boolean };
type Customer = { firstName: string; lastName: string; email: string; phone: string };

export function CheckoutClient({
  cart,
  addresses: initialAddresses,
  customer,
  pickupEnabled,
  deliveryNote,
  deliveryEstimate,
  regionSurcharges,
}: {
  cart: Cart;
  addresses: Address[];
  customer: Customer | null;
  pickupEnabled: boolean;
  deliveryNote: string;
  deliveryEstimate: string;
  regionSurcharges?: Record<string, number> | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const { setCount } = useCart();
  const [addresses, setAddresses] = useState(initialAddresses);
  const def = initialAddresses.find((a) => a.isDefault) || initialAddresses[0];
  const [fulfilment, setFulfilment] = useState<"delivery" | "pickup">("delivery");
  const [addressId, setAddressId] = useState<string>(def?.id || "");
  const [fullName, setFullName] = useState(def?.fullName || (customer ? `${customer.firstName} ${customer.lastName}` : ""));
  const [phone, setPhone] = useState(def?.phone || customer?.phone || "");
  const [email, setEmail] = useState(customer?.email || "");
  const [line1, setLine1] = useState(def?.line1 || "");
  const [line2, setLine2] = useState(def?.line2 || "");
  const [city, setCity] = useState(def?.city || "");
  const [region, setRegion] = useState(def?.region || "Greater Accra");
  const [country, setCountry] = useState(def?.country || "Ghana");
  const [postalCode, setPostalCode] = useState(def?.postalCode || "");
  const [note, setNote] = useState("");
  const [saveAddress, setSaveAddress] = useState(true);
  const [createAccount, setCreateAccount] = useState(false);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isDelivery = fulfilment === "delivery";
  const standardDelivery = isDelivery ? cart.deliveryFeeMinor : 0;
  const regionSurcharge = isDelivery ? regionDeliverySurchargeMinor(region, regionSurcharges) : 0;
  const deliveryFee = standardDelivery + regionSurcharge;
  const total = cart.subtotalMinor + deliveryFee + cart.taxMinor;
  const eta = useMemo(() => estimateWindow(deliveryEstimate), [deliveryEstimate]);

  const pwProblem = useMemo(() => (createAccount ? passwordProblem(password) : null), [createAccount, password]);

  function chooseAddress(id: string) {
    setAddressId(id);
    const a = addresses.find((x) => x.id === id);
    if (!a) {
      setFullName(customer ? `${customer.firstName} ${customer.lastName}` : "");
      setPhone(customer?.phone || "");
      setLine1("");
      setLine2("");
      setCity("");
      setRegion("Greater Accra");
      setPostalCode("");
      return;
    }
    setFullName(a.fullName);
    setPhone(a.phone);
    setLine1(a.line1);
    setLine2(a.line2 || "");
    setCity(a.city);
    setRegion(a.region);
    setCountry(a.country || "Ghana");
    setPostalCode(a.postalCode || "");
  }

  function validate(): string | null {
    if (!isDelivery) {
      if (fullName.trim().length < 2) return "Please enter the name of the person collecting the order.";
      if (phone.trim().length < 6) return "Please enter a phone number for pickup updates.";
      return null;
    }
    if (fullName.trim().length < 2) return "Please enter the recipient's full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return "Please enter a valid email address for your receipt and updates.";
    if (phone.trim().length < 6) return "Please enter a valid phone number.";
    if (line1.trim().length < 4) return "Please enter your street address.";
    if (!city.trim()) return "Please enter your city or town.";
    if (!region.trim()) return "Please select your region.";
    if (createAccount && pwProblem) return pwProblem;
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    const problem = validate();
    if (problem) {
      setError(problem);
      toast(problem, "error");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{
        orderId: string;
        orderNumber: string;
        payment: { authorizationUrl: string; reference: string; mode: string } | null;
        paymentError?: string;
      }>("/api/orders", {
        method: "POST",
        json: {
          fulfilmentType: fulfilment,
          fullName,
          phone,
          email,
          line1,
          line2,
          city,
          region,
          country,
          postalCode,
          note,
          saveAddress: Boolean(customer) && saveAddress && addressId !== def?.id,
          addressId: customer && addressId && def?.id === addressId ? addressId : undefined,
          createAccount: !customer && createAccount,
          password: !customer && createAccount ? password : undefined,
        },
      });
      if (res.payment) {
        setCount(0);
        if (res.payment.mode === "mock") {
          router.push(`/checkout/mock?reference=${encodeURIComponent(res.payment.reference)}`);
        } else {
          window.location.href = res.payment.authorizationUrl;
        }
        return;
      }
      setCount(0);
      toast(res.paymentError || "Order placed — please complete payment from your order page.", "info");
      router.push(`/account/orders/${res.orderId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "We could not place your order. Please try again.";
      setError(msg);
      if (err instanceof ClientError && err.fields) {
        const f: Record<string, string> = {};
        for (const [k, v] of Object.entries(err.fields)) f[k] = Array.isArray(v) ? v[0] : String(v);
        setFieldErrors(f);
      }
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="checkout-grid" onSubmit={submit} noValidate>
      <div>
        {error ? (
          <div className="notice danger mb-2" role="alert">
            {error}
          </div>
        ) : null}

        {/* ------------------------------------------------ fulfilment method --- */}
        <section className="panel card-pad mb-2">
          <h2 className="serif" style={{ fontSize: "1.7rem", fontWeight: 500, marginBottom: 4 }}>
            1. How would you like to receive it?
          </h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            Estimated delivery: <strong>{eta.label}</strong> ({deliveryEstimate || `${eta.minDays}–${eta.maxDays} business days`} after payment).{" "}
            {pickupEnabled ? "Pickup is also available." : ""}
          </p>
          <div className="option-btns" role="radiogroup" aria-label="Fulfilment method" style={{ marginTop: 12 }}>
            <button type="button" role="radio" aria-checked={isDelivery} className={`option-btn ${isDelivery ? "active" : ""}`} onClick={() => setFulfilment("delivery")}>
              Delivery to my address
            </button>
            {pickupEnabled ? (
              <button type="button" role="radio" aria-checked={!isDelivery} className={`option-btn ${!isDelivery ? "active" : ""}`} onClick={() => setFulfilment("pickup")}>
                Pickup
              </button>
            ) : null}
          </div>
          {isDelivery && deliveryNote ? <p className="muted small mt-2">{deliveryNote}</p> : null}
          {!isDelivery ? <p className="notice mt-2 small">We&apos;ll contact you with pickup details once your order is confirmed. No delivery fee is charged for pickup.</p> : null}
        </section>

        {/* ------------------------------------------------ contact details --- */}
        <section className="panel card-pad mb-2">
          <div className="flex between items-center wrap gap-2 mb-2">
            <h2 className="serif" style={{ fontSize: "1.7rem", fontWeight: 500, margin: 0 }}>
              2. {isDelivery ? "Contact & delivery details" : "Contact details"}
            </h2>
            {customer ? (
              <span className="muted small">Signed in as {customer.email}</span>
            ) : (
              <span className="muted small">
                Have an account?{" "}
                <Link href="/login?next=/checkout" style={{ textDecoration: "underline" }}>
                  Sign in
                </Link>
              </span>
            )}
          </div>

          {isDelivery && customer && addresses.length > 0 ? (
            <div className="mb-2">
              <label className="label" htmlFor="address-select">
                Saved addresses
              </label>
              <select id="address-select" className="select" value={addressId} onChange={(e) => chooseAddress(e.target.value)}>
                {addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label || "Address"} — {a.line1}, {a.city} ({a.region}){a.isDefault ? " · Default" : ""}
                  </option>
                ))}
                <option value="">+ Use a new address</option>
              </select>
            </div>
          ) : null}

          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="co-name">
                {isDelivery ? "Recipient full name" : "Collector full name"} *
              </label>
              <input id="co-name" className="input" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} required />
              {fieldErrors.fullName ? <span className="field-error">{fieldErrors.fullName}</span> : null}
            </div>
            <div className="field">
              <label className="label" htmlFor="co-phone">
                Phone number *
              </label>
              <input id="co-phone" className="input" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="e.g. 024 000 0000" required />
              {fieldErrors.phone ? <span className="field-error">{fieldErrors.phone}</span> : null}
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label className="label" htmlFor="co-email">
                Email address {isDelivery ? "*" : "(optional)"}
              </label>
              <input id="co-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} readOnly={Boolean(customer)} placeholder="you@example.com" required={isDelivery} />
              {customer ? <span className="hint">Order receipts and updates are sent to your account email.</span> : <span className="hint">We&apos;ll send your receipt and delivery updates here.</span>}
              {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
            </div>
          </div>

          {isDelivery ? (
            <>
              <div className="form-grid mt-2">
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label className="label" htmlFor="co-line1">
                    Street address *
                  </label>
                  <input id="co-line1" className="input" autoComplete="address-line1" value={line1} onChange={(e) => setLine1(e.target.value)} maxLength={200} placeholder="House / street / landmark" required />
                  {fieldErrors.line1 ? <span className="field-error">{fieldErrors.line1}</span> : null}
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label className="label" htmlFor="co-line2">
                    Apartment, suite, landmark (optional)
                  </label>
                  <input id="co-line2" className="input" autoComplete="address-line2" value={line2} onChange={(e) => setLine2(e.target.value)} maxLength={200} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="co-city">
                    City / town *
                  </label>
                  <input id="co-city" className="input" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} required />
                  {fieldErrors.city ? <span className="field-error">{fieldErrors.city}</span> : null}
                </div>
                <div className="field">
                  <label className="label" htmlFor="co-region">
                    Region *
                  </label>
                  <select id="co-region" className="select" value={region} onChange={(e) => setRegion(e.target.value)}>
                    {GHANA_REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <span className="hint">
                    {regionSurcharge > 0
                      ? `Delivery to ${region}: standard fee + ${formatMoney(regionSurcharge)} regional delivery.`
                      : `Delivery to ${region}: standard delivery rate.`}
                  </span>
                  {fieldErrors.region ? <span className="field-error">{fieldErrors.region}</span> : null}
                </div>
                <div className="field">
                  <label className="label" htmlFor="co-country">
                    Country
                  </label>
                  <input id="co-country" className="input" autoComplete="country-name" value={country} onChange={(e) => setCountry(e.target.value)} maxLength={80} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="co-postal">
                    Postal code (optional)
                  </label>
                  <input id="co-postal" className="input" autoComplete="postal-code" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} maxLength={30} />
                </div>
              </div>
              {customer ? (
                <label className="check mt-2">
                  <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} /> <span>Save this address to my account for next time</span>
                </label>
              ) : null}
            </>
          ) : null}

          <div className="field mt-2">
            <label className="label" htmlFor="co-note">
              Order note (optional)
            </label>
            <textarea id="co-note" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Delivery instructions or a note for the vendor" />
          </div>

          {!customer ? (
            <div className="mt-3" style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
              <label className="check">
                <input type="checkbox" checked={createAccount} onChange={(e) => setCreateAccount(e.target.checked)} /> <span>Create an ORVA account to track orders and save your details</span>
              </label>
              {createAccount ? (
                <div className="field mt-2" style={{ maxWidth: 420 }}>
                  <label className="label" htmlFor="co-pw">
                    Choose a password *
                  </label>
                  <div className="input-group">
                    <input id="co-pw" className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPw((s) => !s)}>
                      {showPw ? "Hide" : "Show"}
                    </button>
                  </div>
                  <span className="hint">At least 8 characters, with letters and numbers. You can verify your email later from your account.</span>
                  {password && pwProblem ? <span className="field-error">{pwProblem}</span> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <div className="flex between items-center wrap gap-2">
          <Link href="/cart" className="btn-link small">
            ← Back to bag
          </Link>
          <span className="muted small">Your details are only used to fulfil this order.</span>
        </div>
      </div>

      {/* ------------------------------------------------------------ summary --- */}
      <aside className="card summary-card">
        <h2 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500 }}>
          Your order
        </h2>
        <div className="order-items-mini mt-2">
          {cart.items.map((it) => (
            <div key={it.id} className="flex gap-2 items-center" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8, flex: "0 0 48px" }} />
              <div className="grow">
                <strong className="small" style={{ display: "block" }}>{it.name}</strong>
                <span className="muted tiny">
                  {it.variantLabel ? `${it.variantLabel} · ` : ""}Qty {it.quantity}
                </span>
              </div>
              <span className="small nowrap">{formatMoney(it.lineTotalMinor)}</span>
            </div>
          ))}
        </div>
        <div className="mt-2">
          <div className="summary-row">
            <span>Subtotal ({cart.itemCount} item{cart.itemCount === 1 ? "" : "s"})</span>
            <span className="strong">{formatMoney(cart.subtotalMinor)}</span>
          </div>
          <div className="summary-row" style={{ alignItems: "flex-start" }}>
            <span>
              Delivery{isDelivery ? ` · ${region}` : ""}
              {isDelivery && regionSurcharge > 0 ? (
                <span className="summary-sub">
                  {standardDelivery > 0 ? `Standard ${formatMoney(standardDelivery)} + ` : "Standard fee waived · "}
                  {formatMoney(regionSurcharge)} regional delivery
                </span>
              ) : null}
            </span>
            <span>{!isDelivery ? "Pickup — free" : deliveryFee === 0 ? "Free" : formatMoney(deliveryFee)}</span>
          </div>
          {cart.taxMinor > 0 ? (
            <div className="summary-row">
              <span>Tax</span>
              <span>{formatMoney(cart.taxMinor)}</span>
            </div>
          ) : null}
          <div className="summary-row total">
            <span>Total due</span>
            <span>{formatMoney(total)}</span>
          </div>
        </div>
        {isDelivery && cart.freeDeliveryThresholdMinor > 0 && cart.freeDeliveryRemainingMinor > 0 ? (
          <p className="notice mt-2 small">
            Add <strong>{formatMoney(cart.freeDeliveryRemainingMinor)}</strong> more to your bag to qualify for free standard delivery (regional surcharges outside Greater Accra still apply).
          </p>
        ) : null}
        <button type="submit" className="btn btn-block mt-3" disabled={busy || cart.hasUnavailable || cart.items.length === 0}>
          {busy ? "Placing order…" : `Place order & pay ${formatMoney(total)}`}
        </button>
        <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
          You&apos;ll be taken to Paystack&apos;s secure checkout to pay by card, mobile money or bank. Your order is only confirmed as paid once payment is verified on our server.
        </p>
        <p className="muted tiny mt-1">
          By placing this order you agree to our <Link href="/policies/terms">Terms</Link>, <Link href="/policies/privacy">Privacy Policy</Link> and <Link href="/policies/returns">Returns Policy</Link>.
        </p>
      </aside>
    </form>
  );
}
