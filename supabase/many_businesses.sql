-- MANY BUSINESSES IN ONE APP
-- Marks every record with the business it belongs to, and lets each business
-- reach only its own. All present records become Siva Durga Traders' records.
-- Changes and deletes no business record. All or nothing: if any line fails,
-- none of it is applied. Safe to run again, and run it again after adding a table.
--
-- Run first: schema.sql (or allow_people.sql and lock.sql), then backups.sql.
-- People already on the access list become admins: they manage the businesses
-- and can view every business's records, but not change them.
-- Never run lock.sql, schema.sql or the old backups.sql after this file.

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('private.is_app_owner()') IS NULL OR to_regprocedure('private.take_backup()') IS NULL THEN
    RAISE EXCEPTION 'Nothing was changed. Run schema.sql and backups.sql first.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. THE BUSINESSES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 60),
  -- The name in small letters without spaces or signs. Used to sign in.
  name_key text NOT NULL UNIQUE CHECK (length(name_key) >= 2),
  owner_name text NOT NULL DEFAULT '',
  bill_contact text, -- name printed on bills, when it differs from owner_name
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  address_te text,
  -- "Akividu Wine Shops" is a shop group only Siva Durga Traders uses.
  has_akividu_shops boolean NOT NULL DEFAULT false,
  is_paused boolean NOT NULL DEFAULT false,
  last_sign_in timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.businesses (name, name_key, owner_name, bill_contact, phone, address, address_te, has_akividu_shops)
SELECT 'Siva Durga Traders', 'sivadurgatraders', 'Gubbala Ravi Kumar', 'G.Ravi Kumar(Chinni)', '9949835054',
  'NEAR VISSAKODERU BRIDGE, BHIMAVARAM[534201].', 'విస్సాకోడేరు బ్రిడ్జ్ దగ్గర, భీమవరం[534201].', true
WHERE NOT EXISTS (SELECT 1 FROM public.businesses);

-- ---------------------------------------------------------------------------
-- 2. WHO MAY SIGN IN: an admin, or the sign-in of exactly one business
-- ---------------------------------------------------------------------------
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS business_id uuid UNIQUE REFERENCES public.businesses(id) ON DELETE RESTRICT;
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_or_business') THEN
    UPDATE public.app_users SET is_admin = true, is_owner = false WHERE is_owner AND business_id IS NULL;
    -- Anyone else on the old list had no delete right and belongs to no business now.
    IF EXISTS (SELECT 1 FROM public.app_users WHERE NOT is_admin AND business_id IS NULL) THEN
      RAISE EXCEPTION 'Nothing was changed. The access list has people who are not owners. Decide their business first.';
    END IF;
    ALTER TABLE public.app_users ADD CONSTRAINT admin_or_business CHECK (is_admin = (business_id IS NULL));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.app_users WHERE user_id = (SELECT auth.uid()) AND is_admin) $$;

-- The business whose records this person may CHANGE. Nothing for an admin, a
-- visitor or a paused business.
CREATE OR REPLACE FUNCTION private.my_business_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT b.id FROM public.app_users u JOIN public.businesses b ON b.id = u.business_id
  WHERE u.user_id = (SELECT auth.uid()) AND NOT b.is_paused
$$;

-- The business whose records this person may SEE: their own, or for an admin the
-- one named in the request. The name in the request is ignored for everyone else.
CREATE OR REPLACE FUNCTION private.visible_business_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN private.is_admin() THEN (
    SELECT b.id FROM public.businesses b
    WHERE b.id::text = nullif(current_setting('request.headers', true), '')::json ->> 'x-view-business')
  ELSE private.my_business_id() END
$$;

REVOKE ALL ON FUNCTION private.is_admin(), private.my_business_id(), private.visible_business_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_admin(), private.my_business_id(), private.visible_business_id() TO authenticated, service_role;

ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.businesses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.businesses TO authenticated;
GRANT ALL ON public.businesses TO service_role;
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT polname FROM pg_policy WHERE polrelid = 'public.businesses'::regclass LOOP
    EXECUTE format('DROP POLICY %I ON public.businesses', p.polname);
  END LOOP;
