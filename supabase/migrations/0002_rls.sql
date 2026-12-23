-- ORVA marketplace — migration 0002: Row Level Security
-- -----------------------------------------------------------------------------
-- Supabase anon/authenticated clients get NO direct access to any table except
-- the published storefront catalog, which is read-only and filtered to rows a
-- shopper is allowed to see.
--
-- The ORVA application itself connects through a server-side Postgres role /
-- the service-role key, both of which bypass RLS. All authentication, checkout,
-- vendor and admin logic runs in server code with its own session system.
--
-- Policy model:
--   * RLS enabled on every public table with no permissive policies = deny all.
--   * Public catalog tables get SELECT-only policies for `anon, authenticated`.
--   * No INSERT / UPDATE / DELETE policies for anon or authenticated anywhere.
--     (A signed-in Supabase Auth user is NOT an ORVA customer — ORVA has its own
--     session cookie auth, so Supabase JWT roles never grant write access.)
--
-- Safe to re-run: policies are dropped and recreated; RLS enable is idempotent.

BEGIN;

-- ------------------------------------------------------------------ helpers --
-- SECURITY DEFINER helpers let catalog policies check visibility of related
-- rows (vendor approval, product publication) without granting direct SELECT
-- on the private tables that hold them (vendors, orders, payments, …).

CREATE OR REPLACE FUNCTION public.orva_vendor_is_approved(p_vendor_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vendors v
    WHERE v.id = p_vendor_id AND v.status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.orva_product_is_public(p_product_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = p_product_id
      AND p.status = 'published'
      AND p.approval_status = 'approved'
      AND (p.vendor_id IS NULL OR public.orva_vendor_is_approved(p.vendor_id))
  );
$$;

REVOKE ALL ON FUNCTION public.orva_vendor_is_approved(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.orva_product_is_public(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.orva_vendor_is_approved(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.orva_product_is_public(TEXT) TO anon, authenticated;

-- ------------------------------------------------- enable RLS on all tables --
-- Deny-by-default: enabling RLS with no policies blocks all anon/authenticated
-- access. Tables that should be publicly readable are handled below.

DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'settings',
    'admins',
    'sessions',
    'customers',
    'customer_addresses',
    'auth_tokens',
    'vendors',
    'vendor_status_history',
    'vendor_documents',
    'vendor_subaccounts',
    'categories',
    'products',
    'product_images',
    'product_variants',
    'carts',
    'cart_items',
    'wishlists',
    'orders',
    'order_items',
    'vendor_fulfillments',
    'order_status_history',
    'payments',
    'payment_allocations',
    'commission_records',
    'refunds',
    'reviews',
    'notifications',
    'support_conversations',
    'chat_messages',
    'audit_logs',
    'webhook_events',
    'login_attempts',
    'notification_deliveries',
    'settlements',
    'settlement_items',
    'riders',
    'deliveries',
    'delivery_events'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

-- Note: RLS is ENABLED (not forced). Table owners, superusers and roles with
-- BYPASSRLS — including Supabase's `postgres` and `service_role`, which the
-- ORVA server uses via DATABASE_URL / the service-role key — bypass RLS, so the
-- server keeps full access. `anon` and `authenticated` are not table owners and
-- are therefore subject to the deny-by-default policies below. If you connect
-- the app with a custom least-privilege role, make sure it owns the tables or
-- has BYPASSRLS.

-- ------------------------------------------------------ public catalog reads --

-- Categories: only active categories.
DROP POLICY IF EXISTS orva_categories_public_read ON public.categories;
CREATE POLICY orva_categories_public_read ON public.categories
  FOR SELECT TO anon, authenticated
  USING (is_active = TRUE);

-- Products: published + approved, and belonging to an approved vendor (or ORVA
-- itself when vendor_id is NULL).
DROP POLICY IF EXISTS orva_products_public_read ON public.products;
CREATE POLICY orva_products_public_read ON public.products
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND approval_status = 'approved'
    AND (vendor_id IS NULL OR public.orva_vendor_is_approved(vendor_id))
  );

-- Product images: only for publicly visible products.
DROP POLICY IF EXISTS orva_product_images_public_read ON public.product_images;
CREATE POLICY orva_product_images_public_read ON public.product_images
  FOR SELECT TO anon, authenticated
  USING (public.orva_product_is_public(product_id));

-- Product variants: only for publicly visible products; inactive variants hidden.
DROP POLICY IF EXISTS orva_product_variants_public_read ON public.product_variants;
CREATE POLICY orva_product_variants_public_read ON public.product_variants
  FOR SELECT TO anon, authenticated
  USING (is_active = TRUE AND public.orva_product_is_public(product_id));

-- Reviews: only published reviews on publicly visible products.
DROP POLICY IF EXISTS orva_reviews_public_read ON public.reviews;
CREATE POLICY orva_reviews_public_read ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND public.orva_product_is_public(product_id));

-- No other tables have anon/authenticated policies:
--   admins, sessions, customers, customer_addresses, auth_tokens, vendors,
--   vendor_status_history, vendor_documents, vendor_subaccounts, carts,
--   cart_items, wishlists, orders, order_items, vendor_fulfillments,
--   order_status_history, payments, payment_allocations, commission_records,
--   refunds, notifications, support_conversations, chat_messages, audit_logs,
--   webhook_events, login_attempts, notification_deliveries, settings.
-- Those are only ever accessed by the ORVA server.

-- ------------------------------------------------ explicit privilege hygiene --
-- Even though RLS already denies access, revoke write privileges from the
-- Supabase browser roles on every application table so a future policy mistake
-- cannot silently expose writes.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.categories, public.products, public.product_images,
  public.product_variants, public.reviews TO anon, authenticated;

COMMIT;
