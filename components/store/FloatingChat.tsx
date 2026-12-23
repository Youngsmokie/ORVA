"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { whatsappHref } from "@/lib/shared";
import { IconChat, IconClose, IconSend, IconWhatsApp } from "@/components/Icons";

type Msg = { id: string; senderType: "customer" | "ai" | "agent" | "system"; body: string; meta?: any; createdAt: string };
type Conv = { id: string; mode: "ai" | "human"; status: string; subject?: string };
type State = { conversation: Conv | null; messages: Msg[]; aiConfigured: boolean };

const GREETING = "Hi! I'm ORVA Assist. Ask me about products, stock, delivery, payments, returns or your orders — or ask for a human any time.";

export function FloatingChat({ signedIn, supportEmail, whatsappNumber }: { signedIn: boolean; supportEmail: string; whatsappNumber?: string }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<State | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [conv, setConv] = useState<Conv | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!loaded) {
      api<State>("/api/chat")
        .then((d) => {
          setLoaded(d);
          setConv(d.conversation);
          setMessages(d.messages || []);
          setAiConfigured(Boolean(d.aiConfigured));
        })
        .catch(() => setLoaded({ conversation: null, messages: [], aiConfigured: false }));
    }
  }, [open, loaded]);

  // Poll while waiting for a human agent reply.
  const poll = useCallback(async () => {
    try {
      const d = await api<State>("/api/chat");
      if (d.conversation) {
        setConv(d.conversation);
        setMessages(d.messages || []);
        setAiConfigured(Boolean(d.aiConfigured));
      }
    } catch {
      /* silent */
    }
  }, []);

  useEffect(() => {
    if (!open || !conv || conv.mode !== "human") {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    pollRef.current = setInterval(poll, 5000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [open, conv, poll]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages, typing, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("orva:open-chat", onOpen);
    return () => window.removeEventListener("orva:open-chat", onOpen);
  }, []);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    const optimistic: Msg = { id: `local-${Date.now()}`, senderType: "customer", body: message, createdAt: new Date().toISOString() };
    setMessages((m) => [...m, optimistic]);
    setText("");
    if (!signedIn && conv && conv.mode === "ai") setTyping(Boolean(aiConfigured));
    try {
      const d = await api<{ conversation: Conv; newMessages: Msg[]; awaitingAgent: boolean; aiConfigured: boolean }>("/api/chat", {
        method: "POST",
        json: { message, ...(conv ? {} : { name: name.trim(), email: email.trim() }) },
      });
      setConv(d.conversation);
      setMessages((prev) => {
        const withoutLocal = prev.filter((m) => m.id !== optimistic.id);
        const seen = new Set(withoutLocal.map((m) => m.id));
        return [...withoutLocal, ...d.newMessages.filter((m) => !seen.has(m.id))];
      });
      setAiConfigured(Boolean(d.aiConfigured));
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setText(message);
      setError(err instanceof Error ? err.message : "Message could not be sent. Please try again.");
    } finally {
      setTyping(false);
      setSending(false);
    }
  }

  async function handover() {
    try {
      setError(null);
      const d = await api<{ conversation: Conv; messages: Msg[] }>("/api/chat/handover", { method: "POST", json: {} });
      setConv(d.conversation);
      setMessages(d.messages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach the support team.");
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  const waLink = whatsappNumber ? whatsappHref(whatsappNumber, "Hello ORVA, I need help with an order.") : "";

  return (
    <>
      {open ? (
        <section className="chat-panel" aria-label="ORVA Assist support chat">
          <div className="chat-head">
            <span className="avatar">O</span>
            <div className="grow">
              <strong>ORVA Assist</strong>
              <span>{conv?.mode === "human" ? "Support team · human agent" : "AI shopping & support assistant"}</span>
            </div>
            <button type="button" aria-label="Close chat" onClick={() => setOpen(false)}>
              <IconClose size={20} />
            </button>
          </div>
          <div className="chat-body" ref={bodyRef}>
            <div className="chat-msg ai">{GREETING}</div>
            {messages.map((m) => (
              <div key={m.id} className={`chat-msg ${m.senderType === "customer" ? "customer" : m.senderType === "system" ? "system" : m.senderType === "agent" ? "agent" : "ai"}`}>
                {m.senderType === "agent" ? <strong style={{ display: "block", fontSize: "0.72rem", letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.7, marginBottom: 3 }}>ORVA Support</strong> : null}
                {m.body}
                {m.senderType === "ai" ? <small>{m.meta?.source === "ai" ? "AI assistant" : "Help guide"}</small> : null}
              </div>
            ))}
            {typing ? <div className="chat-typing">ORVA Assist is typing…</div> : null}
            {error ? <div className="error-block">{error}</div> : null}
          </div>
          {!conv && !signedIn ? (
            <div className="chat-guest-row">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" aria-label="Your name" maxLength={80} />
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email for follow-up" aria-label="Email address" type="email" maxLength={200} />
            </div>
          ) : null}
          <div className="chat-foot">
            <form onSubmit={send}>
              <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} placeholder={conv?.mode === "human" ? "Message the support team…" : "Ask about a product, delivery or your order…"} aria-label="Message" rows={1} maxLength={2000} />
              <button type="submit" className="chat-send" disabled={sending || !text.trim()} aria-label="Send message">
                <IconSend size={19} />
              </button>
            </form>
            <div className="chat-meta">
              <span>{conv?.mode === "human" ? "The support team will reply here." : aiConfigured ? "AI answers use verified ORVA data." : "Rules-based help guide."}</span>
              {conv && conv.status !== "resolved" && conv.mode === "ai" ? (
                <button type="button" className="chat-handover" onClick={handover}>
                  Talk to a human
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}
      {waLink ? (
        <a className="wa-fab" href={waLink} target="_blank" rel="noopener noreferrer" aria-label="Chat with ORVA on WhatsApp" title="Chat on WhatsApp">
          <IconWhatsApp size={27} />
        </a>
      ) : null}
      <button type="button" className="chat-fab" aria-label={open ? "Close support chat" : "Open support chat"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? <IconClose size={24} /> : <IconChat size={25} />}
        {!open ? <span className="dot" /> : null}
      </button>
      {supportEmail ? <span className="sr-only">Support email: {supportEmail}</span> : null}
    </>
  );
}
