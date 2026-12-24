-- ORVA marketplace — migration 0004: server-role grants for hosted API access
-- -----------------------------------------------------------------------------
-- Hosted Supabase projects revoke default table privileges from service_role in
-- the public schema. RLS bypass alone is not enough: the server-side client
-- (service key / service_role) still needs object privileges to read and write
-- application tables through PostgREST and Storage, even though it bypasses RLS.
--
-- * service_role is server-only and must never be shipped to the browser.
-- * anon / authenticated keep exactly the read-only catalog grants from 0002;
--   nothing here widens browser-role access.
-- * Apply with: supabase db push --linked

GRANT USAGE ON SCHEMA public TO service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Future objects created by this migration role (postgres) inherit the same
-- server-role grants, so later migrations do not silently break service access.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;