END $$;
-- A paused business still sees its own entry, so the app can say it is paused.
CREATE POLICY "See own business" ON public.businesses FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()) OR id = (SELECT business_id FROM public.app_users WHERE user_id = (SELECT auth.uid())));

-- ---------------------------------------------------------------------------
-- 3. EVERY RECORD BELONGS TO A BUSINESS
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.business_tables()
RETURNS SETOF name LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT c.relname FROM pg_catalog.pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
    AND c.relname NOT IN ('app_users', 'businesses')
    AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d WHERE d.classid = 'pg_catalog.pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
$$;
REVOKE ALL ON FUNCTION private.business_tables() FROM PUBLIC;

DO $$
DECLARE
  t name;
  first_business uuid := (SELECT id FROM public.businesses ORDER BY created_at LIMIT 1);
  p record;
BEGIN
  FOR t IN SELECT private.business_tables() LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = format('public.%I', t)::regclass AND attname = 'business_id' AND NOT attisdropped) THEN
      -- With more than one business nobody can tell whose old rows these are.
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN business_id uuid REFERENCES public.businesses(id) ON DELETE RESTRICT', t);
      IF (SELECT count(*) FROM public.businesses) = 1 THEN
        EXECUTE format('UPDATE public.%I SET business_id = $1', t) USING first_business;
      END IF;
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN business_id SET NOT NULL, ALTER COLUMN business_id SET DEFAULT private.my_business_id()', t);
    END IF;
    IF to_regclass(format('public.%I', t || '_business_row')) IS NULL
       AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = format('public.%I', t)::regclass AND attname = 'id' AND NOT attisdropped) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I UNIQUE (business_id, id)', t, t || '_business_row');
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    FOR p IN SELECT polname FROM pg_policy WHERE polrelid = format('public.%I', t)::regclass LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.polname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY "See own records" ON public.%I FOR SELECT TO authenticated USING (business_id = (SELECT private.visible_business_id()))', t);
    EXECUTE format('CREATE POLICY "Add own records" ON public.%I FOR INSERT TO authenticated WITH CHECK (business_id = (SELECT private.my_business_id()))', t);
    EXECUTE format('CREATE POLICY "Change own records" ON public.%I FOR UPDATE TO authenticated USING (business_id = (SELECT private.my_business_id())) WITH CHECK (business_id = (SELECT private.my_business_id()))', t);
    EXECUTE format('CREATE POLICY "Delete own records" ON public.%I FOR DELETE TO authenticated USING (business_id = (SELECT private.my_business_id()))', t);
    -- Second bolt: still holds if somebody adds an open policy later.
    EXECUTE format('CREATE POLICY "Only one business" ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (business_id = (SELECT private.visible_business_id())) WITH CHECK (business_id = (SELECT private.my_business_id()))', t);

    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- A link between two records must stay inside one business: a bill can only
-- point to a shop of the same business, and so on.
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT c.conname, c.conrelid::regclass AS child, c.confrelid::regclass AS parent, c.confdeltype, a.attname AS col
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_class cc ON cc.oid = c.conrelid JOIN pg_class pc ON pc.oid = c.confrelid
    WHERE c.contype = 'f' AND cardinality(c.conkey) = 1 AND a.attname <> 'business_id'
      AND cc.relnamespace = 'public'::regnamespace AND pc.relnamespace = 'public'::regnamespace
      AND cc.relname IN (SELECT private.business_tables()) AND pc.relname IN (SELECT private.business_tables())
  LOOP
    IF f.confdeltype NOT IN ('a', 'r', 'c', 'n') THEN
      RAISE EXCEPTION 'Nothing was changed. The link % on % has an unknown delete rule.', f.conname, f.child;
    END IF;
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', f.child, f.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (business_id, %I) REFERENCES %s (business_id, id) %s',
      f.child, f.conname, f.col, f.parent,
      CASE f.confdeltype WHEN 'c' THEN 'ON DELETE CASCADE' WHEN 'n' THEN format('ON DELETE SET NULL (%I)', f.col) WHEN 'r' THEN 'ON DELETE RESTRICT' ELSE '' END);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. THINGS THAT WERE UNIQUE IN THE WHOLE APP ARE NOW UNIQUE IN A BUSINESS
