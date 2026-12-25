-- DAILY AUTOMATIC BACKUP
-- Every night at 2:17 AM India time the database keeps a full copy of every
-- business table. Copies are kept for 30 days, and the first copy of each month
-- for a year.
-- Only adds things. Does not change or delete any business row.
-- Needs lock.sql first. All or nothing. Safe to run again.
--
-- The copies are inside the same Supabase project. They undo mistakes (a wrong
-- edit, a wrong delete, an app fault), but not the loss of the project itself.
-- For that, use Settings > Data Backup > Download Backup in the app.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.businesses') IS NOT NULL THEN
    RAISE EXCEPTION 'Nothing was changed. This database holds many businesses. Run many_businesses.sql instead, or one business could see another.';
  END IF;
END $$;

DO $$
BEGIN
  IF to_regprocedure('private.is_app_owner()') IS NULL THEN
    RAISE EXCEPTION 'Nothing was changed. Run allow_people.sql and lock.sql first.';
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Kept in the private schema, which the API does not offer. No grants: neither
-- visitors nor signed-in people can read or change the copies directly.
CREATE TABLE IF NOT EXISTS private.backups (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  taken_at timestamptz NOT NULL DEFAULT now(),
  row_count integer NOT NULL,
  data jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS private.backup_downloads (
  downloaded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.backup_downloads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.backups, private.backup_downloads FROM PUBLIC, anon, authenticated;

-- Every table in the public schema, as {"shops": [...], "sales": [...], ...}.
-- One statement, so all tables are copied as they were at the same moment.
-- Tables added later are included by themselves.
CREATE OR REPLACE FUNCTION private.read_all_tables()
RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
  query text;
  result jsonb;
BEGIN
  SELECT 'SELECT jsonb_object_agg(name, rows) FROM (' || string_agg(
      format('SELECT %L AS name, (SELECT coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) FROM public.%I t) AS rows', c.relname, c.relname),
      ' UNION ALL ') || ') s'
    INTO query
    FROM pg_catalog.pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d WHERE d.classid = 'pg_catalog.pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e');
  EXECUTE query INTO result;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION private.count_backup_rows(data jsonb)
RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT coalesce(sum(jsonb_array_length(value)), 0)::integer FROM jsonb_each(data) $$;

CREATE OR REPLACE FUNCTION private.take_backup()
RETURNS bigint
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  copy jsonb := private.read_all_tables();
  new_id bigint;
BEGIN
  INSERT INTO private.backups (row_count, data)
    VALUES (private.count_backup_rows(copy), copy) RETURNING id INTO new_id;

  -- Old copies go only after a new one is safely made.
  DELETE FROM private.backups b
  WHERE b.taken_at < now() - interval '30 days'
    AND NOT (
      b.taken_at > now() - interval '1 year'
      AND b.id = (
        SELECT f.id FROM private.backups f
        WHERE date_trunc('month', f.taken_at AT TIME ZONE 'Asia/Kolkata') = date_trunc('month', b.taken_at AT TIME ZONE 'Asia/Kolkata')
        ORDER BY f.taken_at, f.id LIMIT 1
      )
    );
  RETURN new_id;
END $$;

-- Puts back rows that are in a backup but no longer in the database. Never
-- changes or removes a row that is there now. Rows deleted on purpose come back
-- too, so name one table where you can. Not callable from the app.
CREATE OR REPLACE FUNCTION private.restore_missing_rows(backup jsonb, only_table text DEFAULT NULL)
RETURNS TABLE (table_name text, rows_restored bigint)
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  waiting text[];
  still_waiting text[];
  name text;
  cols text;
  n bigint;
  unknown text;
BEGIN
  -- Stop rather than quietly leave out a table or column this database lacks.
  SELECT string_agg(DISTINCT e.key || coalesce('.' || k.col, ''), ', ') INTO unknown
    FROM jsonb_each(backup) e
    LEFT JOIN LATERAL jsonb_object_keys(e.value -> 0) k(col) ON to_regclass(format('public.%I', e.key)) IS NOT NULL
    WHERE jsonb_array_length(e.value) > 0 AND e.key <> 'app_users'
      AND (only_table IS NULL OR e.key = only_table)
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = to_regclass(format('public.%I', e.key)) AND a.attname = k.col AND NOT a.attisdropped);
  IF unknown IS NOT NULL THEN
    RAISE EXCEPTION 'Nothing was restored. This database does not have: %', unknown;
  END IF;

  SELECT array_agg(key) INTO waiting FROM jsonb_each(backup)
    WHERE jsonb_array_length(value) > 0
      AND key <> 'app_users'  -- belongs to the login accounts, which are not in a backup
      AND (only_table IS NULL OR key = only_table);

  -- A bill needs its shop first, and so on. A table that has to wait for another
  -- one is tried again in the next round.
  WHILE coalesce(array_length(waiting, 1), 0) > 0 LOOP
    still_waiting := '{}';
    FOREACH name IN ARRAY waiting LOOP
      SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum) INTO cols
        FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = format('public.%I', name)::regclass AND a.attnum > 0 AND NOT a.attisdropped
          AND a.attgenerated = '' AND backup -> name -> 0 ? a.attname;
      BEGIN
        EXECUTE format('INSERT INTO public.%I (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT DO NOTHING', name, cols, cols, name)
          USING backup -> name;
        GET DIAGNOSTICS n = ROW_COUNT;
        table_name := name; rows_restored := n;
        RETURN NEXT;
      EXCEPTION WHEN foreign_key_violation THEN
        still_waiting := still_waiting || name;
      END;
    END LOOP;
    IF array_length(still_waiting, 1) = array_length(waiting, 1) THEN
      RAISE EXCEPTION 'Nothing was restored. These tables need rows from another table first: %', still_waiting;
    END IF;
    waiting := still_waiting;
  END LOOP;

  -- New purchase bills carry on after the highest number.
  IF to_regclass('public.purchases_bill_number_seq') IS NOT NULL THEN
    PERFORM setval('public.purchases_bill_number_seq', greatest(
      (SELECT last_value FROM public.purchases_bill_number_seq),
      (SELECT coalesce(max(bill_number), 1) FROM public.purchases)));
  END IF;
