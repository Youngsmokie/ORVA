"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { IconCheck, IconClose, IconSearch, Stars } from "@/components/Icons";
import { formatMoney } from "@/lib/shared";

type ParamMap = Record<string, string>;
type CategoryOption = { id: string; name: string; slug: string; productCount: number; description?: string | null };
type VendorOption = { id: string; name: string; slug: string; productCount: number };
type MenuName = "sort" | "price" | "collection" | "availability" | "rating" | "seller";
type PriceScope = "desktop" | "sheet";

type Props = {
  params: ParamMap;
  q?: string;
  min?: string;
  max?: string;
  maxPriceMinor: number;
  resultCount: number;
  categories: CategoryOption[];
  vendors: VendorOption[];
};

const SORT_OPTIONS = [
  { value: "popular", label: "Most popular" },
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "rating", label: "Top rated" },
  { value: "discount", label: "Biggest savings" },
];

const RATING_OPTIONS = ["4", "3", "2"];
const PRICE_RE = /^\d+(\.\d{1,2})?$/;

function buildQuery(base: ParamMap, patch: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  const merged: Record<string, string | undefined> = { ...base, ...patch };
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function shopHref(base: ParamMap, patch: Record<string, string | undefined>): string {
  return `/shop${buildQuery(base, patch)}`;
}

function moneyValue(v: string | undefined): string | null {
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return formatMoney(Math.round(n * 100), { currency: "GHS" });
}

function priceSummary(min?: string, max?: string): string | null {
  const lo = moneyValue(min);
  const hi = moneyValue(max);
  if (lo && hi) return `${lo} – ${hi}`;
  if (lo) return `From ${lo}`;
  if (hi) return `Up to ${hi}`;
  return null;
}

function Chevron() {
  return (
    <svg className="shop-dd-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function OptionRow({
  selected,
  label,
  sub,
  right,
  onClick,
}: {
  selected: boolean;
  label: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`shop-dd-option ${selected ? "is-selected" : ""}`} aria-pressed={selected} onClick={onClick}>
      <span className="shop-dd-check" aria-hidden="true">
        {selected ? <IconCheck size={13} /> : null}
      </span>
      <span className="shop-dd-option-copy">
        <span className="shop-dd-option-label">{label}</span>
        {sub ? <span className="shop-dd-option-sub">{sub}</span> : null}
      </span>
      {right ? <span className="shop-dd-option-right">{right}</span> : null}
    </button>
  );
}

