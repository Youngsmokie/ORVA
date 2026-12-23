-- ORVA marketplace — migration 0003: Supabase Storage buckets & policies
-- -----------------------------------------------------------------------------
-- Two buckets are used:
--   * orva-media    (public)  — product images, category art, vendor logos and
--                               other media intended for the storefront.
--   * orva-private  (private) — vendor verification documents. Objects are only
--                               ever served to admins through the authenticated
--                               server route /api/admin/vendors/:id/documents/:docId.
--
-- Uploads always go through the ORVA server (magic-number validated, size
-- limited) using the server-only service-role key, which bypasses these
-- policies. Browser roles get read-only access to the public bucket only.
--
-- Safe to re-run: buckets upserted, policies dropped and recreated.

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('orva-media', 'orva-media', TRUE, 5242880,
   ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']),
  ('orva-private', 'orva-private', FALSE, 10485760,
   ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif','application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read on the media bucket (storefront images are embedded in <img>).
DROP POLICY IF EXISTS orva_storage_media_public_read ON storage.objects;
CREATE POLICY orva_storage_media_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'orva-media');

-- Private bucket: no anon/authenticated policies at all. The server's
-- service-role client (and only it) can read/write objects there.
DROP POLICY IF EXISTS orva_storage_private_deny_all ON storage.objects;
-- (No permissive policy is created for orva-private; any legacy broad policies
-- from a previous project setup are dropped below.)

-- Harden against common permissive defaults: drop the permissive policies the
-- Supabase dashboard sometimes prompts you to create. These drops are best
-- effort — if the policy names don't exist they are ignored.
DROP POLICY IF EXISTS "Public read access" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in a folder" ON storage.objects;

-- Storage RLS must be enabled for object policies to apply. Hosted Supabase
-- projects already have RLS enabled on storage.objects and its owner is
-- supabase_storage_admin, so a plain ALTER TABLE fails with "must be owner of
-- table objects" when pushed by the CLI's migration role. Enable it only when
-- the current role actually owns the table (local / self-hosted stacks).
DO $$
DECLARE
  rls_enabled BOOLEAN;
  is_owner BOOLEAN;
BEGIN
  SELECT c.relrowsecurity, pg_has_role(current_user, c.relowner, 'MEMBER')
    INTO rls_enabled, is_owner
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'storage' AND c.relname = 'objects';

  IF rls_enabled IS FALSE AND is_owner IS TRUE THEN
    EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

COMMIT;
