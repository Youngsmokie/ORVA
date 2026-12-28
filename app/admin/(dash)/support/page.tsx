"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, timeAgo, ORDER_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Conv = {
  id: string;
  subject: string;
  status: string;
  mode: string;
  customerId: string | null;
  customerName: string;
  customerEmail: string | null;
  isGuest: boolean;
  assignedName: string | null;
  messageCount: number;
  lastMessage: string | null;
  lastSender: string | null;
  lastMessageAt: string;
  createdAt: string;
};
type Msg = { id: string; senderType: string; body: string; meta: any; createdAt: string };
type OrderLite = { id: string; orderNumber: string; status: string; paymentStatus: string; totalMinor: number; placedAt: string };
type Thread = Conv & { messages: Msg[]; recentOrders: OrderLite[] };
type Payload = {
  conversations: Conv[];
  thread: Thread | null;
  counts: { open: number; awaitingHuman: number; resolved: number; total: number };
};

const STATUS_TABS = [
  { k: "", label: "All" },
  { k: "open", label: "Open" },
  { k: "pending", label: "Pending" },
  { k: "resolved", label: "Resolved" },
];
const MODE_OPTS = [
  { k: "", label: "AI + human" },
  { k: "human", label: "Awaiting a person" },
  { k: "ai", label: "AI assisted" },
];

const SENDER_LABEL: Record<string, string> = { customer: "Customer", ai: "ORVA assistant", agent: "Support agent", system: "System" };

