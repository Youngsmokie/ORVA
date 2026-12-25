"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Bucket = { bucket: string; exists: boolean; isPublic?: boolean | null; fileCount?: number | null; error?: string | null };
type Check = { id: string; label: string; ok: boolean; critical: boolean; detail: string };
type Inspect = {
  health: "healthy" | "degraded" | "unconfigured" | "error";
  checks: Check[];
  errors: string[];
  database: {
    kind: string;
    label: string;
    isSupabasePostgres: boolean;
    version: string | null;
    name: string | null;
    latencyMs: number;
    host: string;
    counts: Record<string, number>;
  };
  storage: { configured: boolean; provider: string; buckets: Bucket[]; mediaBucket: string; privateBucket: string };
  realtime: { configured: boolean; serverBroadcastOk: boolean; browser: { url: string; anonKey: string; topicPrefix: string } | null };
  config: {
    url: string;
    anonKeyMasked: string;
    serviceRoleKeyMasked: string;
    databaseHost: string;
    hasDatabaseUrl: boolean;
    sources: Record<string, string>;
    hasRuntimeOverrides: boolean;
    runtimeUpdatedAt: string | null;
    runtimeUpdatedBy: string | null;
  };
  env: { NEXT_PUBLIC_SUPABASE_URL: boolean; SUPABASE_ANON_KEY: boolean; SUPABASE_SERVICE_ROLE_KEY: boolean; DATABASE_URL: boolean };
  paymentMode: { mode: string; paystackMode: string };
  serviceRoleKeyPolicy: string;
  migrationFiles: string[];
};
type SaveResult = Inspect & { saved?: boolean; changed?: string[]; bootstrapped?: boolean; bootstrapError?: string; message?: string; bucketResults?: { bucket: string; ok: boolean; error?: string }[] };

const HEALTH_LABEL: Record<string, { label: string; tone: string; text: string }> = {
  healthy: { label: "Healthy", tone: "ok", text: "All Supabase checks passed — Supabase Postgres, Storage and Realtime are connected." },
  degraded: { label: "Degraded", tone: "warn", text: "Supabase is partly configured. Review the failed checks below." },
  unconfigured: { label: "Not configured", tone: "bad", text: "Supabase is not configured yet. The app is running on local fallbacks (PGlite database and local disk uploads)." },
  error: { label: "Error", tone: "bad", text: "The database connection failed. Check the server logs and connection string." },
};

