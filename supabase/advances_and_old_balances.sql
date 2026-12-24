-- Buyer advances and old balances: creates two new tables.
-- Corrected version of 20261206_advance_and_old_balance.sql.
-- Does not change or delete any existing table or row. All or nothing: if any
-- line fails, none of it is applied.

BEGIN;

CREATE TABLE IF NOT EXISTS public.buyer_advance_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_name text NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('received', 'applied', 'reversal', 'refund')),
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  transaction_date date NOT NULL,
  sale_id uuid NULL REFERENCES public.sales(id) ON DELETE SET NULL,
  invoice_number text NULL,
  remarks text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buyer_advance_tx_buyer_name
  ON public.buyer_advance_transactions (buyer_name);

CREATE INDEX IF NOT EXISTS idx_buyer_advance_tx_sale_id
  ON public.buyer_advance_transactions (sale_id);

CREATE TABLE IF NOT EXISTS public.buyer_old_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_name text NOT NULL,
  original_amount numeric(12, 2) NOT NULL CHECK (original_amount >= 0),
  paid_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount numeric(12, 2) NOT NULL CHECK (remaining_amount >= 0),
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Partial Payment', 'Completed')),
  entry_date date NOT NULL,
  remarks text NULL,
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buyer_old_balances_buyer_name
  ON public.buyer_old_balances (buyer_name);

-- Access for the two tables. Same open access as the app's other tables, because
-- the app has no login yet. The login work replaces these policies.
-- The GRANTs are needed because Supabase no longer gives new tables API access
-- by default (existing projects: from 30 October 2026).
-- Where a table already has a policy it is left alone, so running this again
-- does not re-open tables that have been locked down.
ALTER TABLE public.buyer_advance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_old_balances ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['buyer_advance_transactions', 'buyer_old_balances'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
        'Allow all access to ' || t, t);
    END IF;

    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, service_role', t);

    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t
               AND roles && ARRAY['anon', 'public']::name[]) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO anon', t);
    END IF;
  END LOOP;
END $$;

-- Tell the API about the new tables straight away
NOTIFY pgrst, 'reload schema';

COMMIT;
