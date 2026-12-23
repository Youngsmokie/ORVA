"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { formatDateTime, timeAgo, ROLE_LABEL, ADMIN_ROLES, passwordProblem } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Staff = { id: string; name: string; email: string; role: string; isActive: boolean; totpEnabled: boolean; lastLoginAt: string | null; createdAt: string };

export default function AdminTeamPage() {
  const toast = useToast();
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [me, setMe] = useState<{ id: string; email: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("support");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const [resetFor, setResetFor] = useState<Staff | null>(null);
  const [newPw, setNewPw] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ staff: Staff[] }>("/api/admin/staff");
      setStaff(res.staff);
      setForbidden(false);
    } catch (err) {
      if (err instanceof ClientError && err.status === 403) {
        setForbidden(true);
      } else {
        setError(err instanceof Error ? err.message : "Could not load the team.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    api<{ admin: { id: string; email: string; role: string } | null }>("/api/admin/auth")
      .then((r) => setMe(r.admin ? { id: r.admin.id, email: r.admin.email, role: r.admin.role } : null))
      .catch(() => setMe(null));
  }, [load]);

  async function createMember(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (name.trim().length < 2) {
      toast("Enter the team member's full name.", "error");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast("Enter a valid email address.", "error");
      return;
    }
    if (problem) {
      toast(problem, "error");
      return;
    }
    setCreating(true);
    try {
      const res = await api<{ message?: string }>("/api/admin/staff", { method: "POST", json: { name: name.trim(), email: email.trim(), role, password } });
      toast(res.message || "Team member added.", "success");
      setName("");
      setEmail("");
      setRole("support");
      setPassword("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add the team member.", "error");
    } finally {
      setCreating(false);
    }
  }

  async function patch(id: string, json: Record<string, unknown>, key: string) {
    setBusy(key);
    try {
      const res = await api<{ message?: string }>("/api/admin/staff", { method: "PATCH", json: { id, ...json } });
      toast(res.message || "Updated.", "success");
      await load();
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : "Action failed.", "error");
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (forbidden) {
    return (
      <>
        <div className="page-title-row">
          <div>
            <span className="eyebrow">Access</span>
            <h1 className="serif">Team &amp; roles.</h1>
          </div>
        </div>
        <div className="notice warn">
          <strong>Super admin only.</strong> Team management — adding staff, changing roles and resetting passwords — is restricted to super admins.
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Access control</span>
          <h1 className="serif">Team &amp; roles.</h1>
          <p className="muted small">
            Who can sign in to the admin panel and what they can do. <strong>Super admins</strong> manage everything including integrations and team; <strong>administrators</strong> run the marketplace; <strong>support staff</strong> work the support inbox and have read-only access to orders, products, customers, vendors and settings.
          </p>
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
                  Team members
                </h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  {staff ? `${staff.length} account${staff.length === 1 ? "" : "s"} · ${staff.filter((s) => s.isActive).length} active` : "Loading…"}
                </p>
              </div>
            </div>
            {loading && !staff ? (
              <div className="loading-block">
                <span className="spinner" /> Loading team…
              </div>
            ) : error ? (
              <div className="error-block">
                {error}{" "}
                <button type="button" className="btn-link" onClick={load}>
                  Retry
                </button>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Role</th>
                      <th>2FA</th>
                      <th>Last sign-in</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {(staff || []).map((s) => {
                      const self = me?.id === s.id;
                      return (
                        <tr key={s.id}>
                          <td className="small">
                            <strong>
                              {s.name}
                              {self ? (
                                <span className="badge badge-navy" style={{ marginLeft: 6 }}>
                                  you
                                </span>
                              ) : null}
                            </strong>
                            <span className="muted tiny" style={{ display: "block" }}>
                              {s.email} · joined {formatDateTime(s.createdAt)}
                            </span>
                          </td>
                          <td>
                            <select
                              className="select"
                              style={{ padding: "6px 10px", fontSize: "0.8rem", maxWidth: 170 }}
                              value={s.role}
                              disabled={busy !== null || (self && s.role === "super_admin")}
                              title={self && s.role === "super_admin" ? "You cannot change your own role away from super admin." : undefined}
                              onChange={(e) => patch(s.id, { action: "role", role: e.target.value }, `role-${s.id}`)}
                              aria-label={`Role for ${s.name}`}
                            >
                              {ADMIN_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABEL[r] || r}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <span className={`badge badge-${s.totpEnabled ? "success" : "warn"}`}>{s.totpEnabled ? "enabled" : "off"}</span>
                          </td>
                          <td className="small">
                            {s.lastLoginAt ? (
                              <>
                                {timeAgo(s.lastLoginAt)}
                                <span className="muted tiny" style={{ display: "block" }}>
                                  {formatDateTime(s.lastLoginAt)}
                                </span>
                              </>
                            ) : (
                              <span className="muted">Never</span>
                            )}
                          </td>
                          <td>
                            <span className={`badge badge-${s.isActive ? "success" : "muted"}`}>{s.isActive ? "active" : "deactivated"}</span>
                          </td>
                          <td className="right nowrap">
                            <div className="flex gap-1" style={{ justifyContent: "flex-end" }}>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={busy !== null}
                                onClick={() => {
                                  setResetFor(s);
                                  setNewPw("");
                                  setShowPw(false);
                                }}
                              >
                                Reset password
                              </button>
                              {s.isActive ? (
                                <button
                                  type="button"
                                  className="btn btn-danger-soft btn-sm"
                                  disabled={busy !== null || self}
                                  title={self ? "You cannot deactivate your own account." : undefined}
                                  onClick={() => {
                                    if (window.confirm(`Deactivate ${s.name}? They will be signed out immediately and cannot sign in until reactivated.`)) {
                                      patch(s.id, { action: "deactivate" }, `act-${s.id}`);
                                    }
                                  }}
                                >
                                  {busy === `act-${s.id}` ? "…" : "Deactivate"}
                                </button>
                              ) : (
                                <button type="button" className="btn btn-outline btn-sm" disabled={busy !== null} onClick={() => patch(s.id, { action: "activate" }, `act-${s.id}`)}>
                                  {busy === `act-${s.id}` ? "…" : "Reactivate"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {resetFor ? (
            <section className="panel card-pad">
              <div className="panel-head">
                <div>
                  <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                    Reset password — {resetFor.name}
                  </h2>
                  <p className="muted small" style={{ margin: "4px 0 0" }}>
                    Set a new password for {resetFor.email}. {resetFor.id !== me?.id ? "Their existing sessions will be signed out." : "Your other sessions will be signed out; this session stays signed in."}
                  </p>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResetFor(null)}>
                  Cancel
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const problem = passwordProblem(newPw);
                  if (problem) {
                    toast(problem, "error");
                    return;
                  }
                  const ok = await patch(resetFor.id, { action: "reset_password", password: newPw }, `pw-${resetFor.id}`);
                  if (ok) {
                    setResetFor(null);
                    setNewPw("");
                  }
                }}
                autoComplete="off"
              >
                <div className="field">
                  <label htmlFor="reset-pw">New password</label>
                  <input id="reset-pw" className="input" type={showPw ? "text" : "password"} value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
                  <span className="hint">At least 8 characters with a mix of letters and numbers. Share it with {resetFor.name} through a secure channel; they can change it from My account.</span>
                </div>
                <div className="flex gap-2 items-center">
                  <button type="submit" className="btn" disabled={busy !== null}>
                    {busy === `pw-${resetFor.id}` ? "Resetting…" : "Set new password"}
                  </button>
                  <label className="flex items-center gap-2 small">
                    <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show password
                  </label>
                </div>
              </form>
            </section>
          ) : null}
        </div>

        <aside>
          <section className="panel card-pad mb-3">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Add a team member
            </h2>
            <p className="muted small">New members receive the password you set here. Share sign-in details securely and ask them to enable two-factor authentication from <strong>My account</strong>.</p>
            <form onSubmit={createMember} autoComplete="off">
              <div className="field">
                <label htmlFor="tm-name">Full name</label>
                <input id="tm-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="off" placeholder="e.g. Akosua Mensah" />
              </div>
              <div className="field">
                <label htmlFor="tm-email">Work email</label>
                <input id="tm-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="off" placeholder="name@yourdomain.com" />
              </div>
              <div className="field">
                <label htmlFor="tm-role">Role</label>
                <select id="tm-role" className="select" value={role} onChange={(e) => setRole(e.target.value)}>
                  {ADMIN_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r] || r}
                    </option>
                  ))}
                </select>
                <span className="hint">
                  {role === "super_admin"
                    ? "Full access, including integrations, team and destructive actions."
                    : role === "admin"
                      ? "Manage orders, products, vendors, customers, settings and refunds. Cannot manage team or Supabase credentials."
                      : "Support inbox plus read-only views of orders, products, customers, vendors, refunds and settings."}
                </span>
              </div>
              <div className="field">
                <label htmlFor="tm-pw">Temporary password</label>
                <input id="tm-pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={200} autoComplete="new-password" placeholder="Min. 8 characters, letters + numbers" />
                <span className="hint">They should change it after their first sign-in.</span>
              </div>
              <button type="submit" className="btn btn-block" disabled={creating}>
                {creating ? "Adding…" : "Add team member"}
              </button>
            </form>
          </section>

          <section className="panel card-pad">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Role reference
            </h2>
            <dl className="kv" style={{ gridTemplateColumns: "120px 1fr" }}>
              <dt>Super admin</dt>
              <dd>Everything: team, Supabase integration, settings, audit log, all marketplace operations.</dd>
              <dt>Administrator</dt>
              <dd>Marketplace operations: orders, refunds, products, categories, vendors, customers, support, settings, audit log.</dd>
              <dt>Support staff</dt>
              <dd>Support inbox (reply, resolve, reopen) and read-only views of orders, products, customers, vendors, refunds and settings.</dd>
            </dl>
            <div className="notice warn mt-2 tiny">
              At least one active super admin must always remain. You cannot deactivate your own account or remove your own super admin role.
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