-- ---------------------------------------------------------------------------
ALTER TABLE public.buyers DROP CONSTRAINT IF EXISTS buyers_name_key;
ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS purchases_bill_number_key;
DO $$
BEGIN
  IF to_regclass('public.buyers_name_in_business') IS NULL THEN
    ALTER TABLE public.buyers ADD CONSTRAINT buyers_name_in_business UNIQUE (business_id, name);
  END IF;
  IF to_regclass('public.purchases_bill_in_business') IS NULL THEN
    ALTER TABLE public.purchases ADD CONSTRAINT purchases_bill_in_business UNIQUE (business_id, bill_number);
  END IF;
END $$;

-- Purchase bill numbers: each business counts 1, 2, 3 by itself. As before, the
-- number of a deleted bill is not given out again.
CREATE TABLE IF NOT EXISTS private.bill_counters (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  last_number integer NOT NULL
);
ALTER TABLE private.bill_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.bill_counters FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF to_regclass('public.purchases_bill_number_seq') IS NOT NULL THEN
    INSERT INTO private.bill_counters
      SELECT b.id, greatest(
        (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.purchases_bill_number_seq),
        (SELECT coalesce(max(bill_number), 0) FROM public.purchases))
      FROM public.businesses b ORDER BY b.created_at LIMIT 1
      ON CONFLICT DO NOTHING;
    ALTER TABLE public.purchases ALTER COLUMN bill_number DROP DEFAULT;
    DROP SEQUENCE public.purchases_bill_number_seq;
  END IF;
END $$;
ALTER TABLE public.purchases ALTER COLUMN bill_number SET NOT NULL;

CREATE OR REPLACE FUNCTION private.set_bill_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- This runs before the access rules are checked, so check the business here too.
  IF (SELECT auth.uid()) IS NOT NULL AND NEW.business_id IS DISTINCT FROM (SELECT private.my_business_id()) THEN
    RAISE EXCEPTION 'This record belongs to another business.' USING ERRCODE = '42501';
  END IF;
  IF NEW.bill_number IS NULL THEN
    INSERT INTO private.bill_counters AS c VALUES (NEW.business_id, 1)
      ON CONFLICT (business_id) DO UPDATE SET last_number = c.last_number + 1
      RETURNING c.last_number INTO NEW.bill_number;
  ELSE -- a bill coming back from the Recycle Bin or a backup keeps its number
    INSERT INTO private.bill_counters AS c VALUES (NEW.business_id, NEW.bill_number)
      ON CONFLICT (business_id) DO UPDATE SET last_number = greatest(c.last_number, excluded.last_number);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.set_bill_number() FROM PUBLIC;
DROP TRIGGER IF EXISTS set_bill_number ON public.purchases;
CREATE TRIGGER set_bill_number BEFORE INSERT ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION private.set_bill_number();

-- ---------------------------------------------------------------------------
-- 5. BACKUPS: the nightly copy holds everything; a business downloads its own
-- ---------------------------------------------------------------------------
ALTER TABLE private.backup_downloads ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION private.only_business(backup jsonb, business uuid)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT jsonb_object_agg(e.key, coalesce((
      SELECT jsonb_agg(r) FROM jsonb_array_elements(e.value) r WHERE r ->> 'business_id' = business::text), '[]'::jsonb))
  FROM jsonb_each(backup) e WHERE e.key NOT IN ('app_users', 'businesses')
$$;

CREATE OR REPLACE FUNCTION private.owner_download_backup()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  mine uuid := private.my_business_id();
  copy jsonb;
BEGIN
  IF mine IS NULL OR NOT private.is_app_owner() THEN
    RAISE EXCEPTION 'Only the owner can download a backup.' USING ERRCODE = '42501';
  END IF;
  copy := private.only_business(private.read_all_tables(), mine);
  INSERT INTO private.backup_downloads (business_id) VALUES (mine);
  RETURN jsonb_build_object(
    'app', 'Recycling ERP', 'format', 2, 'taken_at', now(),
    'business', (SELECT to_jsonb(b) FROM public.businesses b WHERE b.id = mine),
    'row_count', private.count_backup_rows(copy), 'tables', copy);