END $$;

-- For the app's Settings screen. The work is in the private schema and checks
-- for the owner; the public functions only pass the call on.
CREATE OR REPLACE FUNCTION private.owner_download_backup()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  copy jsonb;
BEGIN
  IF NOT private.is_app_owner() THEN
    RAISE EXCEPTION 'Only the owner can download a backup.' USING ERRCODE = '42501';
  END IF;
  copy := private.read_all_tables();
  INSERT INTO private.backup_downloads DEFAULT VALUES;
  RETURN jsonb_build_object(
    'app', 'Siva Durga Traders ERP', 'format', 1, 'taken_at', now(),
    'row_count', private.count_backup_rows(copy), 'tables', copy);
END $$;

CREATE OR REPLACE FUNCTION private.owner_backup_status()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_app_owner() THEN
    RAISE EXCEPTION 'Only the owner can see the backups.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'last_backup', (SELECT max(taken_at) FROM private.backups),
    'backup_count', (SELECT count(*) FROM private.backups),
    'last_download', (SELECT max(downloaded_at) FROM private.backup_downloads));
END $$;

CREATE OR REPLACE FUNCTION public.download_backup() RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.owner_download_backup() $$;

CREATE OR REPLACE FUNCTION public.backup_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.owner_backup_status() $$;

REVOKE ALL ON FUNCTION private.read_all_tables(), private.count_backup_rows(jsonb), private.take_backup(),
  private.restore_missing_rows(jsonb, text), private.owner_download_backup(), private.owner_backup_status(),
  public.download_backup(), public.backup_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.owner_download_backup(), private.owner_backup_status(),
  public.download_backup(), public.backup_status() TO authenticated;

-- 20:47 UTC is 2:17 AM in India. Scheduling the same name again replaces it.
SELECT cron.schedule('daily-business-backup', '47 20 * * *', 'SELECT private.take_backup()');

NOTIFY pgrst, 'reload schema';
COMMIT;
