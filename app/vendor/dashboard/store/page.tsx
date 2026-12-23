"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, uploadFile } from "@/lib/client";
import { BUSINESS_CATEGORIES, GHANA_REGIONS, passwordProblem, formatDate } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Me = {
  vendor: {
    ownerName: string;
    businessName: string;
    email: string;
    phone: string;
    description: string;
    businessCategory: string;
    location: string;
    city: string;
    region: string;
    businessRegNo: string;
    tin: string;
    website: string;
    status: string;
    settlementBankName: string;
    settlementAccountNumber: string;
    settlementAccountName: string;
    commissionRate: number | null;
    slug: string;
    logoUrl: string | null;
    emailVerified?: boolean;
  };
  subaccount: any;
};
type Doc = { id: string; kind: string; fileName: string; storagePath: string; mimeType: string | null; sizeBytes: number; createdAt: string };

export default function VendorStorePage() {
  const toast = useToast();
  const [me, setMe] = useState<Me | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ ownerName: "", businessName: "", phone: "", description: "", businessCategory: BUSINESS_CATEGORIES[0], location: "", city: "", region: GHANA_REGIONS[0], businessRegNo: "", tin: "", website: "", settlementBankName: "", settlementAccountNumber: "", settlementAccountName: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [docBusy, setDocBusy] = useState(false);
  const [docKind, setDocKind] = useState("business_registration");
  // email
  const [newEmail, setNewEmail] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailDevUrl, setEmailDevUrl] = useState<string | null>(null);
  // password
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const pwProblem = newPw ? passwordProblem(newPw) : null;
  const [subBusy, setSubBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [m, d] = await Promise.all([api<Me>("/api/vendor"), api<{ documents: Doc[] }>("/api/vendor/documents")]);
      setMe(m);
      setDocs(d.documents);
      const v = m.vendor;
      setF({
        ownerName: v.ownerName || "",
        businessName: v.businessName || "",
        phone: v.phone || "",
        description: v.description || "",
        businessCategory: v.businessCategory || BUSINESS_CATEGORIES[0],
        location: v.location || "",
        city: v.city || "",
        region: v.region || GHANA_REGIONS[0],
        businessRegNo: v.businessRegNo || "",
        tin: v.tin || "",
        website: v.website || "",
        settlementBankName: v.settlementBankName || "",
        settlementAccountNumber: v.settlementAccountNumber || "",
        settlementAccountName: v.settlementAccountName || "",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your store profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setSavingProfile(true);
    try {
      const res = await api<{ message: string }>("/api/vendor", { method: "POST", json: { action: "profile", ...f } });
      toast(res.message || "Profile saved.", "success");
      await load();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function uploadLogo(file: File | null) {
    if (!file) return;
    setLogoBusy(true);
    try {
      const up = await uploadFile(file, "vendors", "image");
      const res = await api<{ message: string; logoUrl: string }>("/api/vendor/store", { method: "PATCH", json: { logoUrl: up.url } });
      setMe((m) => (m ? { ...m, vendor: { ...m.vendor, logoUrl: res.logoUrl } } : m));
      toast(res.message || "Storefront logo updated.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not upload your logo.", "error");
    } finally {
      setLogoBusy(false);
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    try {
      await api("/api/vendor/store", { method: "PATCH", json: { logoUrl: null } });
      setMe((m) => (m ? { ...m, vendor: { ...m.vendor, logoUrl: null } } : m));
      toast("Storefront logo removed.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not remove your logo.", "error");
    } finally {
      setLogoBusy(false);
    }
  }

  async function uploadDoc(file: File | null) {
    if (!file) return;
    setDocBusy(true);
    try {
      const up = await uploadFile(file, "documents", "document");
      const res = await api<{ message: string }>("/api/vendor/documents", {
        method: "POST",
        json: { fileName: up.fileName || file.name, storagePath: up.storagePath, mimeType: up.mime, sizeBytes: up.size, kind: docKind },
      });
      toast(res.message || "Document uploaded for review.", "success");
      const d = await api<{ documents: Doc[] }>("/api/vendor/documents");
      setDocs(d.documents);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not upload that document.", "error");
    } finally {
      setDocBusy(false);
    }
  }

  async function changeEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailDevUrl(null);
    setEmailBusy(true);
    try {
      const res = await api<{ message: string; devVerifyUrl?: string }>("/api/vendor", { method: "POST", json: { action: "email", email: newEmail } });
      toast(res.message, "success");
      if (res.devVerifyUrl) setEmailDevUrl(res.devVerifyUrl);
      setNewEmail("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update your email.", "error");
    } finally {
      setEmailBusy(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwErr(null);
    if (pwProblem) return setPwErr(pwProblem);
    setPwBusy(true);
    try {
      const res = await api<{ message: string }>("/api/vendor", { method: "POST", json: { action: "password", currentPassword: curPw, newPassword: newPw } });
      toast(res.message || "Password updated.", "success");
      setCurPw("");
      setNewPw("");
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : "Could not change your password.");
    } finally {
      setPwBusy(false);
    }
  }

  async function setupSubaccount() {
    setSubBusy(true);
    try {
      const res = await api<{ message: string }>("/api/vendor/subaccount", { method: "POST", json: {} });
      toast(res.message, "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not set up your payout account.", "error");
    } finally {
      setSubBusy(false);
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading store settings…</div>;
  if (error || !me) {
    return (
      <div className="error-block">
        {error || "Could not load your store."}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }
  const v = me.vendor;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Your store</span>
          <h1 className="serif">Store &amp; profile.</h1>
          <p className="muted small">This information powers your public storefront, order updates and payout setup.</p>
        </div>
        {v.status === "approved" ? (
          <Link href={`/vendors/${v.slug}`} className="btn btn-outline btn-sm" target="_blank">
            View public storefront ↗
          </Link>
        ) : null}
      </div>

      {v.status !== "approved" ? (
        <div className="notice warn mb-2 small">
          Your account status is <strong style={{ textTransform: "capitalize" }}>{v.status.replace("_", " ")}</strong>. You can still complete your profile and upload documents — selling tools unlock once approved.
        </div>
      ) : null}

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Storefront logo
            </h2>
            <div className="flex items-center gap-3 wrap">
              <span className="vendor-avatar" style={{ width: 78, height: 78, background: "var(--cream)", fontSize: "2rem" }}>
                {v.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.logoUrl} alt="Current storefront logo" />
                ) : (
                  v.businessName.slice(0, 1)
                )}
              </span>
              <div>
                <div className="flex gap-2 wrap">
                  <label className="btn btn-outline btn-sm" style={{ cursor: "pointer" }}>
                    {logoBusy ? "Uploading…" : v.logoUrl ? "Replace logo" : "Upload logo"}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden disabled={logoBusy} onChange={(e) => { uploadLogo(e.target.files?.[0] || null); e.currentTarget.value = ""; }} />
                  </label>
                  {v.logoUrl ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={removeLogo} disabled={logoBusy}>
                      Remove
                    </button>
                  ) : null}
                </div>
                <p className="muted tiny" style={{ margin: "6px 0 0" }}>Square images work best. JPG, PNG, WEBP, GIF or AVIF, max 5MB.</p>
              </div>
            </div>
          </section>

          <form onSubmit={saveProfile} className="panel card-pad mb-2" noValidate>
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Business profile
            </h2>
            {profileError ? (
              <div className="notice danger mb-2" role="alert">
                {profileError}
              </div>
            ) : null}
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="vs-owner">
                  Owner / contact name
                </label>
                <input id="vs-owner" className="input" value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} maxLength={120} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-biz">
                  Business / store name
                </label>
                <input id="vs-biz" className="input" value={f.businessName} onChange={(e) => setF({ ...f, businessName: e.target.value })} maxLength={120} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-phone">
                  Phone number
                </label>
                <input id="vs-phone" className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} maxLength={30} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-cat">
                  Main category
                </label>
                <select id="vs-cat" className="select" value={f.businessCategory} onChange={(e) => setF({ ...f, businessCategory: e.target.value })}>
                  {BUSINESS_CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="vs-desc">
                Store description
              </label>
              <textarea id="vs-desc" className="input" rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={1200} />
              <span className="hint">Shown on your public storefront. {f.description.length}/1200</span>
            </div>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="vs-city">
                  City / town
                </label>
                <input id="vs-city" className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} maxLength={100} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-region">
                  Region
                </label>
                <select id="vs-region" className="select" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>
                  {GHANA_REGIONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-loc">
                  Location shown to shoppers
                </label>
                <input id="vs-loc" className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} maxLength={120} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-web">
                  Website / Instagram
                </label>
                <input id="vs-web" className="input" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} maxLength={200} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-regno">
                  Business registration no.
                </label>
                <input id="vs-regno" className="input" value={f.businessRegNo} onChange={(e) => setF({ ...f, businessRegNo: e.target.value })} maxLength={60} />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-tin">
                  TIN
                </label>
                <input id="vs-tin" className="input" value={f.tin} onChange={(e) => setF({ ...f, tin: e.target.value })} maxLength={60} />
              </div>
            </div>

            <h3 className="serif" style={{ fontSize: "1.4rem", fontWeight: 500, margin: "18px 0 4px" }}>
              Settlement account
            </h3>
            <p className="muted small">Your share of each paid order is settled to this account via Paystack. Changing these details requires re-verification before your next payout.</p>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="vs-bank">
                  Bank name
                </label>
                <input id="vs-bank" className="input" value={f.settlementBankName} onChange={(e) => setF({ ...f, settlementBankName: e.target.value })} maxLength={120} placeholder="e.g. GCB Bank" />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-acct">
                  Account number
                </label>
                <input id="vs-acct" className="input" inputMode="numeric" value={f.settlementAccountNumber} onChange={(e) => setF({ ...f, settlementAccountNumber: e.target.value.replace(/\s/g, "") })} maxLength={40} />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label className="label" htmlFor="vs-acctname">
                  Account name
                </label>
                <input id="vs-acctname" className="input" value={f.settlementAccountName} onChange={(e) => setF({ ...f, settlementAccountName: e.target.value })} maxLength={120} />
              </div>
            </div>
            <button type="submit" className="btn" disabled={savingProfile}>
              {savingProfile ? "Saving profile…" : "Save profile"}
            </button>
          </form>

          <section className="panel card-pad">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Documents for verification
            </h2>
            <p className="muted small">Upload business registration certificates, IDs or other supporting documents (PDF or images, max 10MB). Documents are private and only visible to ORVA reviewers.</p>
            <div className="flex items-end gap-2 wrap">
              <div className="field" style={{ margin: 0, minWidth: 200 }}>
                <label className="label" htmlFor="vd-kind">
                  Document type
                </label>
                <select id="vd-kind" className="select" value={docKind} onChange={(e) => setDocKind(e.target.value)}>
                  <option value="business_registration">Business registration</option>
                  <option value="id">Owner ID</option>
                  <option value="tax">Tax / TIN certificate</option>
                  <option value="bank">Bank statement / proof of account</option>
                  <option value="other">Other supporting document</option>
                </select>
              </div>
              <label className="btn btn-outline btn-sm" style={{ cursor: "pointer" }}>
                {docBusy ? "Uploading…" : "Upload document"}
                <input type="file" accept="application/pdf,image/*" hidden disabled={docBusy} onChange={(e) => { uploadDoc(e.target.files?.[0] || null); e.currentTarget.value = ""; }} />
              </label>
            </div>
            {docs.length > 0 ? (
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Type</th>
                      <th>Uploaded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((d) => (
                      <tr key={d.id}>
                        <td className="small">{d.fileName}</td>
                        <td className="small">{d.kind.replace(/_/g, " ")}</td>
                        <td className="small muted">{formatDate(d.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted small mt-2" style={{ marginBottom: 0 }}>No documents uploaded yet.</p>
            )}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Account &amp; payouts
            </h2>
            <p className="small" style={{ marginTop: 0 }}>
              <strong>Commission rate:</strong> {v.commissionRate !== null ? `${v.commissionRate}%` : "ORVA standard marketplace rate"}
            </p>
            {me.subaccount ? (
              <>
                <p className="small" style={{ wordBreak: "break-all" }}>
                  <strong>Paystack subaccount:</strong> {me.subaccount.code}
                  <br />
                  <strong>Status:</strong> {me.subaccount.isMock ? "Mock mode (no real payouts)" : `${me.subaccount.status || "pending"}${me.subaccount.isVerified ? " · verified" : ""}`}
                </p>
                <button type="button" className="btn btn-outline btn-sm btn-block" onClick={setupSubaccount} disabled={subBusy}>
                  {subBusy ? "Checking…" : "Refresh payout account"}
                </button>
              </>
            ) : (
              <>
                <p className="muted small">
                  {v.status === "approved"
                    ? "Save your settlement bank details above, then create your payout account so Paystack can split payments to you."
                    : "Your Paystack payout account will be created once ORVA approves your store."}
                </p>
                <button type="button" className="btn btn-outline btn-sm btn-block" onClick={setupSubaccount} disabled={subBusy || v.status !== "approved"}>
                  {subBusy ? "Setting up…" : "Set up payout account"}
                </button>
              </>
            )}
          </section>

          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Email address
            </h2>
            <p className="small" style={{ margin: "0 0 8px" }}>
              {v.email} {v.emailVerified ? <span className="badge badge-success">Verified</span> : <span className="badge badge-warn">Unverified</span>}
            </p>
            {!v.emailVerified ? (
              <Link href="/vendor/verify-email" className="btn btn-outline btn-sm btn-block mb-2">
                Verify current email
              </Link>
            ) : null}
            <form onSubmit={changeEmail}>
              <div className="field">
                <label className="label" htmlFor="vs-email">
                  Change business email
                </label>
                <input id="vs-email" className="input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} maxLength={160} placeholder="new@business.com" required />
              </div>
              <button type="submit" className="btn btn-outline btn-sm btn-block" disabled={emailBusy}>
                {emailBusy ? "Updating…" : "Update email"}
              </button>
            </form>
            {emailDevUrl ? (
              <p className="notice warn tiny mt-2" style={{ marginBottom: 0 }}>
                Email delivery isn&apos;t configured:{" "}
                <Link href={emailDevUrl} style={{ textDecoration: "underline", wordBreak: "break-all" }}>
                  verify your new email
                </Link>
              </p>
            ) : null}
          </section>

          <section className="card summary-card">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Change password
            </h2>
            <form onSubmit={changePassword} noValidate>
              {pwErr ? (
                <div className="notice danger small mb-2" role="alert">
                  {pwErr}
                </div>
              ) : null}
              <div className="field">
                <label className="label" htmlFor="vs-curpw">
                  Current password
                </label>
                <input id="vs-curpw" className="input" type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} autoComplete="current-password" maxLength={128} required />
              </div>
              <div className="field">
                <label className="label" htmlFor="vs-newpw">
                  New password
                </label>
                <input id="vs-newpw" className="input" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" maxLength={128} required />
                <span className="hint">At least 8 characters, with letters and numbers.</span>
                {pwProblem ? <span className="field-error">{pwProblem}</span> : null}
              </div>
              <button type="submit" className="btn btn-outline btn-sm btn-block" disabled={pwBusy}>
                {pwBusy ? "Updating…" : "Update password"}
              </button>
            </form>
          </section>
        </aside>
      </div>
    </>
  );
}
