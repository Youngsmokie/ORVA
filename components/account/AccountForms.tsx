"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, GHANA_REGIONS, passwordProblem } from "@/lib/shared";
import { useToast } from "@/components/Providers";
import { useCart } from "@/components/Providers";
import { IconTrash } from "@/components/Icons";

export type Address = {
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

const EMPTY = { label: "Home", fullName: "", phone: "", line1: "", line2: "", city: "", region: "Greater Accra", country: "Ghana", postalCode: "", isDefault: false };

/* ----------------------------------------------------------- addresses --- */
export function AddressManager({ initial }: { initial: Address[] }) {
  const toast = useToast();
  const [addresses, setAddresses] = useState(initial);
  const [form, setForm] = useState<typeof EMPTY & { id?: string }>(EMPTY);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function edit(a: Address) {
    setForm({ ...a, id: a.id });
    setOpen(true);
    setError(null);
  }
  function add() {
    setForm({ ...EMPTY, fullName: "", isDefault: addresses.length === 0 });
    setOpen(true);
    setError(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ addresses: Address[]; message: string }>("/api/account", { method: "PATCH", json: { action: "address", ...form } });
      setAddresses(res.addresses);
      setOpen(false);
      toast(res.message, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this address.");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "address_default" | "address_delete", id: string, okMsg: string) {
    setBusy(true);
    try {
      const res = await api<{ addresses: Address[]; message: string }>("/api/account", { method: "PATCH", json: { action, id } });
      setAddresses(res.addresses);
      toast(res.message || okMsg, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update addresses.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex between items-center wrap gap-2 mb-2">
        <p className="muted small" style={{ margin: 0 }}>
          Save delivery addresses for faster checkout. Your default address is pre-selected.
        </p>
        <button type="button" className="btn btn-sm" onClick={add}>
          + Add address
        </button>
      </div>

      {open ? (
        <form onSubmit={save} className="panel card-pad mb-2">
          <h3 className="serif" style={{ fontSize: "1.4rem", fontWeight: 500, marginTop: 0 }}>
            {form.id ? "Edit address" : "New address"}
          </h3>
          {error ? (
            <div className="notice danger mb-2" role="alert">
              {error}
            </div>
          ) : null}
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="ad-label">
                Label
              </label>
              <input id="ad-label" className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Home, Office…" maxLength={40} />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-name">
                Full name *
              </label>
              <input id="ad-name" className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} maxLength={120} required />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-phone">
                Phone number *
              </label>
              <input id="ad-phone" className="input" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={30} required />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-line1">
                Street address *
              </label>
              <input id="ad-line1" className="input" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} maxLength={200} required />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-line2">
                Apartment / landmark (optional)
              </label>
              <input id="ad-line2" className="input" value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} maxLength={200} />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-city">
                City / town *
              </label>
              <input id="ad-city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} maxLength={100} required />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-region">
                Region *
              </label>
              <select id="ad-region" className="select" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
                {GHANA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-country">
                Country
              </label>
              <input id="ad-country" className="input" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} maxLength={80} />
            </div>
            <div className="field">
              <label className="label" htmlFor="ad-postal">
                Postal code (optional)
              </label>
              <input id="ad-postal" className="input" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} maxLength={30} />
            </div>
          </div>
          <label className="check mb-2">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} /> <span>Use as my default delivery address</span>
          </label>
          <div className="flex gap-2 wrap">
            <button type="submit" className="btn btn-sm" disabled={busy}>
              {busy ? "Saving…" : form.id ? "Save changes" : "Save address"}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {addresses.length === 0 && !open ? (
        <div className="empty-state">
          <h3>No saved addresses yet</h3>
          <p>Add a delivery address to speed through checkout next time.</p>
          <button type="button" className="btn btn-sm" onClick={add}>
            Add your first address
          </button>
        </div>
      ) : (
        <div className="stack">
          {addresses.map((a) => (
            <div key={a.id} className="panel card-pad" style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
              <div className="grow" style={{ minWidth: 200 }}>
                <div className="flex items-center gap-2 wrap">
                  <strong>{a.label || "Address"}</strong>
                  {a.isDefault ? <span className="badge badge-navy">Default</span> : null}
                </div>
                <p className="small" style={{ margin: "6px 0 2px" }}>
                  {a.fullName} · {a.phone}
                </p>
                <p className="muted small" style={{ margin: 0 }}>
                  {a.line1}
                  {a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.region}
                  {a.postalCode ? ` ${a.postalCode}` : ""}, {a.country}
                </p>
              </div>
              <div className="flex gap-1 wrap">
                {!a.isDefault ? (
                  <button type="button" className="btn-link small" onClick={() => act("address_default", a.id, "Default address updated.")} disabled={busy}>
                    Set default
                  </button>
                ) : null}
                <button type="button" className="btn-link small" onClick={() => edit(a)} disabled={busy}>
                  Edit
                </button>
                <button type="button" className="btn-link small" style={{ color: "var(--danger)" }} onClick={() => act("address_delete", a.id, "Address removed.")} disabled={busy}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------- wishlist --- */
type WishItem = { productId: string; name: string; slug: string; priceMinor: number; imageUrl: string | null; categoryName: string; vendorName: string | null; inStock: boolean };

export function WishlistClient({ initial }: { initial: WishItem[] }) {
  const toast = useToast();
  const { bump } = useCart();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(w: WishItem) {
    setBusy(w.productId);
    try {
      await api("/api/wishlist", { method: "POST", json: { productId: w.productId } });
      setItems((list) => list.filter((x) => x.productId !== w.productId));
      toast(`${w.name} removed from your wishlist.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not remove this item.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function moveToBag(w: WishItem) {
    setBusy(w.productId);
    try {
      await api("/api/cart", { method: "POST", json: { productId: w.productId, quantity: 1 } });
      bump();
      toast(`${w.name} added to your bag.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add this item — it may require choosing an option first.", "error");
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <h3>Your wishlist is empty</h3>
        <p>Tap the heart on any product to save it here for later.</p>
        <Link href="/shop" className="btn btn-sm">
          Discover products <span className="arrow">→</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="product-grid">
      {items.map((w) => (
        <article key={w.productId} className="pcard">
          <Link href={`/product/${w.slug}`} className="pcard-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={w.imageUrl || "/images/placeholder.svg"} alt={w.name} loading="lazy" />
            {!w.inStock ? <span className="pcard-flag">Unavailable</span> : null}
          </Link>
          <div className="pcard-body">
            <span className="pcard-vendor">{w.vendorName || "ORVA"}</span>
            <Link href={`/product/${w.slug}`} className="pcard-name">
              {w.name}
            </Link>
            <div className="pcard-price">
              <span className="price">{formatMoney(w.priceMinor)}</span>
            </div>
            <div className="flex gap-2 mt-2 wrap">
              <button type="button" className="btn btn-sm" onClick={() => moveToBag(w)} disabled={busy === w.productId || !w.inStock}>
                {w.inStock ? "Add to bag" : "Out of stock"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(w)} disabled={busy === w.productId} aria-label={`Remove ${w.name} from wishlist`}>
                <IconTrash size={16} />
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- profile --- */
export function ProfileForms({ initial }: { initial: { firstName: string; lastName: string; email: string; phone: string; emailVerified: boolean } }) {
  const toast = useToast();
  const [p, setP] = useState(initial);
  const [busyP, setBusyP] = useState(false);
  const [errP, setErrP] = useState<string | null>(null);
  const [msgP, setMsgP] = useState<string | null>(null);
  const [cur, setCur] = useState("");
  const [nw, setNw] = useState("");
  const [cf, setCf] = useState("");
  const [busyPw, setBusyPw] = useState(false);
  const [errPw, setErrPw] = useState<string | null>(null);
  const pwProblem = nw ? passwordProblem(nw) : null;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrP(null);
    setMsgP(null);
    setBusyP(true);
    try {
      const res = await api<{ emailChanged?: boolean; message: string }>("/api/account", { method: "PATCH", json: { action: "profile", ...p } });
      setMsgP(res.message);
      toast(res.message, "success");
    } catch (err) {
      setErrP(err instanceof Error ? err.message : "Could not update your profile.");
    } finally {
      setBusyP(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setErrPw(null);
    if (pwProblem) return setErrPw(pwProblem);
    if (nw !== cf) return setErrPw("The new passwords do not match.");
    setBusyPw(true);
    try {
      const res = await api<{ message: string }>("/api/account", { method: "PATCH", json: { action: "password", currentPassword: cur, newPassword: nw } });
      toast(res.message || "Password updated.", "success");
      setCur("");
      setNw("");
      setCf("");
    } catch (err) {
      setErrPw(err instanceof Error ? err.message : "Could not change your password.");
    } finally {
      setBusyPw(false);
    }
  }

  return (
    <div className="stack">
      <form onSubmit={saveProfile} className="panel card-pad" noValidate>
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
            Personal details
          </h2>
          {p.emailVerified ? <span className="badge badge-success">Email verified</span> : <span className="badge badge-warn">Email not verified</span>}
        </div>
        {!p.emailVerified ? (
          <p className="notice warn small mb-2">
            Please verify your email address. If you don&apos;t have the link, open{" "}
            <Link href="/verify-email" style={{ textDecoration: "underline" }}>
              the verification page
            </Link>{" "}
            to request a new one.
          </p>
        ) : null}
        {errP ? (
          <div className="notice danger mb-2" role="alert">
            {errP}
          </div>
        ) : null}
        {msgP ? <div className="notice success mb-2">{msgP}</div> : null}
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="pf-first">
              First name
            </label>
            <input id="pf-first" className="input" value={p.firstName} onChange={(e) => setP({ ...p, firstName: e.target.value })} autoComplete="given-name" maxLength={80} required />
          </div>
          <div className="field">
            <label className="label" htmlFor="pf-last">
              Last name
            </label>
            <input id="pf-last" className="input" value={p.lastName} onChange={(e) => setP({ ...p, lastName: e.target.value })} autoComplete="family-name" maxLength={80} required />
          </div>
          <div className="field">
            <label className="label" htmlFor="pf-email">
              Email address
            </label>
            <input id="pf-email" className="input" type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} autoComplete="email" maxLength={160} required />
            <span className="hint">Changing your email requires re-verification.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="pf-phone">
              Phone number
            </label>
            <input id="pf-phone" className="input" type="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} autoComplete="tel" maxLength={30} />
          </div>
        </div>
        <button type="submit" className="btn btn-sm" disabled={busyP}>
          {busyP ? "Saving…" : "Save profile"}
        </button>
      </form>

      <form onSubmit={savePassword} className="panel card-pad" noValidate>
        <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
          Change password
        </h2>
        {errPw ? (
          <div className="notice danger mb-2" role="alert">
            {errPw}
          </div>
        ) : null}
        <div className="field">
          <label className="label" htmlFor="pw-cur">
            Current password
          </label>
          <input id="pw-cur" className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" maxLength={128} required />
        </div>
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="pw-new">
              New password
            </label>
            <input id="pw-new" className="input" type="password" value={nw} onChange={(e) => setNw(e.target.value)} autoComplete="new-password" maxLength={128} required />
            <span className="hint">At least 8 characters, with letters and numbers.</span>
            {pwProblem ? <span className="field-error">{pwProblem}</span> : null}
          </div>
          <div className="field">
            <label className="label" htmlFor="pw-cf">
              Confirm new password
            </label>
            <input id="pw-cf" className="input" type="password" value={cf} onChange={(e) => setCf(e.target.value)} autoComplete="new-password" maxLength={128} required />
            {cf && cf !== nw ? <span className="field-error">The passwords do not match.</span> : null}
          </div>
        </div>
        <button type="submit" className="btn btn-sm btn-outline" disabled={busyPw}>
          {busyPw ? "Updating…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
