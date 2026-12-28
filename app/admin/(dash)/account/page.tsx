"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "@/lib/client";
import { ROLE_LABEL, passwordProblem } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Me = { id: string; name: string; email: string; role: string; totpEnabled: boolean; totpPending: boolean };

export default function AdminAccountPage() {
  const toast = useToast();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [name, setName] = useState("");

  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [enableCode, setEnableCode] = useState("");

  const [disableOpen, setDisableOpen] = useState(false);
  const [disablePw, setDisablePw] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ admin: Me }>("/api/admin/account");
      setMe(res.admin);
      setName(res.admin.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your account.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (setup?.otpauthUrl) {
      QRCode.toDataURL(setup.otpauthUrl)
        .then((url: string) => setQrDataUrl(url))
        .catch(() => setQrDataUrl(null));
    } else {
      setQrDataUrl(null);
    }
  }, [setup]);

  async function post(action: string, extra: Record<string, unknown>, key: string): Promise<any | null> {
    setBusy(key);
    try {
      const res = await api<Record<string, any>>("/api/admin/account", { method: "POST", json: { action, ...extra } });
      if (res.message) toast(res.message, "success");
      return res;
    } catch (err) {
      toast(err instanceof Error ? err.message : "That didn't work. Please try again.", "error");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast("Enter your full name.", "error");
      return;
    }
    const res = await post("profile", { name: name.trim() }, "profile");
    if (res) {
      setMe((m) => (m ? { ...m, name: res.name || name.trim() } : m));
      toast("Profile updated. Refresh the page to see your new name in the sidebar.", "info");
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!curPw) {
      toast("Enter your current password.", "error");
      return;
    }
    const problem = passwordProblem(newPw);
    if (problem) {
      toast(problem, "error");
      return;
    }
    if (newPw !== confirmPw) {
      toast("The new passwords do not match.", "error");
      return;
    }
    const res = await post("password", { currentPassword: curPw, newPassword: newPw }, "password");
    if (res) {
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
    }
  }

  async function startTotpSetup() {
    const res = await post("totp-setup", {}, "totp-setup");
    if (res?.secret && res?.otpauthUrl) {
      setSetup({ secret: res.secret, otpauthUrl: res.otpauthUrl });
      setEnableCode("");
    }
  }

  async function enableTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(enableCode.replace(/\s/g, ""))) {
      toast("Enter the 6-digit code from your authenticator app.", "error");
      return;
    }
    const res = await post("totp-enable", { code: enableCode.replace(/\s/g, "") }, "totp-enable");
    if (res) {
      setSetup(null);
      setEnableCode("");
      setMe((m) => (m ? { ...m, totpEnabled: true, totpPending: false } : m));
    }
  }

  async function disableTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!disablePw || !/^\d{6}$/.test(disableCode.replace(/\s/g, ""))) {
      toast("Enter your password and a current 6-digit authenticator code.", "error");
      return;
    }
    const res = await post("totp-disable", { password: disablePw, code: disableCode.replace(/\s/g, "") }, "totp-disable");
    if (res) {
      setDisableOpen(false);
      setDisablePw("");
      setDisableCode("");
      setSetup(null);
      setMe((m) => (m ? { ...m, totpEnabled: false, totpPending: false } : m));
    }
  }

  if (loading && !me) {
    return (
      <div className="loading-block">
        <span className="spinner" /> Loading your account…
      </div>
    );
  }
  if (error || !me) {
    return (
      <div className="error-block">
        {error || "Could not load your account."}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Your admin account</span>
          <h1 className="serif">My account &amp; 2FA.</h1>
          <p className="muted small">Update your name and password, and protect your admin sign-in with an authenticator app (TOTP two-factor authentication).</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="side-cols">
        <div>
          <section className="panel card-pad mb-3">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                  Two-factor authentication
                </h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  When enabled, signing in requires your password plus a rotating 6-digit code from an authenticator app (Google Authenticator, Authy, 1Password, Microsoft Authenticator, etc.).
                </p>
              </div>
              <span className={`badge badge-${me.totpEnabled ? "success" : "warn"}`}>{me.totpEnabled ? "2FA enabled" : "2FA off"}</span>
            </div>

            {me.totpEnabled ? (
              <>
                <div className="notice success small">
                  <strong>Two-factor authentication is on.</strong> Your account is protected with an authenticator app. Keep your recovery codes or authenticator backup somewhere safe.
                </div>
                {!disableOpen ? (
                  <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => setDisableOpen(true)}>
                    Turn off 2FA…
                  </button>
                ) : (
                  <form onSubmit={disableTotp} style={{ marginTop: 14, maxWidth: 420 }} autoComplete="off">
                    <div className="form-section">
                      <h3 className="small" style={{ margin: "0 0 10px" }}>Confirm it&apos;s you</h3>
                      <div className="field">
                        <label htmlFor="d-pw">Current password</label>
                        <input id="d-pw" className="input" type="password" value={disablePw} onChange={(e) => setDisablePw(e.target.value)} autoComplete="current-password" />
                      </div>
                      <div className="field">
                        <label htmlFor="d-code">Authenticator code</label>
                        <input id="d-code" className="input" inputMode="numeric" maxLength={7} value={disableCode} onChange={(e) => setDisableCode(e.target.value.replace(/[^\d\s]/g, ""))} placeholder="6-digit code" autoComplete="one-time-code" />
                      </div>
                      <div className="flex gap-2">
                        <button type="submit" className="btn btn-danger btn-sm" disabled={busy !== null}>
                          {busy === "totp-disable" ? "Turning off…" : "Turn off 2FA"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setDisableOpen(false);
                            setDisablePw("");
                            setDisableCode("");
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </>
            ) : setup ? (
              <div className="mt-2">
                <div className="notice warn small">
                  <strong>Finish setting up 2FA.</strong> Add this key to your authenticator app, then enter the 6-digit code it shows to turn 2FA on. The setup won&apos;t be active until you verify a code.
                </div>
                <div className="form-grid mt-2">
                  <div>
                    <span className="eyebrow no-line tiny">Manual setup key</span>
                    <div className="code-block" style={{ marginTop: 6, whiteSpace: "pre-wrap", wordBreak: "break-all", userSelect: "all" }}>
                      {setup.secret}
                    </div>
                    <p className="muted tiny" style={{ marginTop: 6 }}>
                      In your authenticator app choose “Enter a setup key”, paste this key, and keep the time-based option selected.
                    </p>
                  </div>
                  {qrDataUrl && (
                    <div>
                      <span className="eyebrow no-line tiny">Scan QR code</span>
                      <img
                        src={qrDataUrl}
                        alt="QR code for ORVA Admin 2FA setup"
                        style={{ marginTop: 6, width: 200, height: 200 }}
                      />
                      <p className="muted tiny" style={{ marginTop: 6 }}>
                        Or scan this QR code with your authenticator app instead of entering the key manually.
                      </p>
                    </div>
                  )}
                  <div>
                    <span className="eyebrow no-line tiny">Advanced: otpauth URI</span>
                    <div className="code-block" style={{ marginTop: 6, whiteSpace: "pre-wrap", wordBreak: "break-all", maxHeight: 120, overflow: "auto", userSelect: "all" }}>
                      {setup.otpauthUrl}
                    </div>
                    <p className="muted tiny" style={{ marginTop: 6 }}>
                      If your authenticator supports a setup link, use this URI. Never share it — anyone with it can generate your codes.
                    </p>
                  </div>
                </div>
                <form onSubmit={enableTotp} style={{ marginTop: 14, maxWidth: 420 }} autoComplete="off">
                  <div className="field">
                    <label htmlFor="e-code">Enter the 6-digit code from your app</label>
                    <input id="e-code" className="input" inputMode="numeric" maxLength={7} value={enableCode} onChange={(e) => setEnableCode(e.target.value.replace(/[^\d\s]/g, ""))} placeholder="000000" autoComplete="one-time-code" />
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="btn btn-sm" disabled={busy !== null}>
                      {busy === "totp-enable" ? "Verifying…" : "Verify & enable 2FA"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setSetup(null);
                        setEnableCode("");
                      }}
                      disabled={busy !== null}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <>
                <p className="muted small">
                  Two-factor authentication is currently <strong>off</strong>. We strongly recommend enabling it, especially for super admin accounts.
                </p>
                <button type="button" className="btn btn-sm" onClick={startTotpSetup} disabled={busy !== null}>
                  {busy === "totp-setup" ? "Preparing setup…" : "Set up two-factor authentication"}
                </button>
              </>
            )}
          </section>

          <section className="panel card-pad mb-3">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Change password
            </h2>
            <p className="muted small">Choose a strong password you don&apos;t use anywhere else. Changing it signs out your other admin sessions.</p>
            <form onSubmit={changePassword} autoComplete="off" style={{ maxWidth: 460 }}>
              <div className="field">
                <label htmlFor="c-pw">Current password</label>
                <input id="c-pw" className="input" type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} autoComplete="current-password" />
              </div>
              <div className="field">
                <label htmlFor="n-pw">New password</label>
                <input id="n-pw" className="input" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
                <span className="hint">At least 8 characters with letters and numbers.</span>
              </div>
              <div className="field">
                <label htmlFor="cf-pw">Confirm new password</label>
                <input id="cf-pw" className="input" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" />
              </div>
              <button type="submit" className="btn" disabled={busy !== null}>
                {busy === "password" ? "Updating password…" : "Update password"}
              </button>
            </form>
          </section>
        </div>

        <aside>
          <section className="panel card-pad mb-3">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Your profile
            </h2>
            <form onSubmit={saveProfile} autoComplete="off">
              <div className="field">
                <label htmlFor="pf-name">Display name</label>
                <input id="pf-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
                <span className="hint">Shown in the sidebar, on audit entries and on support replies you send.</span>
              </div>
              <div className="field">
                <label>Email</label>
                <input className="input" value={me.email} disabled readOnly />
                <span className="hint">Email changes must be made by a super admin.</span>
              </div>
              <div className="field">
                <label>Role</label>
                <div>
                  <span className="badge badge-navy">{ROLE_LABEL[me.role] || me.role}</span>
                </div>
              </div>
              <button type="submit" className="btn btn-block" disabled={busy !== null || name.trim() === me.name}>
                {busy === "profile" ? "Saving…" : "Save profile"}
              </button>
            </form>
          </section>

          <section className="panel card-pad">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Account security tips
            </h2>
            <ul className="small muted" style={{ paddingLeft: 18, margin: "8px 0 0", display: "grid", gap: 6 }}>
              <li>Enable 2FA on every admin account — payouts and refunds depend on it.</li>
              <li>Never share your password or 6-digit codes with anyone, including “support”.</li>
              <li>Sign out when using a shared computer.</li>
              <li>Five failed sign-in attempts lock the account for 15 minutes.</li>
              <li>All sensitive actions are recorded in the audit log.</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
