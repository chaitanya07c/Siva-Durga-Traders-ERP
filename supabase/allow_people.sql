-- STEP 1: WHO MAY USE THE APP
-- Creates the access list and puts people on it. Does not lock anything and
-- does not touch any business data. Safe to run again to add people or
-- change who is an owner. People not named in it keep the access they have.
--
-- BEFORE RUNNING: create each person's login in Supabase first
-- (Authentication > Users), then put the same email addresses below.

BEGIN;

CREATE TABLE IF NOT EXISTS public.app_users (
  user_id  uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_owner boolean NOT NULL DEFAULT false,
  added_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS is_owner boolean NOT NULL DEFAULT false;

-- A signed-in person can see only their own entry. Nobody can change the list
-- from the app; it is changed only here, in the Supabase SQL Editor.
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_users FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_users TO authenticated;
GRANT ALL ON public.app_users TO service_role;
DROP POLICY IF EXISTS "See own access entry" ON public.app_users;
CREATE POLICY "See own access entry" ON public.app_users
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DO $$
DECLARE
  -- >>>>>> CHANGE THESE EMAILS. In quotes, with commas between them. <<<<<<

  -- Owners can do everything, including delete.
  owners text[] := ARRAY[
    'owner@example.com'
  ]::text[];

  -- Everyone else can see, add and edit, but not delete.
  -- If there is nobody else, delete the line with the example email.
  others text[] := ARRAY[
    'other-person@example.com'
  ]::text[];

  missing text;
  in_both text;
BEGIN
  SELECT string_agg(p, ', ') INTO in_both
  FROM unnest(owners) AS p
  WHERE lower(trim(p)) IN (SELECT lower(trim(o)) FROM unnest(others) AS o);
  IF in_both IS NOT NULL THEN
    RAISE EXCEPTION 'Nothing was changed. This email is in both lists: %. Keep it in only one.', in_both;
  END IF;

  SELECT string_agg(p, ', ') INTO missing
  FROM unnest(owners || others) AS p
  WHERE NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE lower(u.email) = lower(trim(p)) AND u.email_confirmed_at IS NOT NULL);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'Nothing was changed. No confirmed login exists for: %. Create it under Authentication > Users, or correct the email in this script.', missing;
  END IF;

  INSERT INTO public.app_users (user_id, is_owner)
  SELECT u.id, lower(u.email) IN (SELECT lower(trim(o)) FROM unnest(owners) AS o)
  FROM auth.users u
  WHERE lower(u.email) IN (SELECT lower(trim(p)) FROM unnest(owners || others) AS p)
  ON CONFLICT (user_id) DO UPDATE SET is_owner = EXCLUDED.is_owner;

  IF NOT EXISTS (SELECT 1 FROM public.app_users WHERE is_owner) THEN
    RAISE EXCEPTION 'Nothing was changed. At least one person must be an owner.';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Everyone who may use the app. Check this list.
SELECT u.email AS may_use_the_app,
  CASE WHEN a.is_owner THEN 'owner, can delete' ELSE 'cannot delete' END AS role
FROM public.app_users a JOIN auth.users u ON u.id = a.user_id
ORDER BY a.is_owner DESC, u.email;
