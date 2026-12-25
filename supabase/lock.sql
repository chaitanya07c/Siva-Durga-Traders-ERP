-- STEP 2: LOCK THE BUSINESS DATA
-- After this, only people on the access list (step 1) can read or change data,
-- and only owners can delete.
-- Changes access rules only. Does not change or delete any business row.
-- All or nothing: if any line fails, none of it is applied.
-- Safe to run again. Run it again after adding any new table.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.businesses') IS NOT NULL THEN
    RAISE EXCEPTION 'Nothing was changed. This database holds many businesses. Run many_businesses.sql instead, or one business could see another.';
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.app_users') IS NULL THEN
    RAISE EXCEPTION 'Nothing was changed. Run allow_people.sql first, or nobody could get in.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_users WHERE is_owner) THEN
    RAISE EXCEPTION 'Nothing was changed. The access list has no owner. Run allow_people.sql first.';
  END IF;
END $$;

-- "Is the person making this request on the access list?"
-- Kept in a separate schema so it is not offered through the API.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_app_user()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.app_users WHERE user_id = (SELECT auth.uid())) $$;

REVOKE ALL ON FUNCTION private.is_app_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_app_user() TO authenticated, service_role;

-- "Is that person an owner?"
CREATE OR REPLACE FUNCTION private.is_app_owner()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.app_users WHERE user_id = (SELECT auth.uid()) AND is_owner) $$;

REVOKE ALL ON FUNCTION private.is_app_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_app_owner() TO authenticated, service_role;

DO $$
DECLARE
  r record;
  p record;
BEGIN
  -- Every table in the public schema, whatever it is called, except the access
  -- list itself and tables that belong to a database extension.
  FOR r IN
    SELECT c.oid, c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
      AND c.relname <> 'app_users'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
    FOR p IN SELECT polname FROM pg_policy WHERE polrelid = r.oid LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.polname, r.relname);
    END LOOP;

    EXECUTE format('CREATE POLICY "App users full access" ON public.%I FOR ALL TO authenticated USING ((SELECT private.is_app_user())) WITH CHECK ((SELECT private.is_app_user()))', r.relname);
    -- Second bolt: still holds if an old script puts an open policy back.
    EXECUTE format('CREATE POLICY "App users only" ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING ((SELECT private.is_app_user())) WITH CHECK ((SELECT private.is_app_user()))', r.relname);

    -- Only owners delete. Exception: purchase_items, because saving an edited
    -- bill removes the lines taken off it. Deleting a whole bill stays owner only.
    IF r.relname <> 'purchase_items' THEN
      EXECUTE format('CREATE POLICY "Only owners delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((SELECT private.is_app_owner()))', r.relname);
    END IF;
    -- Deleting starts by copying the record to the recycle bin, so that is owner
    -- only too. It stops a delete before the app can report it as done.
    IF r.relname = 'recycle_bin' THEN
      CREATE POLICY "Only owners add" ON public.recycle_bin AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_app_owner()));
      CREATE POLICY "Only owners change" ON public.recycle_bin AS RESTRICTIVE FOR UPDATE TO authenticated USING ((SELECT private.is_app_owner()));
    END IF;

    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', r.relname);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', r.relname);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', r.relname);
  END LOOP;

  -- Views normally ignore the rules on the tables behind them. Make them obey.
  FOR r IN
    SELECT c.relname, c.relkind FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', r.relname);
    IF r.relkind = 'v' AND current_setting('server_version_num')::int >= 150000 THEN
      EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true)', r.relname);
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', r.relname);
    END IF;
  END LOOP;

  -- Functions that run with full rights must not be callable from outside.
  -- The app calls none of them; triggers keep working.
  FOR r IN
    SELECT f.oid::regprocedure AS sig FROM pg_proc f
    WHERE f.pronamespace = 'public'::regnamespace AND f.prosecdef AND f.prokind = 'f'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = f.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- Automatic numbering (purchase bill numbers) for signed-in people.
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

-- Tables added later are not handed to visitors who have not signed in.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Result: every line should say LOCKED.
SELECT c.relname AS table_name,
  CASE WHEN c.relrowsecurity
        AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
        AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND NOT p.polpermissive)
       THEN 'LOCKED' ELSE 'STILL OPEN' END AS status,
  CASE WHEN c.relname = 'purchase_items' THEN 'lines removed when a bill is edited'
       WHEN EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'Only owners delete')
       THEN 'owner only' ELSE 'NOT LIMITED' END AS who_can_delete
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND c.relname <> 'app_users'
ORDER BY 2 DESC, 1;
