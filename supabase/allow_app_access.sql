-- Lets the app read and write its tables on a new Supabase project.
-- Supabase no longer gives new tables this access by itself.
-- Run it once, after schema.sql and advances_and_old_balances.sql.
-- This gives open access, because this version of the app has no login.
-- If the login has been turned on, this script stops and changes nothing.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.app_users') IS NOT NULL THEN
    RAISE EXCEPTION 'The login is already set up. Do not run this script.';
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