export default function AdminSupportPage() {
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const lastMsgIdRef = useRef<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selected;

  useEffect(() => {
    try {
      const c = new URLSearchParams(window.location.search).get("c");
      if (c) setSelected(c);
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const sp = new URLSearchParams();
        if (status) sp.set("status", status);
        if (mode) sp.set("mode", mode);
        if (search) sp.set("q", search);
        const cur = selectedRef.current;
        if (cur) sp.set("c", cur);
        const res = await api<Payload>(`/api/admin/support${sp.toString() ? `?${sp}` : ""}`);
        if (cur && !res.thread) {
          // Selected conversation no longer matches the filter — drop selection.
          selectedRef.current = null;
          setSelected(null);
        }
        setData(res);
        setError(null);
      } catch (err) {
        if (!silent) setError(err instanceof Error ? err.message : "Could not load the support inbox.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [status, mode, search],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const run = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      load(true);
    };
    const t = window.setInterval(run, 6000);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    const msgs = data?.thread?.messages || [];
    const last = msgs.length ? msgs[msgs.length - 1].id : null;
    if (last && last !== lastMsgIdRef.current) {
      lastMsgIdRef.current = last;
      endRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [data]);

  function pick(id: string) {
    setSelected(id);
    selectedRef.current = id;
    setReply("");
    lastMsgIdRef.current = null;
    load(true);
  }

  async function act(action: "send" | "resolve" | "reopen" | "assign_me" | "delete") {
    const id = selected;
    if (!id) return;
    if (action === "send") {
      const body = reply.trim();
      if (!body) return;
      setSending(true);
      try {
        await api("/api/admin/support", { method: "PATCH", json: { id, action, body } });
        setReply("");
        await load(true);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not send the reply.", "error");
      } finally {
        setSending(false);
      }
      return;
    }
    if (action === "delete") {
      if (!window.confirm("Are you sure you want to permanently delete this conversation and all its messages? This cannot be undone.")) {
        return;
      }
      setActing(action);
      try {
        const res = await api<{ message?: string }>("/api/admin/support", { method: "PATCH", json: { id, action } });
        toast(res.message || "Conversation deleted.", "success");
        selectedRef.current = null;
        setSelected(null);
        await load(true);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Action failed.", "error");
      } finally {
        setActing(null);
      }
      return;
    }
    setActing(action);
    try {
      const res = await api<{ message?: string }>("/api/admin/support", { method: "PATCH", json: { id, action } });
      toast(res.message || "Done.", "success");
      await load(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Action failed.", "error");
    } finally {
      setActing(null);
    }
  }

  const thread = data?.thread || null;
  const counts = data?.counts;
  const windowed = (data?.conversations || []).slice(0, 60);

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Customer care</span>
          <h1 className="serif">Support inbox.</h1>
          <p className="muted small">
            Every AI-assisted and human support conversation. Take over a chat, reply as ORVA, or close it. The inbox refreshes automatically every few seconds.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => load()} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="stat-grid mb-2">
        <div className="stat-card">
          <span className="stat-label">Open</span>
          <strong className="stat-value">{counts?.open ?? "—"}</strong>
          <span className="stat-sub">Unresolved conversations</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Awaiting a person</span>
          <strong className="stat-value">{counts?.awaitingHuman ?? "—"}</strong>
          <span className="stat-sub">Customer asked for a human</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Resolved</span>
          <strong className="stat-value">{counts?.resolved ?? "—"}</strong>
          <span className="stat-sub">Closed conversations</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Total</span>
          <strong className="stat-value">{counts?.total ?? "—"}</strong>
          <span className="stat-sub">All time</span>
        </div>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Conversation status">
          {STATUS_TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={status === t.k} className={`chip ${status === t.k ? "active" : ""}`} onClick={() => setStatus(t.k)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2 wrap items-center">
          <select className="select" style={{ maxWidth: 200, padding: "7px 12px", fontSize: "0.84rem" }} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Conversation mode">
            {MODE_OPTS.map((m) => (
              <option key={m.k} value={m.k}>
                {m.label}
              </option>
            ))}
          </select>
          <form
            className="input-group"
            style={{ width: 260 }}
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(q.trim());
            }}
          >
            <input className="input" placeholder="Customer, email or subject…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search conversations" />
            <button type="submit" className="btn btn-outline btn-sm">
              Search
            </button>
          </form>
        </div>
      </div>

      {error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={() => load()}>
            Retry
          </button>
        </div>
      ) : null}

      <div className="inbox">
        <div className="inbox-list" role="list" aria-label="Conversations">
          {loading && !data ? (
            <div className="inbox-empty">
              <span className="spinner" /> Loading…
            </div>
          ) : windowed.length === 0 ? (
            <div className="inbox-empty">
              <div>
                <strong>No conversations</strong>
                <p className="small muted">Customer chats and contact-form messages arrive here.</p>
              </div>
            </div>
          ) : (
            windowed.map((c) => (
              <button key={c.id} type="button" className={`inbox-item ${selected === c.id ? "active" : ""}`} onClick={() => pick(c.id)} role="listitem">
                <strong>
                  {c.subject || "Support conversation"}
                  {c.isGuest ? (
                    <span className="badge badge-muted" style={{ marginLeft: 6 }}>
                      guest
                    </span>
                  ) : null}
                </strong>
                <span className="preview" style={{ display: "block" }}>
                  {c.lastSender ? `${c.lastSender === "agent" ? "You: " : c.lastSender === "customer" ? "" : `${c.lastSender}: `}` : ""}
                  {c.lastMessage || "No messages yet"}
                </span>
                <span className="meta">
                  <span className={`badge badge-${badgeTone(c.status)}`}>{c.status}</span>
                  {c.mode === "human" ? <span className="badge badge-warn">human</span> : <span className="badge badge-info">ai</span>}
                  <span>{c.customerName || "Guest shopper"}</span>
                  <span>· {timeAgo(c.lastMessageAt)}</span>
                  <span>· {c.messageCount} msg</span>
                </span>
              </button>
            ))
          )}
        </div>

        <div className="inbox-thread">
          {!thread ? (
            <div className="inbox-empty">
              <div>
                <strong>Select a conversation</strong>
                <p className="small muted">Pick a conversation from the list to read the full thread and reply.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="inbox-thread-head">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong className="serif" style={{ fontSize: "1.2rem", fontWeight: 500, display: "block" }}>
                    {thread.subject || "Support conversation"}
                  </strong>
                  <span className="muted tiny">
                    {thread.customerName || "Guest shopper"}
                    {thread.customerEmail ? ` · ${thread.customerEmail}` : ""}
                    {thread.assignedName ? ` · assigned to ${thread.assignedName}` : " · unassigned"} · started {formatDateTime(thread.createdAt)}
                  </span>
                </div>
                <div className="flex gap-1 wrap items-center" style={{ justifyContent: "flex-end" }}>
                  <span className={`badge badge-${badgeTone(thread.status)}`}>{thread.status}</span>
                  {thread.mode === "human" ? <span className="badge badge-warn">human</span> : <span className="badge badge-info">ai</span>}
                  {thread.status !== "resolved" ? (
                    <>
                      {!thread.assignedName ? (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => act("assign_me")} disabled={acting !== null}>
                          {acting === "assign_me" ? "Assigning…" : "Assign to me"}
                        </button>
                      ) : null}
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => act("resolve")} disabled={acting !== null}>
                        {acting === "resolve" ? "Resolving…" : "Mark resolved"}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-sm" onClick={() => act("reopen")} disabled={acting !== null}>
                      {acting === "reopen" ? "Reopening…" : "Reopen conversation"}
                    </button>
                  )}
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => act("delete")} disabled={acting !== null}>
                    {acting === "delete" ? "Deleting…" : "Delete chat"}
                  </button>
                </div>
              </div>

              {thread.recentOrders && thread.recentOrders.length > 0 ? (
                <div className="flex gap-2 wrap items-center" style={{ padding: "8px 18px", borderBottom: "1px solid var(--line)", background: "#fff" }}>
                  <span className="eyebrow no-line tiny" style={{ marginRight: 4 }}>
                    Recent orders
                  </span>
                  {thread.recentOrders.map((o) => (
                    <Link key={o.id} href={`/admin/orders/${o.id}`} className="badge badge-muted" style={{ textDecoration: "none" }} title={`${ORDER_STATUS_LABEL[o.status] || o.status} · ${o.paymentStatus}`}>
                      {o.orderNumber} · {formatMoney(o.totalMinor)}
                    </Link>
                  ))}
                </div>
              ) : null}

              <div className="inbox-messages chat-body" style={{ maxHeight: "none" }}>
                {thread.messages.length === 0 ? (
                  <div className="inbox-empty">
                    <span className="muted small">No messages in this conversation yet.</span>
                  </div>
                ) : (
                  thread.messages.map((m) => {
                    const mine = m.senderType === "agent";
                    const cls = m.senderType === "system" ? "system" : m.senderType === "customer" ? "ai" : mine ? "customer" : "ai";
                    return (
                      <div key={m.id} className={`chat-msg ${cls}`} style={{ maxWidth: m.senderType === "system" ? "96%" : "82%" }}>
                        {m.senderType !== "system" ? (
                          <span className="tiny" style={{ display: "block", opacity: 0.65, marginBottom: 3, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase", fontSize: "0.62rem" }}>
                            {SENDER_LABEL[m.senderType] || m.senderType}
                          </span>
                        ) : null}
                        {m.body}
                        {m.meta && (m.meta.products || m.meta.orders || m.meta.usedAi === false || m.meta.handover) ? (
                          <span className="tiny" style={{ display: "block", opacity: 0.65, marginTop: 4 }}>
                            {Array.isArray(m.meta.products) && m.meta.products.length ? `Suggested: ${m.meta.products.map((p: any) => p.name).join(", ")}` : ""}
                            {Array.isArray(m.meta.orders) && m.meta.orders.length ? ` Orders: ${m.meta.orders.map((o: any) => o.orderNumber).join(", ")}` : ""}
                            {m.meta.usedAi === false && m.meta.fallbackReason ? ` Fallback: ${m.meta.fallbackReason}` : ""}
                          </span>
                        ) : null}
                        <small>{formatDateTime(m.createdAt)}</small>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <div className="inbox-compose">
                {thread.status === "resolved" ? (
                  <div className="notice warn small" style={{ margin: "0 0 10px" }}>
                    This conversation is resolved. Reopen it to reply to the customer.
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      act("send");
                    }}
                  >
                    <label className="tiny muted" htmlFor="support-reply" style={{ display: "block", marginBottom: 4 }}>
                      Reply as ORVA support{thread.mode === "ai" ? " — replying switches this conversation to human mode." : ""}
                    </label>
                    <textarea
                      id="support-reply"
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Write a helpful reply to the customer…"
                      maxLength={4000}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          e.preventDefault();
                          if (reply.trim() && !sending) act("send");
                        }
                      }}
                    />
                    <div className="flex between items-center gap-2" style={{ marginTop: 8 }}>
                      <span className="tiny muted">Ctrl/⌘ + Enter to send · {reply.length}/4000</span>
                      <button type="submit" className="btn btn-sm" disabled={sending || !reply.trim()}>
                        {sending ? "Sending…" : "Send reply"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
