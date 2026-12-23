"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatMoney } from "@/lib/shared";

type Props = { params: Record<string, string>; sort: string; min?: string; max?: string; total: number; maxPriceMinor: number };

function build(base: Record<string, string>, patch: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) {
    if (v !== undefined && v !== "") sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function ShopSort({ params, sort }: { params: Record<string, string>; sort: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 small muted">
      <span className="nowrap">Sort by</span>
      <select className="select" aria-label="Sort products" value={sort} onChange={(e) => router.push(`/shop${build(params, { sort: e.target.value, page: undefined })}`)} style={{ width: "auto", padding: "0.5rem 0.8rem" }}>
        <option value="popular">Most popular</option>
        <option value="newest">Newest first</option>
        <option value="price_asc">Price: low to high</option>
        <option value="price_desc">Price: high to low</option>
        <option value="rating">Top rated</option>
        <option value="discount">Biggest savings</option>
      </select>
    </label>
  );
}

export function PriceFilter({ params, min, max, maxPriceMinor }: { params: Record<string, string>; min?: string; max?: string; maxPriceMinor: number }) {
  const router = useRouter();
  const [lo, setLo] = useState(min || "");
  const [hi, setHi] = useState(max || "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/shop${build(params, { min: lo.trim(), max: hi.trim(), page: undefined })}`);
      }}
    >
      <div className="input-group" style={{ marginBottom: 8 }}>
        <input className="input" inputMode="decimal" placeholder={`Min (${formatMoney(0)})`} value={lo} onChange={(e) => setLo(e.target.value.replace(/[^\d.]/g, ""))} aria-label="Minimum price in GHS" />
        <input className="input" inputMode="decimal" placeholder={`Max (${formatMoney(maxPriceMinor)})`} value={hi} onChange={(e) => setHi(e.target.value.replace(/[^\d.]/g, ""))} aria-label="Maximum price in GHS" />
      </div>
      <button type="submit" className="btn btn-sm btn-outline btn-block">
        Apply price
      </button>
    </form>
  );
}

export function ShopSearchBox({ params, q }: { params: Record<string, string>; q?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(q || "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/shop${build(params, { q: value.trim(), page: undefined })}`);
      }}
    >
      <div className="input-group">
        <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Search within shop…" aria-label="Search within shop" />
        <button type="submit" className="btn btn-sm">
          Search
        </button>
      </div>
    </form>
  );
}
