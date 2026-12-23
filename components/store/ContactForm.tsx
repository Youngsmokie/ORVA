"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";

export function ContactForm() {
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("General enquiry");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ message: string }>("/api/contact", { method: "POST", json: { name, email, subject, message } });
      setSent(res.message);
      toast("Message sent.", "success");
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your message.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="panel card-pad text-center" style={{ textAlign: "center" }}>
        <span className="check-dot good" style={{ width: 54, height: 54, margin: "0 auto 12px" }}>✓</span>
        <h2 className="serif" style={{ fontWeight: 500, margin: "0 0 6px" }}>
          Message received.
        </h2>
        <p className="muted small">{sent}</p>
        <div className="flex gap-2 wrap" style={{ justifyContent: "center" }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSent(null)}>
            Send another message
          </button>
          <button type="button" className="btn btn-sm" onClick={() => window.dispatchEvent(new Event("orva:open-chat"))}>
            Open live chat
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="panel card-pad" noValidate>
      <h2 className="serif" style={{ fontSize: "1.8rem", fontWeight: 500, marginTop: 0 }}>
        Send us a message
      </h2>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}
      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="ct-name">
            Your name
          </label>
          <input id="ct-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} required />
        </div>
        <div className="field">
          <label className="label" htmlFor="ct-email">
            Email address
          </label>
          <input id="ct-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={160} required />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="ct-subject">
          What is it about?
        </label>
        <select id="ct-subject" className="select" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option>General enquiry</option>
          <option>Order or delivery</option>
          <option>Returns or refunds</option>
          <option>Payment issue</option>
          <option>Product question</option>
          <option>Selling on ORVA</option>
          <option>Privacy request</option>
          <option>Something else</option>
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="ct-msg">
          Message
        </label>
        <textarea id="ct-msg" className="input" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} required placeholder="Tell us what you need — include an order number if it's about an order." />
      </div>
      <button type="submit" className="btn" disabled={busy}>
        {busy ? "Sending…" : "Send message"}
      </button>
      <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
        We&apos;ll reply by email. Don&apos;t include full card details or passwords in messages.
      </p>
    </form>
  );
}

export function ChatLauncher({ label = "Start a live chat", className = "btn" }: { label?: string; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("orva:open-chat"))}>
      {label}
    </button>
  );
}