END $$;

CREATE OR REPLACE FUNCTION private.owner_backup_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE mine uuid := private.my_business_id();
BEGIN
  IF mine IS NULL OR NOT private.is_app_owner() THEN
    RAISE EXCEPTION 'Only the owner can see the backups.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'last_backup', (SELECT max(taken_at) FROM private.backups),
    'backup_count', (SELECT count(*) FROM private.backups),
    'last_download', (SELECT max(downloaded_at) FROM private.backup_downloads WHERE business_id = mine));
END $$;

-- To put back ONE business: restore_missing_rows(private.only_business(data, '<business id>')).
-- The end of the old version moved the shared bill number on; the trigger does that now.
DO $$
DECLARE body text := pg_get_functiondef('private.restore_missing_rows(jsonb,text)'::regprocedure);
BEGIN
  body := replace(body, 'to_regclass(''public.purchases_bill_number_seq'') IS NOT NULL', 'false');
  EXECUTE body;
END $$;
REVOKE ALL ON FUNCTION private.only_business(jsonb, uuid), private.restore_missing_rows(jsonb, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. SIGNING IN WITH A BUSINESS NAME (called only by the server functions)
-- ---------------------------------------------------------------------------
-- Business names are printed on bills, so wrong passwords are counted: 5 from one
-- place or 30 in all within 15 minutes and that name has to wait.
CREATE TABLE IF NOT EXISTS private.failed_sign_ins (
  name_key text NOT NULL,
  ip text NOT NULL,
  failed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS failed_sign_ins_name ON private.failed_sign_ins (name_key, failed_at);
ALTER TABLE private.failed_sign_ins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.failed_sign_ins FROM PUBLIC, anon, authenticated;

-- Counts this try first, so many tries at the same moment are counted too.
CREATE OR REPLACE FUNCTION public.begin_sign_in(p_name_key text, p_ip text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE from_here integer; in_all integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_name_key, 0));
  DELETE FROM private.failed_sign_ins WHERE failed_at < now() - interval '1 day';
  SELECT count(*) FILTER (WHERE ip = p_ip), count(*) INTO from_here, in_all
    FROM private.failed_sign_ins WHERE name_key = p_name_key AND failed_at > now() - interval '15 minutes';
  IF from_here >= 5 OR in_all >= 30 THEN RETURN false; END IF;
  INSERT INTO private.failed_sign_ins (name_key, ip) VALUES (p_name_key, p_ip);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.sign_in_worked(p_name_key text, p_ip text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  DELETE FROM private.failed_sign_ins WHERE name_key = p_name_key AND ip = p_ip;
  UPDATE public.businesses SET last_sign_in = now() WHERE name_key = p_name_key;
$$;

-- After the admin sets a new password or pauses a business, its devices are signed out.
CREATE OR REPLACE FUNCTION public.end_sessions(p_user_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ DELETE FROM auth.sessions WHERE user_id = p_user_id $$;

REVOKE ALL ON FUNCTION public.begin_sign_in(text, text), public.sign_in_worked(text, text), public.end_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_sign_in(text, text), public.sign_in_worked(text, text), public.end_sessions(uuid) TO service_role;

-- A business that has just chosen its own password is not asked again.
CREATE OR REPLACE FUNCTION private.note_password_changed()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ UPDATE public.app_users SET must_change_password = false WHERE user_id = (SELECT auth.uid()) $$;
CREATE OR REPLACE FUNCTION public.password_changed() RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.note_password_changed() $$;
REVOKE ALL ON FUNCTION private.note_password_changed(), public.password_changed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.note_password_changed(), public.password_changed() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Result: every line should say ok.
SELECT t AS table_name, CASE WHEN c.relrowsecurity AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
    AND (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) = 5
    AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND NOT p.polpermissive) THEN 'ok' ELSE 'NOT SAFE' END AS status
FROM private.business_tables() t JOIN pg_class c ON c.oid = format('public.%I', t)::regclass ORDER BY 2, 1;
