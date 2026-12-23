"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ toasts --- */
type Toast = { id: number; message: string; kind: "info" | "success" | "error" };
const ToastCtx = createContext<{ push: (message: string, kind?: Toast["kind"]) => void }>({ push: () => undefined });
export function useToast() {
  return useContext(ToastCtx).push;
}

/* -------------------------------------------------------------------- cart --- */
type CartCtx = { count: number; version: number; setCount: (n: number) => void; refresh: () => Promise<void>; bump: () => void; openCart: () => void; registerOpenCart: (fn: () => void) => void };
const CartContext = createContext<CartCtx>({ count: 0, version: 0, setCount: () => undefined, refresh: async () => undefined, bump: () => undefined, openCart: () => undefined, registerOpenCart: () => undefined });
export function useCart() {
  return useContext(CartContext);
}

export function CartCountSync({ count }: { count: number }) {
  const { setCount } = useCart();
  useEffect(() => {
    setCount(count);
  }, [count, setCount]);
  return null;
}

export function Providers({ children, initialCartCount = 0 }: { children: React.ReactNode; initialCartCount?: number }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [count, setCount] = useState(initialCartCount);
  const [version, setVersion] = useState(0);
  const openRef = useRef<() => void>(() => undefined);
  const idRef = useRef(1);

  const push = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = idRef.current++;
    setToasts((t) => [...t.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6500 : 4200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/cart", { credentials: "same-origin" });
      const data = await res.json();
      if (res.ok && data?.cart) {
        setCount(Number(data.cart.itemCount || 0));
        setVersion((v) => v + 1);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const openCart = useCallback(() => openRef.current(), []);
  const registerOpenCart = useCallback((fn: () => void) => {
    openRef.current = fn;
  }, []);

  // Keep the header badge fresh when tabs regain focus.
  useEffect(() => {
    const onFocus = () => {
      refresh().catch(() => undefined);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const cartValue = useMemo(() => ({ count, version, setCount, refresh, bump, openCart, registerOpenCart }), [count, version, refresh, bump, openCart, registerOpenCart]);

  return (
    <ToastCtx.Provider value={{ push }}>
      <CartContext.Provider value={cartValue}>
        {children}
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>
              <span className="grow">{t.message}</span>
              <button type="button" aria-label="Dismiss" onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}>
                ×
              </button>
            </div>
          ))}
        </div>
      </CartContext.Provider>
    </ToastCtx.Provider>
  );
}