export function ShopDiscovery({ params, q, min, max, maxPriceMinor, resultCount, categories, vendors }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const targetHrefRef = useRef<string | null>(null);
  const [open, setOpen] = useState<MenuName | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSortOpen, setMobileSortOpen] = useState(false);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  const [query, setQuery] = useState(q || "");
  const [lo, setLo] = useState(min || "");
  const [hi, setHi] = useState(max || "");
  const [priceError, setPriceError] = useState<string | null>(null);

  const category = params.category;
  const vendor = params.vendor;
  const sale = params.sale === "1";
  const featured = params.featured === "1";
  const inStock = params.stock === "1";
  const seller = params.seller === "vendor" ? "vendor" : undefined;
  const rating = params.rating && RATING_OPTIONS.includes(params.rating) ? params.rating : undefined;

  const activeCategory = categories.find((c) => c.slug === category);
  const activeVendor = vendors.find((v) => v.slug === vendor);
  const currentSort = SORT_OPTIONS.find((o) => o.value === (params.sort || "popular")) || SORT_OPTIONS[0];

  // Keep the inputs in step with URL changes (back/forward, chips, reset links).
  useEffect(() => {
    setQuery(q || "");
    setLo(min || "");
    setHi(max || "");
    setPriceError(null);
  }, [q, min, max]);

  // Clear the loading state once the router has committed the navigation we requested.
  useEffect(() => {
    const target = targetHrefRef.current;
    if (!target) return;
    const current = window.location.pathname + window.location.search;
    if (current === target) {
      targetHrefRef.current = null;
      setPending(false);
    }
  }, [params]);

  const navigate = useCallback(
    (patch: Record<string, string | undefined>, opts: { closeSheet?: boolean } = {}) => {
      setOpen(null);
      if (opts.closeSheet) setMobileOpen(false);
      const href = shopHref(params, patch);
      const current = window.location.pathname + window.location.search;
      if (href === current) {
        targetHrefRef.current = null;
        setPending(false);
        return;
      }
      targetHrefRef.current = href;
      setPending(true);
      router.push(href, { scroll: false });
    },
    [params, router],
  );

  const closeMenus = useCallback(() => {
    setOpen(null);
    setMobileOpen(false);
  }, []);

  // Close desktop dropdowns on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (filterBarRef.current?.contains(target) || sortRef.current?.contains(target)) return;
      setOpen(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Keep the open dropdown inside the visible viewport: clamp its height/scroll and its
  // horizontal offset against the trigger, and re-check if the page is scrolled or resized.
  useLayoutEffect(() => {
    if (!open) return;
    const root = open === "sort" ? sortRef.current : filterBarRef.current;
    const trigger = root?.querySelector<HTMLButtonElement>(`[aria-controls="${uid}-${open}-panel"]`);
    const panel = document.getElementById(`${uid}-${open}-panel`);
    if (!trigger || !panel) return;
    const position = () => {
      panel.style.removeProperty("max-height");
      panel.style.removeProperty("margin-left");
      panel.style.removeProperty("overflow-y");
      const rect = trigger.getBoundingClientRect();
      const top = rect.bottom + 10;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      panel.style.maxHeight = `${Math.max(180, vh - top - 14)}px`;
      panel.style.overflowY = "auto";
      const pr = panel.getBoundingClientRect();
      let shift = 0;
      if (pr.right > vw - 12) shift = vw - 12 - pr.right;
      if (pr.left + shift < 12) shift = 12 - pr.left;
      if (shift) panel.style.marginLeft = `${Math.round(shift)}px`;
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, uid]);

  // Mobile sheets: lock page scroll, close on Escape, release on unmount.
  useEffect(() => {
    if (!mobileOpen && !mobileSortOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setMobileSortOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen, mobileSortOpen]);

  // If the viewport grows to desktop while a sheet is open, close it.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 861px)");
    const onChange = () => {
      if (mq.matches) {
        setMobileOpen(false);
        setMobileSortOpen(false);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    navigate({ q: query.trim() || undefined, page: undefined }, { closeSheet: true });
  }

  function cleanPriceInput(value: string): string {
    return value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 12);
  }

  function validatePrice(): { min?: string; max?: string } | null {
    const a = lo.trim();
    const b = hi.trim();
    if (a && !PRICE_RE.test(a)) {
      setPriceError("Enter a valid minimum price (for example 50 or 99.50).");
      return null;
    }
    if (b && !PRICE_RE.test(b)) {
      setPriceError("Enter a valid maximum price (for example 200 or 499.99).");
      return null;
    }
    const na = a === "" ? undefined : Number(a);
    const nb = b === "" ? undefined : Number(b);
    if ((na !== undefined && !Number.isFinite(na)) || (nb !== undefined && !Number.isFinite(nb))) {
      setPriceError("Enter a valid price.");
      return null;
    }
    if (na !== undefined && nb !== undefined && na > nb) {
      setPriceError("Minimum price cannot be greater than maximum price.");
      return null;
    }
    setPriceError(null);
    return { min: na !== undefined ? String(na) : undefined, max: nb !== undefined ? String(nb) : undefined };
  }

  function applyPrice(e: FormEvent) {
    e.preventDefault();
    const values = validatePrice();
    if (!values) return;
    navigate({ min: values.min, max: values.max, page: undefined }, { closeSheet: true });
  }

  function clearPrice() {
    setLo("");
    setHi("");
    setPriceError(null);
    if (min || max) {
      navigate({ min: undefined, max: undefined, page: undefined }, { closeSheet: true });
    }
  }

  function clearAll() {
    setLo("");
    setHi("");
    setPriceError(null);
    setQuery("");
    navigate(
      {
        q: undefined,
        category: undefined,
        vendor: undefined,
        min: undefined,
        max: undefined,
        sale: undefined,
        featured: undefined,
        stock: undefined,
        seller: undefined,
        rating: undefined,
        page: undefined,
      },
      { closeSheet: true },
    );
  }

  const removePrice = useCallback(() => {
    setLo("");
    setHi("");
    setPriceError(null);
    navigate({ min: undefined, max: undefined, page: undefined });
  }, [navigate]);

  type ActiveChip = { key: string; label: string; remove: () => void };

  const activeChips = useMemo<ActiveChip[]>(() => {
    const chips: ActiveChip[] = [];
    if (q) chips.push({ key: "q", label: `Search: “${q}”`, remove: () => navigate({ q: undefined, page: undefined }) });
    if (category || activeCategory) {
      chips.push({ key: "category", label: `Category: ${activeCategory?.name || category}`, remove: () => navigate({ category: undefined, page: undefined }) });
    }
    if (sale || featured) {
      chips.push({
        key: "collection",
        label: `Collection: ${featured ? "Featured pieces" : "On sale"}`,
        remove: () => navigate({ sale: undefined, featured: undefined, page: undefined }),
      });
    }
    const priceLabel = priceSummary(min, max);
    if (priceLabel) chips.push({ key: "price", label: `Price: ${priceLabel}`, remove: removePrice });
    if (inStock) chips.push({ key: "stock", label: "Availability: In stock only", remove: () => navigate({ stock: undefined, page: undefined }) });
    if (rating) chips.push({ key: "rating", label: `Rating: ${rating}★ & up`, remove: () => navigate({ rating: undefined, page: undefined }) });
    if (seller) chips.push({ key: "seller", label: "Seller: Independent vendors", remove: () => navigate({ seller: undefined, page: undefined }) });
    if (vendor) chips.push({ key: "vendor", label: `Seller: ${activeVendor?.name || vendor}`, remove: () => navigate({ vendor: undefined, page: undefined }) });
    return chips;
  }, [q, category, activeCategory, sale, featured, min, max, inStock, rating, seller, vendor, activeVendor, navigate, removePrice]);

  const hasActiveFilters = activeChips.length > 0;
  const priceLabel = priceSummary(min, max);
  const collectionLabel = featured ? "Featured pieces" : sale ? "On sale" : null;
  const availabilityLabel = inStock ? "In stock only" : null;
  const ratingLabelText = rating ? `${rating}★ & up` : null;
  const sellerLabel = activeVendor?.name ?? (seller === "vendor" ? "Independent vendors" : null);

  const heading = q
    ? `Results for “${q}”`
    : activeCategory
      ? activeCategory.name
      : activeVendor
        ? activeVendor.name
        : featured
          ? "Featured Pieces"
          : sale
            ? "On Sale"
            : "All Products";
  const subcopy = q
    ? "Matching pieces from across the ORVA marketplace."
    : activeCategory?.description || (activeVendor ? "Explore pieces from this ORVA vendor." : "Considered essentials from ORVA and independent vendors.");

  function triggerClass(name: MenuName, active: boolean): string {
    return `shop-dd-trigger ${open === name ? "is-open" : ""} ${active ? "is-active" : ""}`;
  }

  function toggleMenu(name: MenuName) {
    setOpen((cur) => (cur === name ? null : name));
  }

  function selectCollection(next: "sale" | "featured" | null) {
    if (next === "sale") {
      navigate({ sale: sale ? undefined : "1", featured: undefined, page: undefined });
    } else if (next === "featured") {
      navigate({ featured: featured ? undefined : "1", sale: undefined, page: undefined });
    } else {
      navigate({ sale: undefined, featured: undefined, page: undefined });
    }
  }

  function selectAvailability(nextStock: boolean) {
    navigate({ stock: nextStock ? (inStock ? undefined : "1") : undefined, page: undefined });
  }

  function selectRating(next: string | null) {
    navigate({ rating: next ? (rating === next ? undefined : next) : undefined, page: undefined });
  }

  function selectSeller(next: { seller?: "vendor"; vendor?: string }) {
    navigate({ seller: next.seller, vendor: next.vendor, page: undefined });
  }

  const priceForm = (scope: PriceScope) => (
    <form className="shop-price-form" onSubmit={applyPrice} noValidate>
      <div className="shop-price-fields">
        <label className="shop-price-field" htmlFor={`${uid}-min-${scope}`}>
          <span>Minimum price</span>
          <span className="shop-price-control">
            <span className="shop-price-currency" aria-hidden="true">GH₵</span>
            <input
              id={`${uid}-min-${scope}`}
              className="shop-price-input"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={lo}
              onChange={(e) => {
                setLo(cleanPriceInput(e.target.value));
                setPriceError(null);
              }}
              aria-label="Minimum price in Ghana Cedis"
              aria-invalid={Boolean(priceError)}
            />
          </span>
        </label>
        <label className="shop-price-field" htmlFor={`${uid}-max-${scope}`}>
          <span>Maximum price</span>
          <span className="shop-price-control">
            <span className="shop-price-currency" aria-hidden="true">GH₵</span>
            <input
              id={`${uid}-max-${scope}`}
              className="shop-price-input"
              inputMode="decimal"
              autoComplete="off"
              placeholder={String(Math.max(1, Math.round(maxPriceMinor / 100)))}
              value={hi}
              onChange={(e) => {
                setHi(cleanPriceInput(e.target.value));
                setPriceError(null);
              }}
              aria-label="Maximum price in Ghana Cedis"
              aria-invalid={Boolean(priceError)}
            />
          </span>
        </label>
      </div>
      {priceError ? (
        <p className="shop-price-error" role="alert">
          {priceError}
        </p>
      ) : null}
      <div className="shop-price-actions">
        <button type="submit" className="btn btn-sm shop-price-apply">
          Apply price
        </button>
        <button type="button" className="shop-clear-price" onClick={clearPrice}>
          Clear price
        </button>
      </div>
      <p className="shop-dd-hint">Prices in Ghana Cedis (GH₵). Minimum and maximum are inclusive.</p>
    </form>
  );

  const sellerOptions = (
    <>
      <OptionRow selected={!seller && !vendor} label="All sellers" sub="ORVA and every approved vendor" onClick={() => selectSeller({})} />
      <div className="shop-dd-divider" role="separator" />
      <OptionRow
        selected={seller === "vendor"}
        label="Independent vendors"
        sub="Approved third-party sellers only"
        onClick={() => selectSeller({ seller: seller === "vendor" ? undefined : "vendor" })}
      />
      {vendors.length > 0 ? (
        <>
          <div className="shop-dd-section-label">Vendors</div>
          <div className="shop-dd-scroll">
            {vendors.map((v) => (
              <OptionRow
                key={v.id}
                selected={vendor === v.slug}
                label={v.name}
                right={<span className="shop-dd-count">{v.productCount}</span>}
                onClick={() => selectSeller({ vendor: vendor === v.slug ? undefined : v.slug })}
              />
            ))}
          </div>
        </>
      ) : null}
    </>
  );

  const collectionOptions = (
    <>
      <OptionRow selected={!sale && !featured} label="All pieces" sub="No collection filter" onClick={() => selectCollection(null)} />
      <div className="shop-dd-divider" role="separator" />
      <OptionRow
        selected={sale}
        label="On sale"
        sub="Pieces with a current markdown"
        onClick={() => selectCollection("sale")}
      />
      <OptionRow
        selected={featured}
        label="Featured pieces"
        sub="Curated by ORVA"
        onClick={() => selectCollection("featured")}
      />
    </>
  );

  const availabilityOptions = (
    <>
      <OptionRow selected={!inStock} label="All products" sub="In stock and out of stock pieces" onClick={() => selectAvailability(false)} />
      <div className="shop-dd-divider" role="separator" />
      <OptionRow selected={inStock} label="In stock only" sub="Ready to add to your bag" onClick={() => selectAvailability(true)} />
    </>
  );

  const ratingOptions = (
    <>
      <OptionRow selected={!rating} label="Any rating" sub="Show every rating" onClick={() => selectRating(null)} />
      <div className="shop-dd-divider" role="separator" />
      {RATING_OPTIONS.map((val) => (
        <OptionRow
          key={val}
          selected={rating === val}
          label={
            <span className="shop-rating-option">
              <Stars value={Number(val)} size={13} />
              <span>{val} &amp; up</span>
            </span>
          }
          onClick={() => selectRating(val)}
        />
      ))}
    </>
  );

  return (
    <>
      <header className="shop-hero">
        <img className="shop-hero-art" src="/images/hero-vase.jpg" alt="" aria-hidden="true" />
        <div className="container shop-hero-inner">
          <nav className="breadcrumbs shop-breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Shop</span>
            {activeCategory ? (
              <>
                <span>/</span> <span>{activeCategory.name}</span>
              </>
            ) : null}
          </nav>
          <div className="shop-hero-copy">
            <div>
              <span className="eyebrow on-dark shop-hero-eyebrow">The ORVA Marketplace</span>
              <h1 className="shop-hero-title">Shop with confidence.</h1>
              <p className="shop-hero-sub">
                Premium quality, timeless style. Every piece is reviewed before it reaches your door, from ORVA and trusted independent vendors.
              </p>
            </div>
            <form className="shop-search" role="search" onSubmit={submitSearch} aria-label="Search the shop">
              <span className="shop-search-icon" aria-hidden="true">
                <IconSearch size={20} />
              </span>
              <input
                className="shop-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products, brands, and categories…"
                aria-label="Search all products"
                autoComplete="off"
              />
              {query ? (
                <button
                  type="button"
                  className="shop-search-clear"
                  aria-label="Clear search text"
                  onClick={() => {
                    setQuery("");
                    if (q) navigate({ q: undefined, page: undefined });
                  }}
                >
                  <IconClose size={16} />
                </button>
              ) : null}
              <button type="submit" className="btn shop-search-btn">
                <IconSearch size={17} />
                <span>Search</span>
              </button>
            </form>
            <div className="shop-search-meta">
              <span>Popular:</span>
              {["Home & Living", "Electronics", "Gifts"].map((label) => {
                const match = categories.find((c) => c.name.toLowerCase() === label.toLowerCase());
                return match ? (
                  <button key={match.id} type="button" className="shop-quick-link" onClick={() => navigate({ category: match.slug, q: undefined, page: undefined })}>
                    {match.name}
                  </button>
                ) : null;
              })}
            </div>
          </div>
        </div>
      </header>

      <section className="shop-discovery" aria-label="Product filters and navigation">
        <div className="container">
          {/* Category navigation */}
          <nav className="shop-cat-nav" aria-label="Product categories">
            <div className="shop-cat-scroll">
              <Link href={shopHref(params, { category: undefined, page: undefined })} className={`shop-cat-tab ${!category ? "is-active" : ""}`} aria-current={!category ? "page" : undefined}>
                <span>All Products</span>
              </Link>
              {categories.map((c) => (
                <Link
                  key={c.id}
                  href={shopHref(params, { category: c.slug, page: undefined })}
                  className={`shop-cat-tab ${category === c.slug ? "is-active" : ""}`}
                  aria-current={category === c.slug ? "page" : undefined}
                >
                  <span>{c.name}</span>
                </Link>
              ))}
            </div>
          </nav>

          {hasActiveFilters ? (
            <div className="shop-filter-shell shop-filter-shell--chips">
              <div className="container shop-active-row" aria-label="Active filters">
                <span className="shop-active-label">Active</span>
                {activeChips.map((chip) => (
                  <button key={chip.key} type="button" className="shop-chip" onClick={chip.remove} aria-label={`Remove filter: ${chip.label}`}>
                    <span>{chip.label}</span>
                    <span className="shop-chip-x" aria-hidden="true">
                      <IconClose size={12} />
                    </span>
                  </button>
                ))}
                <button type="button" className="shop-clear-all" onClick={clearAll}>
                  Clear all
                </button>
              </div>
            </div>
          ) : null}

          {/* Desktop horizontal filter bar */}
          <div className="shop-filter-shell shop-filter-shell--bar">
            <div className="shop-filter-bar" ref={filterBarRef}>
              <div className="shop-filter-triggers">
                <div className="shop-dd">
                  <button type="button" className={`shop-dd-trigger shop-filter-trigger ${open === "price" ? "is-open" : ""} ${priceLabel ? "is-active" : ""}`} aria-haspopup="true" aria-expanded={open === "price"} aria-controls={`${uid}-price-panel`} onClick={() => toggleMenu("price")}>
                    <span className="shop-dd-label">Price</span>
                    <span className="shop-dd-value">{priceLabel || "Any price"}</span>
                    <Chevron />
                  </button>
                  <div className="shop-dd-panel shop-dd-panel--price" id={`${uid}-price-panel`} hidden={open !== "price"} role="dialog" aria-label="Filter by price">
                    {priceForm("desktop")}
                  </div>
                </div>

                <div className="shop-dd">
                  <button type="button" className={`shop-dd-trigger shop-filter-trigger ${open === "collection" ? "is-open" : ""} ${collectionLabel ? "is-active" : ""}`} aria-haspopup="true" aria-expanded={open === "collection"} aria-controls={`${uid}-collection-panel`} onClick={() => toggleMenu("collection")}>
                    <span className="shop-dd-label">Collection</span>
                    <span className="shop-dd-value">{collectionLabel || "All pieces"}</span>
                    <Chevron />
                  </button>
                  <div className="shop-dd-panel shop-dd-panel--collection" id={`${uid}-collection-panel`} hidden={open !== "collection"} role="dialog" aria-label="Filter by collection">
                    <div className="shop-dd-heading">Collection</div>
                    {collectionOptions}
                    {hasActiveFilters ? (
                      <button type="button" className="shop-dd-footer-btn" onClick={clearAll}>
                        Clear all filters
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="shop-dd">
                  <button type="button" className={`shop-dd-trigger shop-filter-trigger ${open === "availability" ? "is-open" : ""} ${availabilityLabel ? "is-active" : ""}`} aria-haspopup="true" aria-expanded={open === "availability"} aria-controls={`${uid}-availability-panel`} onClick={() => toggleMenu("availability")}>
                    <span className="shop-dd-label">Availability</span>
                    <span className="shop-dd-value">{availabilityLabel || "All products"}</span>
                    <Chevron />
                  </button>
                  <div className="shop-dd-panel shop-dd-panel--availability" id={`${uid}-availability-panel`} hidden={open !== "availability"} role="dialog" aria-label="Filter by availability">
                    <div className="shop-dd-heading">Availability</div>
                    {availabilityOptions}
                  </div>
                </div>

                <div className="shop-dd">
                  <button type="button" className={`shop-dd-trigger shop-filter-trigger ${open === "rating" ? "is-open" : ""} ${ratingLabelText ? "is-active" : ""}`} aria-haspopup="true" aria-expanded={open === "rating"} aria-controls={`${uid}-rating-panel`} onClick={() => toggleMenu("rating")}>
                    <span className="shop-dd-label">Rating</span>
                    <span className="shop-dd-value">{ratingLabelText || "Any rating"}</span>
                    <Chevron />
                  </button>
                  <div className="shop-dd-panel shop-dd-panel--rating" id={`${uid}-rating-panel`} hidden={open !== "rating"} role="dialog" aria-label="Filter by customer rating">
                    <div className="shop-dd-heading">Customer rating</div>
                    {ratingOptions}
                  </div>
                </div>

                <div className="shop-dd shop-dd--seller">
                  <button type="button" className={`shop-dd-trigger shop-filter-trigger ${open === "seller" ? "is-open" : ""} ${sellerLabel ? "is-active" : ""}`} aria-haspopup="true" aria-expanded={open === "seller"} aria-controls={`${uid}-seller-panel`} onClick={() => toggleMenu("seller")}>
                    <span className="shop-dd-label">Seller</span>
                    <span className="shop-dd-value">{sellerLabel || "All sellers"}</span>
                    <Chevron />
                  </button>
                  <div className="shop-dd-panel shop-dd-panel--seller" id={`${uid}-seller-panel`} hidden={open !== "seller"} role="dialog" aria-label="Filter by seller">
                    <div className="shop-dd-heading">Seller</div>
                    {sellerOptions}
                  </div>
                </div>

                {hasActiveFilters ? (
                  <button type="button" className="shop-clear-all shop-clear-all--bar" onClick={clearAll}>
                    Clear all
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Mobile filter bar */}
          <div className="shop-mobile-bar">
            <button type="button" className="shop-mobile-filter-btn" onClick={() => setMobileOpen(true)} aria-haspopup="dialog" aria-expanded={mobileOpen}>
              <span className="shop-mobile-filter-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M4 7h16M7 12h10M10 17h4" />
                </svg>
              </span>
              Filters
              {hasActiveFilters ? <span className="shop-mobile-count">{activeChips.length}</span> : null}
            </button>
            <div className="shop-mobile-sort">
              <label className="shop-sort-mobile-label" htmlFor={`${uid}-sort-mobile`}>Sort</label>
              <select
                id={`${uid}-sort-mobile`}
                className="shop-sort-mobile-select"
                aria-label="Sort products"
                value={params.sort || "popular"}
                onChange={(e) => navigate({ sort: e.target.value === "popular" ? undefined : e.target.value, page: undefined }, { closeSheet: true })}
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Results header: count, title and desktop sort */}
          <div className="shop-results-head">

          {/* Floating toolbar for mobile - visible only on small screens */}
          <div className="shop-floating-toolbar" role="navigation" aria-label="Sort and filters">
            <div className="shop-float-actions">
              <button type="button" className="shop-float-sort" onClick={() => setMobileSortOpen(true)} aria-haspopup="listbox" aria-expanded={mobileSortOpen}>
                <span className="shop-float-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 10l4-4 4 4M8 14l4 4 4-4" />
                  </svg>
                </span>
                Sort
              </button>
              <span className="shop-float-divider" aria-hidden="true" />
              <button type="button" className="shop-float-filters" onClick={() => setMobileOpen(true)} aria-haspopup="dialog">
                <span className="shop-float-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16l-6 8v6l-4 2v-8L4 4z" />
                  </svg>
                </span>
                Filters
              </button>
            </div>
            {hasActiveFilters && <span className="shop-float-count">{activeChips.length}</span>}
          </div>

          <div className="shop-results-title">
            <h2>{heading}</h2>
              <p className="shop-results-sub">
                <span className="shop-count-strong">{resultCount}</span> product{resultCount === 1 ? "" : "s"}
                {subcopy ? <span className="shop-results-dot"> · </span> : null}
                {subcopy ? <span className="shop-results-copy">{subcopy}</span> : null}
              </p>
            </div>
            <div className="shop-results-actions">
              {pending ? (
                <span className="shop-loading" role="status" aria-live="polite">
                  <span className="shop-loading-dot" aria-hidden="true" /> Updating…
                </span>
              ) : null}
              <div className="shop-sort" ref={sortRef}>
                <button
                  type="button"
                  className={`shop-dd-trigger shop-sort-trigger ${open === "sort" ? "is-open" : ""}`}
                  aria-haspopup="listbox"
                  aria-expanded={open === "sort"}
                  aria-controls={`${uid}-sort-panel`}
                  onClick={() => toggleMenu("sort")}
                >
                  <span className="shop-dd-label">Sort by</span>
                  <span className="shop-dd-value">{currentSort.label}</span>
                  <Chevron />
                </button>
                <div className="shop-dd-panel shop-dd-panel--sort" id={`${uid}-sort-panel`} hidden={open !== "sort"} role="listbox" aria-label="Sort products">
                  {SORT_OPTIONS.map((o) => {
                    const selected = o.value === (params.sort || "popular");
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`shop-dd-option ${selected ? "is-selected" : ""}`}
                        onClick={() => navigate({ sort: o.value === "popular" ? undefined : o.value, page: undefined })}
                      >
                        <span className="shop-dd-check" aria-hidden="true">
                          {selected ? <IconCheck size={13} /> : null}
                        </span>
                        <span className="shop-dd-option-copy">
                          <span className="shop-dd-option-label">{o.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Floating toolbar mobile sort bottom sheet */}
          <div className="shop-sheet-layer" hidden={!mobileSortOpen} onClick={() => setMobileSortOpen(false)} aria-hidden={!mobileSortOpen}>
            <div
              className="shop-sheet-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${uid}-sheet-title-mobile`}
              hidden={!mobileSortOpen}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shop-sheet-grip" aria-hidden="true" />
              <div className="shop-sheet-head">
                <div>
                  <span className="eyebrow no-line shop-sheet-eyebrow">Refine search</span>
                  <h2 id={`${uid}-sheet-title-mobile`}>Sort by</h2>
                </div>
                <button type="button" className="shop-sheet-close" onClick={() => setMobileSortOpen(false)} aria-label="Close">
                  <IconClose size={20} />
                </button>
              </div>
              <div className="shop-sheet-body">
                {SORT_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={o.value === (params.sort || "popular")}
                    className={`shop-dd-option ${o.value === (params.sort || "popular") ? "is-selected" : ""}`}
                    onClick={() => navigate({ sort: o.value === "popular" ? undefined : o.value, page: undefined }, { closeSheet: true })}
                  >
                    <span className="shop-dd-check" aria-hidden="true">{o.value === (params.sort || "popular") ? <IconCheck size={12} /> : null}</span>
                    <span className="shop-dd-option-copy">{o.label}</span>
                  </button>
                ))}
              </div>
              <div className="shop-sheet-foot">
                <button type="button" className="shop-sheet-clear" onClick={() => setMobileSortOpen(false)}>Cancel</button>
              </div>
            </div>
          </div>

          {/* Mobile filter sheet */}
          <div className="shop-sheet-layer" hidden={!mobileOpen} onClick={closeMenus} aria-hidden={!mobileOpen}>
            <div
              ref={sheetRef}
              className="shop-sheet-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${uid}-sheet-title`}
              hidden={!mobileOpen}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shop-sheet-grip" aria-hidden="true" />
              <div className="shop-sheet-head">
                <div>
                  <span className="eyebrow no-line shop-sheet-eyebrow">Refine your search</span>
                  <h2 id={`${uid}-sheet-title`}>Filters</h2>
                </div>
                <button type="button" className="shop-sheet-close" onClick={() => setMobileOpen(false)} aria-label="Close filters">
                  <IconClose size={20} />
                </button>
              </div>
              <div className="shop-sheet-body">
                {hasActiveFilters ? (
                  <div className="shop-sheet-active" aria-label="Active filters">
                    {activeChips.map((chip) => (
                      <button key={chip.key} type="button" className="shop-chip" onClick={chip.remove} aria-label={`Remove filter: ${chip.label}`}>
                        <span>{chip.label}</span>
                        <span className="shop-chip-x" aria-hidden="true">
                          <IconClose size={12} />
                        </span>
                      </button>
                    ))}
                    <button type="button" className="shop-clear-all" onClick={clearAll}>
                      Clear all
                    </button>
                  </div>
                ) : null}

                <details className="shop-sheet-group" open>
                  <summary>
                    <span>Price</span>
                    <span className="shop-sheet-summary-value">{priceLabel || "Any price"}</span>
                  </summary>
                  {priceForm("sheet")}
                </details>

                <details className="shop-sheet-group">
                  <summary>
                    <span>Collection</span>
                    <span className="shop-sheet-summary-value">{collectionLabel || "All pieces"}</span>
                  </summary>
                  <div className="shop-sheet-options">{collectionOptions}</div>
                </details>

                <details className="shop-sheet-group">
                  <summary>
                    <span>Availability</span>
                    <span className="shop-sheet-summary-value">{availabilityLabel || "All products"}</span>
                  </summary>
                  <div className="shop-sheet-options">{availabilityOptions}</div>
                </details>

                <details className="shop-sheet-group">
                  <summary>
                    <span>Customer rating</span>
                    <span className="shop-sheet-summary-value">{ratingLabelText || "Any rating"}</span>
                  </summary>
                  <div className="shop-sheet-options">{ratingOptions}</div>
                </details>

                <details className="shop-sheet-group">
                  <summary>
                    <span>Seller</span>
                    <span className="shop-sheet-summary-value">{sellerLabel || "All sellers"}</span>
                  </summary>
                  <div className="shop-sheet-options">{sellerOptions}</div>
                </details>
              </div>
              <div className="shop-sheet-foot">
                <button type="button" className="shop-sheet-clear" onClick={clearAll} disabled={!hasActiveFilters}>
                  Clear all
                </button>
                <button type="button" className="btn shop-sheet-results" onClick={() => setMobileOpen(false)}>
                  Show {resultCount} product{resultCount === 1 ? "" : "s"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {pending ? (
        <div className="shop-progress" role="progressbar" aria-label="Updating products">
          <span />
        </div>
      ) : null}
    </>
  );
}
