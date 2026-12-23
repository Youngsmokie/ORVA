"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { BUSINESS_CATEGORIES, GHANA_REGIONS, passwordProblem } from "@/lib/shared";
import { IconCheck, IconClose } from "@/components/Icons";

function FieldError({ msg }: { msg?: string | null }) {
  return msg ? <span className="field-error">{msg}</span> : null;
}

/* -------------------------------------------------------------- apply --- */
export function VendorApplyForm() {
  const router = useRouter();
  const [f, setF] = useState({
    ownerName: "",
    businessName: "",
    email: "",
    phone: "",
    password: "",
    description: "",
    businessCategory: BUSINESS_CATEGORIES[0],
    location: "",
    city: "",
    region: GHANA_REGIONS[0],
    businessRegNo: "",
    tin: "",
    website: "",
    settlementBankName: "",
    settlementAccountNumber: "",
    settlementAccountName: "",
  });
  const [agree, setAgree] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"about" | "owner">("about");
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const pwProblem = f.password ? passwordProblem(f.password) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pwProblem) return setError(pwProblem);
    if (!agree) return setError("Please confirm the information is accurate and accept the vendor terms.");
    setBusy(true);
    try {
      const res = await api<{ message: string; devVerifyUrl?: string }>("/api/vendor", { method: "POST", json: { action: "apply", ...f } });
      router.push(`/vendor/dashboard?applied=1${res.devVerifyUrl ? `&verify=${encodeURIComponent(res.devVerifyUrl)}` : ""}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your application.");
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    { id: "about", n: 1, label: "Your business" },
    { id: "owner", n: 2, label: "Contact & settlement" },
  ] as const;

  return (
    <form onSubmit={submit} className="panel card-pad" noValidate>
      <div className="stepper mb-3">
        {steps.map((s) => (
          <button key={s.id} type="button" className={`step ${step === s.id ? "active" : ""}`} onClick={() => setStep(s.id)} aria-current={step === s.id ? "step" : undefined}>
            <span>{s.n}</span> {s.label}
          </button>
        ))}
      </div>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}

      {step === "about" ? (
        <>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="va-biz">
                Business / store name *
              </label>
              <input id="va-biz" className="input" value={f.businessName} onChange={(e) => set("businessName", e.target.value)} maxLength={120} placeholder="e.g. Sankofa Home Studio" required />
            </div>
            <div className="field">
              <label className="label" htmlFor="va-cat">
                Main category *
              </label>
              <select id="va-cat" className="input" value={f.businessCategory} onChange={(e) => set("businessCategory", e.target.value)}>
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="va-desc">
              Tell shoppers about your store *
            </label>
            <textarea id="va-desc" className="input" rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={1200} placeholder="What do you make or sell? What makes your products special?" required />
            <span className="hint">This appears on your public vendor storefront. {f.description.length}/1200</span>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="va-city">
                City / town *
              </label>
              <input id="va-city" className="input" value={f.city} onChange={(e) => set("city", e.target.value)} maxLength={100} placeholder="e.g. Accra" required />
            </div>
            <div className="field">
              <label className="label" htmlFor="va-region">
                Region *
              </label>
              <select id="va-region" className="input" value={f.region} onChange={(e) => set("region", e.target.value)}>
                {GHANA_REGIONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="va-loc">
              Where are you located? *
            </label>
            <input id="va-loc" className="input" value={f.location} onChange={(e) => set("location", e.target.value)} maxLength={120} placeholder="e.g. Osu, Accra" required />
          </div>
          <div className="panel card-pad" style={{ boxShadow: "none", background: "var(--cream)", marginBottom: 16 }}>
            <strong className="small" style={{ display: "block", marginBottom: 8 }}>
              Business registration (optional)
            </strong>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="va-regno">
                  Business registration number
                </label>
                <input id="va-regno" className="input" value={f.businessRegNo} onChange={(e) => set("businessRegNo", e.target.value)} maxLength={60} />
              </div>
              <div className="field">
                <label className="label" htmlFor="va-tin">
                  TIN
                </label>
                <input id="va-tin" className="input" value={f.tin} onChange={(e) => set("tin", e.target.value)} maxLength={60} />
              </div>
            </div>
            <p className="muted tiny" style={{ margin: 0 }}>
              Registered businesses can add supporting documents from the vendor dashboard after submitting.
            </p>
          </div>
          <button type="button" className="btn" onClick={() => setStep("owner")}>
            Continue to contact details <span className="arrow">→</span>
          </button>
        </>
      ) : (
        <>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="va-owner">
                Owner / contact name *
              </label>
              <input id="va-owner" className="input" value={f.ownerName} onChange={(e) => set("ownerName", e.target.value)} maxLength={120} autoComplete="name" required />
            </div>
            <div className="field">
              <label className="label" htmlFor="va-phone">
                Phone number *
              </label>
              <input id="va-phone" className="input" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} maxLength={30} autoComplete="tel" placeholder="e.g. 024 000 0000" required />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="va-email">
                Business email *
              </label>
              <input id="va-email" className="input" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} maxLength={160} autoComplete="email" placeholder="you@business.com" required />
              <span className="hint">You&apos;ll use this to sign in to your vendor dashboard.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="va-site">
                Website / Instagram (optional)
              </label>
              <input id="va-site" className="input" value={f.website} onChange={(e) => set("website", e.target.value)} maxLength={200} placeholder="https://… or @yourstore" />
            </div>
          </div>
          <div className="field" style={{ maxWidth: 420 }}>
            <label className="label" htmlFor="va-pw">
              Create a password *
            </label>
            <div className="input-group">
              <input id="va-pw" className="input" type={showPw ? "text" : "password"} value={f.password} onChange={(e) => set("password", e.target.value)} maxLength={128} autoComplete="new-password" required />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPw((s) => !s)}>
                {showPw ? "Hide" : "Show"}
              </button>
            </div>
            <span className="hint">At least 8 characters, with letters and numbers.</span>
            <FieldError msg={pwProblem} />
          </div>

          <div className="panel card-pad" style={{ boxShadow: "none", background: "var(--cream)", marginBottom: 16 }}>
            <strong className="small" style={{ display: "block" }}>Settlement account</strong>
            <p className="muted tiny" style={{ margin: "2px 0 10px" }}>
              When you&apos;re approved, ORVA creates a Paystack subaccount so your share of each sale is paid to this account. Use a bank account in your business name.
            </p>
            <div className="field">
              <label className="label" htmlFor="va-bank">
                Bank name *
              </label>
              <input id="va-bank" className="input" value={f.settlementBankName} onChange={(e) => set("settlementBankName", e.target.value)} maxLength={120} placeholder="e.g. GCB Bank" required />
            </div>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="va-acct">
                  Account number *
                </label>
                <input id="va-acct" className="input" inputMode="numeric" value={f.settlementAccountNumber} onChange={(e) => set("settlementAccountNumber", e.target.value.replace(/\s/g, ""))} maxLength={40} placeholder="0123456789" required />
              </div>
              <div className="field">
                <label className="label" htmlFor="va-acctname">
                  Account name *
                </label>
                <input id="va-acctname" className="input" value={f.settlementAccountName} onChange={(e) => set("settlementAccountName", e.target.value)} maxLength={120} placeholder="As it appears on your bank account" required />
              </div>
            </div>
          </div>

          <label className="check mb-2">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>
              I confirm the details above are accurate and I agree to ORVA&apos;s <Link href="/policies/terms" target="_blank" style={{ textDecoration: "underline" }}>Terms of Service</Link> and vendor policies, including the marketplace commission shown in my dashboard.
            </span>
          </label>

          <div className="flex gap-2 wrap">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? "Submitting application…" : "Submit application"}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setStep("about")} disabled={busy}>
              ← Back
            </button>
          </div>
        </>
      )}
      <p className="muted small mt-2" style={{ marginBottom: 0 }}>
        Already applied?{" "}
        <Link href="/vendor/login" style={{ textDecoration: "underline" }}>
          Sign in to your vendor dashboard
        </Link>
      </p>
    </form>
  );
}

/* -------------------------------------------------------------- login --- */
export function VendorLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api("/api/vendor", { method: "POST", json: { action: "login", email, password } });
      window.location.href = "/vendor/dashboard";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign you in.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="vl-email">
          Business email
        </label>
        <input id="vl-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={160} required />
      </div>
      <div className="field">
        <div className="flex between items-center">
          <label className="label" htmlFor="vl-pw">
            Password
          </label>
          <Link href="/vendor/forgot-password" className="small" style={{ textDecoration: "underline" }}>
            Forgot password?
          </Link>
        </div>
        <div className="input-group">
          <input id="vl-pw" className="input" type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} required />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPw((s) => !s)}>
            {showPw ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Signing in…" : "Sign in to vendor dashboard"}
      </button>
      <p className="muted small center mt-2" style={{ marginBottom: 0 }}>
        New to selling on ORVA?{" "}
        <Link href="/vendor/apply" style={{ textDecoration: "underline" }}>
          Apply to become a vendor
        </Link>
      </p>
    </form>
  );
}

/* ------------------------------------------------------------- forgot --- */
export function VendorForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ message: string; devResetUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ message: string; devResetUrl?: string }>("/api/vendor", { method: "POST", json: { action: "forgot-password", email } });
      setSent(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset instructions.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <>
        <div className="notice success mb-2">{sent.message}</div>
        {sent.devResetUrl ? (
          <div className="notice warn small">
            Email delivery isn&apos;t configured. Use this one-time reset link (valid 30 minutes):{" "}
            <Link href={sent.devResetUrl} style={{ textDecoration: "underline", wordBreak: "break-all" }}>
              Reset my vendor password
            </Link>
          </div>
        ) : null}
        <Link href="/vendor/login" className="btn btn-outline btn-block mt-2">
          Back to vendor sign in
        </Link>
      </>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="vf-email">
          Business email
        </label>
        <input id="vf-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={160} required autoFocus />
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <p className="muted small center mt-2" style={{ marginBottom: 0 }}>
        <Link href="/vendor/login" style={{ textDecoration: "underline" }}>
          ← Back to vendor sign in
        </Link>
      </p>
    </form>
  );
}

/* -------------------------------------------------------------- reset --- */
export function VendorResetForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pwProblem = password ? passwordProblem(password) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pwProblem) return setError(pwProblem);
    if (password !== confirm) return setError("The passwords do not match.");
    setBusy(true);
    try {
      await api("/api/vendor", { method: "POST", json: { action: "reset-password", token, password } });
      router.push("/vendor/login?reset=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="notice danger">
        This reset link is missing its token. <Link href="/vendor/forgot-password">Request a new reset link</Link>.
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="vr-pw">
          New password
        </label>
        <input id="vr-pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" maxLength={128} required autoFocus />
        <span className="hint">At least 8 characters, with letters and numbers.</span>
        <FieldError msg={pwProblem} />
      </div>
      <div className="field">
        <label className="label" htmlFor="vr-cf">
          Confirm new password
        </label>
        <input id="vr-cf" className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={128} required />
        {confirm && confirm !== password ? <span className="field-error">The passwords do not match.</span> : null}
      </div>
      <button type="submit" className="btn btn-block" disabled={busy}>
        {busy ? "Updating…" : "Update vendor password"}
      </button>
    </form>
  );
}

/* -------------------------------------------------------- verify email --- */
export function VendorVerifyClient({ signedIn }: { signedIn: boolean }) {
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [state, setState] = useState<"loading" | "ok" | "invalid" | "idle">(token ? "loading" : "idle");
  const [message, setMessage] = useState(token ? "Verifying your business email…" : "Open the verification link sent to your business email.");
  const [resending, setResending] = useState(false);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api<{ message: string }>("/api/vendor", { method: "POST", json: { action: "verify-email", token } })
      .then((res) => {
        setState("ok");
        setMessage(res.message || "Your business email has been verified.");
      })
      .catch((err) => {
        setState("invalid");
        setMessage(err instanceof Error ? err.message : "This verification link is invalid or has expired.");
      });
  }, [token]);

  async function resend() {
    setResending(true);
    setDevUrl(null);
    try {
      const res = await api<{ message: string; devVerifyUrl?: string }>("/api/vendor", { method: "POST", json: { action: "resend-verification" } });
      setMessage(res.message);
      if (res.devVerifyUrl) setDevUrl(res.devVerifyUrl);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not resend the verification email.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div style={{ textAlign: "center" }}>
      <span className={`check-dot ${state === "ok" ? "good" : state === "invalid" ? "bad" : state === "loading" ? "" : "warn"}`} style={{ width: 60, height: 60, margin: "0 auto 14px" }}>
        {state === "loading" ? <span className="spinner" /> : state === "ok" ? <IconCheck size={28} /> : <IconClose size={26} />}
      </span>
      <h2 className="serif" style={{ fontSize: "1.9rem", fontWeight: 500, margin: "0 0 6px" }}>
        {state === "ok" ? "Business email verified" : state === "invalid" ? "Link not valid" : state === "loading" ? "Verifying…" : "Verify your business email"}
      </h2>
      <p className="muted">{message}</p>
      {devUrl ? (
        <div className="notice warn small" style={{ textAlign: "left" }}>
          Email delivery is not configured. Local verification link:{" "}
          <Link href={devUrl} style={{ textDecoration: "underline", wordBreak: "break-all" }}>
            Verify business email
          </Link>
        </div>
      ) : null}
      <div className="flex gap-2 wrap mt-3" style={{ justifyContent: "center" }}>
        {signedIn && state !== "ok" ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={resend} disabled={resending}>
            {resending ? "Sending…" : "Resend verification email"}
          </button>
        ) : null}
        <Link href={signedIn ? "/vendor/dashboard" : "/vendor/login"} className="btn btn-sm">
          {signedIn ? "Go to vendor dashboard" : "Vendor sign in"}
        </Link>
      </div>
    </div>
  );
}