export default function AdminSupabasePage() {
  const toast = useToast();
  const [data, setData] = useState<SaveResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSuper, setIsSuper] = useState(false);
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastMsg, setLastMsg] = useState<{ text: string; tone: "ok" | "warn" | "bad" } | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [serviceRoleKey, setServiceRoleKey] = useState("");
  const [databaseUrl, setDatabaseUrl] = useState("");
  const [removeUrl, setRemoveUrl] = useState(false);
  const [removeAnonKey, setRemoveAnonKey] = useState(false);
  const [removeServiceRoleKey, setRemoveServiceRoleKey] = useState(false);
  const [removeDatabaseUrl, setRemoveDatabaseUrl] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<Inspect>("/api/admin/supabase"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Supabase status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setIsSuper(r.admin?.role === "super_admin"))
      .catch(() => setIsSuper(false))
      .finally(() => setRoleLoaded(true));
  }, [load]);

  async function post(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action);
    try {
      const res = await api<SaveResult>("/api/admin/supabase", { method: "POST", json: { action, ...extra } });
      setData(res);
      setLastMsg({ text: res.message || "Done.", tone: res.bootstrapError ? "bad" : res.health === "healthy" ? "ok" : res.health === "unconfigured" ? "warn" : "warn" });
      if (action === "save") {
        setSavedNote(res.message || "Saved.");
        setUrl("");
        setAnonKey("");
        setServiceRoleKey("");
        setDatabaseUrl("");
        setRemoveUrl(false);
        setRemoveAnonKey(false);
        setRemoveServiceRoleKey(false);
        setRemoveDatabaseUrl(false);
      }
      toast(res.message || "Done.", res.bootstrapError || res.health === "error" ? "error" : "success");
      return res;
    } catch (err) {
      const m = err instanceof Error ? err.message : "Request failed.";
      setLastMsg({ text: m, tone: "bad" });
      toast(m, "error");
      return null;
    } finally {
      setBusy(null);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = { action: "save" };
    if (url.trim()) payload.url = url.trim();
    if (anonKey.trim()) payload.anonKey = anonKey.trim();
    if (serviceRoleKey.trim()) payload.serviceRoleKey = serviceRoleKey.trim();
    if (databaseUrl.trim()) payload.databaseUrl = databaseUrl.trim();
    if (removeUrl) payload.removeUrl = true;
    if (removeAnonKey) payload.removeAnonKey = true;
    if (removeServiceRoleKey) payload.removeServiceRoleKey = true;
    if (removeDatabaseUrl) payload.removeDatabaseUrl = true;
    if (Object.keys(payload).length === 1) {
      toast("Enter at least one new value or tick a remove option first.", "info");
      return;
    }
    if (databaseUrl.trim() && !/^postgres(ql)?:\/\//i.test(databaseUrl.trim())) {
      toast("Database URL must start with postgresql:// — nothing was sent.", "error");
      return;
    }
    post("save", payload);
  }

  if (loading && !data) {
    return (
      <div className="loading-block">
        <span className="spinner" /> Checking Supabase connection, database, storage and realtime…
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="error-block">
        {error || "Could not load Supabase status."}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }

  const h = HEALTH_LABEL[data.health] || HEALTH_LABEL.unconfigured;
  const cfg = data.config;
  const hasAnyRemove = removeUrl || removeAnonKey || removeServiceRoleKey || removeDatabaseUrl;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Integrations</span>
          <h1 className="serif">Supabase integration.</h1>
          <p className="muted small">
            Connection health for Supabase Postgres (primary database), Storage (product, vendor and document uploads) and Realtime (live order, status, support and admin notifications).
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading || busy !== null}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => post("test")} disabled={busy !== null}>
            {busy === "test" ? "Testing…" : "Test connection"}
          </button>
        </div>
      </div>

      <div className={`notice ${h.tone === "ok" ? "success" : h.tone === "warn" ? "warn" : "danger"} mb-2`}>
        <div className="flex between items-center wrap gap-2">
          <div>
            <strong>Status: {h.label}.</strong> {h.text}
          </div>
          <span className={`badge badge-${h.tone === "ok" ? "success" : h.tone === "warn" ? "warn" : "danger"}`}>{data.health}</span>
        </div>
        {lastMsg ? (
          <p className="small" style={{ margin: "8px 0 0" }}>
            <strong>Last action:</strong> {lastMsg.text}
          </p>
        ) : null}
      </div>

      {!roleLoaded ? null : !isSuper ? (
        <div className="notice warn mb-3 small">
          <strong>Read-only.</strong> Only a super admin can save or clear Supabase credentials, run bucket setup or change the runtime configuration. You can still run connection tests.
        </div>
      ) : null}

      <div className="side-cols">
        <div>
          {/* -------------------------------------------------- health checks */}
          <section className="panel card-pad mb-3">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                  Health checks
                </h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  Each check is live — it runs against the current server configuration every time this page loads or you press Test.
                </p>
              </div>
            </div>
            <div>
              {data.checks.map((c) => (
                <div className="integration-check" key={c.id}>
                  <span className={`check-dot ${c.ok ? "ok" : c.critical ? "bad" : "warn"}`}>{c.ok ? "✓" : c.critical ? "✕" : "!"}</span>
                  <div>
                    <strong>
                      {c.label}{" "}
                      {!c.ok && c.critical ? (
                        <span className="badge badge-danger" style={{ marginLeft: 4 }}>
                          critical
                        </span>
                      ) : null}
                      {!c.ok && !c.critical ? (
                        <span className="badge badge-warn" style={{ marginLeft: 4 }}>
                          optional
                        </span>
                      ) : null}
                    </strong>
                    <p>{c.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            {data.errors.length > 0 ? (
              <div className="notice danger mt-2 small">
                <strong>Reported errors</strong>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                  {data.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* ------------------------------------------------------- database */}
          <section className="panel card-pad mb-3">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                  Database
                </h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  Supabase PostgreSQL is the central database. When <code>DATABASE_URL</code> is absent the app falls back to an embedded PGlite database on local disk.
                </p>
              </div>
              <span className={`badge badge-${data.database.isSupabasePostgres ? "success" : "warn"}`}>{data.database.isSupabasePostgres ? "Supabase Postgres" : "Local PGlite fallback"}</span>
            </div>
            <dl className="kv">
              <dt>Engine</dt>
              <dd>{data.database.kind} — {data.database.label}</dd>
              <dt>Host</dt>
              <dd>{data.database.host || "embedded (no host)"}</dd>
              <dt>Version</dt>
              <dd>{data.database.version || "—"}</dd>
              <dt>Database name</dt>
              <dd>{data.database.name || "—"}</dd>
              <dt>Latency</dt>
              <dd>{data.database.latencyMs} ms</dd>
              <dt>Row counts</dt>
              <dd>
                {Object.entries(data.database.counts).length === 0
                  ? "—"
                  : Object.entries(data.database.counts)
                      .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                      .join(" · ")}
              </dd>
            </dl>
          </section>

          {/* -------------------------------------------------------- storage */}
          <section className="panel card-pad mb-3">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                  Storage
                </h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  Product images, vendor logos and other public media live in the public media bucket. Vendor verification documents live in the private bucket and are only served through authenticated, permission-checked API routes.
                </p>
              </div>
              <span className={`badge badge-${data.storage.provider === "supabase" ? "success" : "muted"}`}>{data.storage.provider === "supabase" ? "Supabase Storage" : "Local disk fallback"}</span>
            </div>
            {!data.storage.configured ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                Supabase Storage is not active — uploads are written to <code>data/uploads</code> on the server and served through <code>/api/media/…</code>. Private vendor documents are never served publicly on either backend.
              </p>
            ) : data.storage.buckets.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                No bucket information yet. Run “Test connection” or “Create buckets”.
              </p>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Bucket</th>
                        <th>Visibility</th>
                        <th>Status</th>
                        <th>Files</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.storage.buckets.map((b) => (
                        <tr key={b.bucket}>
                          <td className="small">
                            <strong>{b.bucket}</strong>
                            {b.bucket === data.storage.mediaBucket ? <span className="muted tiny"> · media</span> : null}
                            {b.bucket === data.storage.privateBucket ? <span className="muted tiny"> · private docs</span> : null}
                          </td>
                          <td className="small">{b.isPublic === true ? "public" : b.isPublic === false ? "private" : "—"}</td>
                          <td>
                            <span className={`badge badge-${b.exists ? "success" : "danger"}`}>{b.exists ? "ready" : "missing"}</span>
                            {b.error ? <span className="tiny" style={{ display: "block", color: "var(--danger)" }}>{b.error}</span> : null}
                          </td>
                          <td className="small">{b.fileCount !== null && b.fileCount !== undefined ? b.fileCount : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.bucketResults && data.bucketResults.length > 0 ? (
                  <div className="notice info mt-2 small">
                    <strong>Bucket setup result:</strong>{" "}
                    {data.bucketResults.map((r) => `${r.bucket}: ${r.ok ? "ready" : r.error || "failed"}`).join(" · ")}
                  </div>
                ) : null}
              </>
            )}
            {roleLoaded && isSuper && data.storage.configured ? (
              <div className="flex justify-end mt-2">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => post("ensure_buckets")} disabled={busy !== null}>
                  {busy === "ensure_buckets" ? "Creating buckets…" : "Create buckets if missing"}
                </button>
              </div>
            ) : null}
          </section>

          {/* ------------------------------------------------------- realtime */}
          <section className="panel card-pad mb-3">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                  Realtime &amp; notifications
                </h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  Server events (orders, payment status, support messages, admin and vendor notifications) are broadcast over Supabase Realtime when configured. Browsers receive only the project URL and the public anon key.
                </p>
              </div>
              <span className={`badge badge-${data.realtime.configured && data.realtime.serverBroadcastOk ? "success" : data.realtime.configured ? "warn" : "muted"}`}>
                {data.realtime.configured ? (data.realtime.serverBroadcastOk ? "broadcasting" : "broadcast failing") : "not configured"}
              </span>
            </div>
            <dl className="kv">
              <dt>Server broadcast</dt>
              <dd>{data.realtime.configured ? (data.realtime.serverBroadcastOk ? "Realtime broadcast accepted" : "Broadcast failed — see checks above") : "Skipped (using in-process live updates)"}</dd>
              <dt>Browser subscription</dt>
              <dd>{data.realtime.browser ? `Enabled — topic prefix “${data.realtime.browser.topicPrefix}” at ${data.realtime.browser.url}` : "Not available until URL + anon key are configured"}</dd>
              <dt>Payment mode</dt>
              <dd>
                {data.paymentMode.mode === "paystack" ? `Paystack (${data.paymentMode.paystackMode})` : "Mock gateway — no real money moves"}
              </dd>
            </dl>
          </section>
        </div>

        <aside>
          {/* ------------------------------------------------- credentials */}
          <section className="panel card-pad mb-3">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Connection details
            </h2>
            <dl className="kv">
              <dt>Project URL</dt>
              <dd>{cfg.url || <span className="muted">not set</span>}</dd>
              <dt>Anon key</dt>
              <dd>{cfg.anonKeyMasked || <span className="muted">not set</span>}</dd>
              <dt>Service-role key</dt>
              <dd>{cfg.serviceRoleKeyMasked || <span className="muted">not set</span>}</dd>
              <dt>Database host</dt>
              <dd>{cfg.databaseHost || <span className="muted">not set (local PGlite)</span>}</dd>
              <dt>Sources</dt>
              <dd>
                {cfg.sources && Object.keys(cfg.sources).length > 0
                  ? Object.entries(cfg.sources)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(" · ")
                  : "none"}
              </dd>
              <dt>Saved in admin</dt>
              <dd>{cfg.hasRuntimeOverrides ? `Yes — by ${cfg.runtimeUpdatedBy || "admin"}${cfg.runtimeUpdatedAt ? ` on ${formatDateTime(cfg.runtimeUpdatedAt)}` : ""}` : "No — using environment variables only"}</dd>
            </dl>
            <div className="notice info mt-2 tiny">
              <strong>Service-role key policy.</strong> {data.serviceRoleKeyPolicy}
            </div>
          </section>

          {/* ------------------------------------------------------ save form */}
          {roleLoaded && isSuper ? (
            <section className="panel card-pad mb-3">
              <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                {cfg.hasRuntimeOverrides ? "Update credentials" : "Connect Supabase"}
              </h2>
              <p className="muted small">
                Enter credentials here to store them securely on the server (encrypted at rest). Saved values are written only to the protected backend — never to browser storage, cookies or page source. Environment variables on the server take precedence over values saved here.
              </p>
              {savedNote ? (
                <div className="notice success small" role="status">
                  {savedNote}
                </div>
              ) : null}
              <form onSubmit={save} autoComplete="off" style={{ marginTop: 12 }}>
                <div className="field">
                  <label htmlFor="sb-url">Project URL</label>
                  <input id="sb-url" className="input" name="orva-sb-url" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder={cfg.url || "https://your-project.supabase.co"} value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy !== null} />
                  <span className="hint">Supabase dashboard → Project Settings → API → Project URL.</span>
                </div>
                <div className="field">
                  <label htmlFor="sb-anon">Anon / publishable key</label>
                  <input id="sb-anon" className="input" name="orva-sb-anon" type="password" autoComplete="new-password" spellCheck={false} placeholder={cfg.anonKeyMasked ? "Saved — enter a new key to replace it" : "eyJhbGciOi… (public anon key)"} value={anonKey} onChange={(e) => setAnonKey(e.target.value)} disabled={busy !== null} />
                  <span className="hint">Safe for browser Realtime subscriptions. Never paste the service-role key here.</span>
                </div>
                <div className="field">
                  <label htmlFor="sb-service">Service-role key (server-only)</label>
                  <input id="sb-service" className="input" name="orva-sb-service" type="password" autoComplete="new-password" spellCheck={false} placeholder={cfg.serviceRoleKeyMasked ? "Saved — enter a new key to replace it" : "eyJhbGciOi… (service_role secret)"} value={serviceRoleKey} onChange={(e) => setServiceRoleKey(e.target.value)} disabled={busy !== null} />
                  <span className="hint">Used only on the server for Storage, private documents and Realtime broadcast. Never sent to browsers.</span>
                </div>
                <div className="field">
                  <label htmlFor="sb-db">Postgres connection string (DATABASE_URL)</label>
                  <input id="sb-db" className="input" name="orva-sb-db" type="password" autoComplete="new-password" spellCheck={false} placeholder={cfg.databaseHost ? `Saved — ${cfg.databaseHost}` : "postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"} value={databaseUrl} onChange={(e) => setDatabaseUrl(e.target.value)} disabled={busy !== null} />
                  <span className="hint">Optional but recommended — makes Supabase Postgres the primary database. The connection is tested before anything is saved. {"Use the Session pooler string from Project Settings → Database (or Connect). Replace <ref> and <password> with real values. URL-encode special characters in the password. Direct db.<ref>.supabase.co often fails with ENOTFOUND on serverless hosts."}</span>
                </div>

                <details style={{ marginBottom: 12 }}>
                  <summary className="small" style={{ cursor: "pointer" }}>
                    Remove saved values
                  </summary>
                  <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                    <label className="flex items-center gap-2 small">
                      <input type="checkbox" checked={removeUrl} onChange={(e) => setRemoveUrl(e.target.checked)} disabled={busy !== null} /> Remove saved project URL
                    </label>
                    <label className="flex items-center gap-2 small">
                      <input type="checkbox" checked={removeAnonKey} onChange={(e) => setRemoveAnonKey(e.target.checked)} disabled={busy !== null} /> Remove saved anon key
                    </label>
                    <label className="flex items-center gap-2 small">
                      <input type="checkbox" checked={removeServiceRoleKey} onChange={(e) => setRemoveServiceRoleKey(e.target.checked)} disabled={busy !== null} /> Remove saved service-role key
                    </label>
                    <label className="flex items-center gap-2 small">
                      <input type="checkbox" checked={removeDatabaseUrl} onChange={(e) => setRemoveDatabaseUrl(e.target.checked)} disabled={busy !== null} /> Remove saved database URL
                    </label>
                  </div>
                </details>

                <button type="submit" className="btn btn-block" disabled={busy !== null || (!url.trim() && !anonKey.trim() && !serviceRoleKey.trim() && !databaseUrl.trim() && !hasAnyRemove)}>
                  {busy === "save" ? "Validating & saving…" : "Save securely on server"}
                </button>
                {cfg.hasRuntimeOverrides ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-block btn-sm"
                    style={{ marginTop: 8 }}
                    disabled={busy !== null}
                    onClick={() => {
                      if (window.confirm("Remove the credentials saved from this admin panel? Environment variables (if set) stay in effect.")) post("clear");
                    }}
                  >
                    {busy === "clear" ? "Clearing…" : "Clear saved credentials"}
                  </button>
                ) : null}
              </form>
            </section>
          ) : null}

          {/* ---------------------------------------------------- instructions */}
          <section className="panel card-pad mb-3">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Setup instructions
            </h2>
            <ol className="small" style={{ paddingLeft: 18, margin: "8px 0 0", display: "grid", gap: 8 }}>
              <li>
                Create a project at <strong>supabase.com</strong> and open <strong>Project Settings → API</strong>. Copy the project URL, the <code>anon</code> public key and the <code>service_role</code> secret key.
              </li>
              <li>
                Open <strong>Project Settings → Database</strong> and copy the Postgres connection string (session pooler or direct). It is used as <code>DATABASE_URL</code>.
              </li>
              <li>
                Run the SQL migrations in order from the <code>supabase/migrations</code> folder in the SQL editor (or with the Supabase CLI). They create the schema, indexes and constraints, enable row-level security, and create the storage buckets.
              </li>
              <li>Enter the URL, keys and connection string in the form above and save. Use “Test connection” to re-run every check.</li>
              <li>
                If any bucket is missing, press “Create buckets if missing” (or re-run the storage migration). Then upload a product image to confirm Storage is live.
              </li>
            </ol>
            <div className="mt-2">
              <span className="eyebrow no-line tiny">Migration files</span>
              <div className="code-block" style={{ marginTop: 6 }}>
                {data.migrationFiles.join("\n")}
              </div>
            </div>
            <div className="mt-2">
              <span className="eyebrow no-line tiny">Environment variables (alternative to the form)</span>
              <div className="code-block" style={{ marginTop: 6 }}>
                {`NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key   # server only
DATABASE_URL=postgresql://postgres:...@db.your-project.supabase.co:5432/postgres`}
              </div>
              <p className="muted tiny" style={{ margin: "6px 0 0" }}>
                Set on the server:{" "}
                {[
                  ["URL", data.env.NEXT_PUBLIC_SUPABASE_URL],
                  ["anon key", data.env.SUPABASE_ANON_KEY],
                  ["service key", data.env.SUPABASE_SERVICE_ROLE_KEY],
                  ["DATABASE_URL", data.env.DATABASE_URL],
                ]
                  .map(([k, v]) => `${k}: ${v ? "set" : "not set"}`)
                  .join(" · ")}
              </p>
            </div>
            <div className="mt-2">
              <span className="eyebrow no-line tiny">Bucket names</span>
              <p className="small" style={{ margin: "4px 0 0" }}>
                Public media bucket: <code>{data.storage.mediaBucket}</code> · private documents bucket: <code>{data.storage.privateBucket}</code>
              </p>
            </div>
            <div className="notice warn mt-2 tiny">
              <strong>Security notes.</strong> The service-role key bypasses row-level security — it must never be exposed to the browser, committed to source control, pasted into chat, or stored in browser storage. Credentials entered here are encrypted at rest with the server&apos;s application secret and are only ever read by server code.
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
