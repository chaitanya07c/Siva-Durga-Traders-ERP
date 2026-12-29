-- ============================================================================
-- SIVA DURGA TRADERS ERP - MASTER DATABASE SCHEMA (Production v2.0)
-- Consolidates all baseline tables, columns, indexes, constraints, views,
-- functions, triggers, and RLS policies (from migration1.sql to migration30.sql).
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.businesses') IS NOT NULL THEN
    RAISE EXCEPTION 'Nothing was changed. This database holds many businesses. Run many_businesses.sql instead, or one business could see another.';
  END IF;
END $$;


-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- 2.1 SHOPS REGISTRY
CREATE TABLE IF NOT EXISTS public.shops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    name_te TEXT,
    type TEXT NOT NULL, -- 'Wine', 'Akividu Wine', 'Iron', 'Local Shop'
    landmark TEXT,
    landmark_te TEXT,
    contact_person TEXT,
    contact_person_te TEXT,
    mobile TEXT,
    whatsapp TEXT,
    upi_id TEXT, -- for paying the shop through PhonePe
    upi_qr TEXT, -- text of the shop's own payment QR code
    phonepe_number TEXT, -- when it differs from the contact number
    address TEXT,
    address_te TEXT,
    purchase_rate TEXT,
    marked_for_loading BOOLEAN DEFAULT false,
    marked_for_combined_bill BOOLEAN NOT NULL DEFAULT false,
    combinable_shop_ids JSONB DEFAULT '[]'::jsonb,
    shop_rates JSONB NOT NULL DEFAULT '{}'::jsonb,
    shop_units JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.2 MATERIALS / PRODUCTS CATALOG
CREATE TABLE IF NOT EXISTS public.materials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    name_te TEXT,
    category TEXT NOT NULL, -- 'Beer Bottles', 'Liquor Bottles', 'Other Items'
    category_te TEXT,
    default_cost DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    unit TEXT NOT NULL DEFAULT 'Kg',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.3 BUYERS DIRECTORY
CREATE TABLE IF NOT EXISTS public.buyers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    name_te TEXT,
    mobile TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.4 PURCHASING BILLS (Supplier Invoices)
CREATE TABLE IF NOT EXISTS public.purchases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_number SERIAL UNIQUE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE,
    previous_balance DECIMAL(12, 2) DEFAULT 0,
    advance DECIMAL(12, 2) DEFAULT 0,
    grand_total DECIMAL(12, 2) NOT NULL,
    remarks TEXT,
    payment_status TEXT DEFAULT 'Pending',
    session_id UUID DEFAULT uuid_generate_v4(),
    session_partial_payment DECIMAL(12, 2) DEFAULT 0,
    payment_date DATE,
    payment_history JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.5 PURCHASING BILL ITEMS
CREATE TABLE IF NOT EXISTS public.purchase_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purchase_id UUID REFERENCES public.purchases(id) ON DELETE CASCADE,
    material_id UUID REFERENCES public.materials(id) ON DELETE CASCADE,
    item_name TEXT,
    quantity DECIMAL(12, 2) NOT NULL,
    unit TEXT NOT NULL,
    rate DECIMAL(12, 2) NOT NULL,
    total DECIMAL(12, 2) NOT NULL
);

-- 2.6 SALES BILLS (Customer Invoices)
CREATE TABLE IF NOT EXISTS public.sales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    buyer_name TEXT,
    total_amount DECIMAL(12, 2) NOT NULL,
    advance DECIMAL(12, 2) DEFAULT 0,
    invoice_number TEXT,
    payment_status TEXT DEFAULT 'Pending',
    partial_payment DECIMAL(12, 2) DEFAULT 0,
    payment_date DATE,
    payment_history JSONB DEFAULT '[]'::jsonb,
    remarks TEXT,
    vehicle_number TEXT,
    driver_name TEXT,
    driver_phone TEXT,
    items JSONB NOT NULL DEFAULT '{}'::jsonb,
    additional_expenses JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Ensure additional_expenses column exists if table is already created
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS additional_expenses JSONB DEFAULT '[]'::jsonb;

-- 2.7 SALES BILL ITEMS (Historic / Relational Reference)
CREATE TABLE IF NOT EXISTS public.sale_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sale_id UUID REFERENCES public.sales(id) ON DELETE CASCADE,
    material_id UUID REFERENCES public.materials(id) ON DELETE CASCADE,
    quantity DECIMAL(12, 2) NOT NULL,
    unit TEXT NOT NULL,
    rate DECIMAL(12, 2) NOT NULL,
    total DECIMAL(12, 2) NOT NULL
);

-- 2.8 EMPLOYEES / WORKERS DIRECTORY
CREATE TABLE IF NOT EXISTS public.employees (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    name_te TEXT,
    gender TEXT DEFAULT 'Gents',
    daily_wage DECIMAL(12, 2) NOT NULL,
    status TEXT DEFAULT 'Active',
    mobile TEXT,
    upi_id TEXT, -- for paying the worker through PhonePe
    upi_qr TEXT, -- text of the worker's own payment QR code
    phonepe_number TEXT, -- when it differs from the contact number
    role TEXT DEFAULT 'Worker',
    joining_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.9 WORKER ATTENDANCE LOGS
CREATE TABLE IF NOT EXISTS public.attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL, -- 'Present', 'Absent', 'Half Day'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(employee_id, date)
);

-- 2.10 COMPLETED LOADING LOGS
CREATE TABLE IF NOT EXISTS public.completed_loadings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE,
    shop_name TEXT NOT NULL,
    shop_type TEXT NOT NULL,
    loading_date DATE NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    purchase_bill_number BIGINT,
    purchase_amount DECIMAL(15, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.11 EXPENSES REGISTER
CREATE TABLE IF NOT EXISTS public.expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2.12 RECYCLE BIN & 30-DAY RETENTION
CREATE TABLE IF NOT EXISTS public.recycle_bin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type TEXT NOT NULL DEFAULT 'purchase_bill',
    item_id TEXT NOT NULL,
    title TEXT NOT NULL,
    shop_name TEXT,
    bill_number TEXT,
    amount DECIMAL(12, 2) DEFAULT 0,
    data JSONB NOT NULL,
    deleted_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.13 BUYER ADVANCE TRANSACTIONS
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

-- 2.14 BUYER OLD BALANCES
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

-- 2.15 CASH AND BANK ENTRIES
CREATE TABLE IF NOT EXISTS public.cash_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    type TEXT NOT NULL CHECK (type IN ('Received', 'Paid')),
    amount NUMERIC NOT NULL DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'General',
    remarks TEXT,
    source_module TEXT DEFAULT 'manual',
    source_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bank_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_name TEXT NOT NULL,
    account_nickname TEXT NOT NULL,
    account_number TEXT,
    opening_balance NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bank_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    type TEXT NOT NULL CHECK (type IN ('Credit', 'Debit')),
    amount NUMERIC NOT NULL DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'General',
    remarks TEXT,
    source_module TEXT DEFAULT 'manual',
    source_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.16 SHOP COLUMNS IN THE LIVE DATABASE
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS upi_qr TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS phonepe_number TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS upi_qr TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS phonepe_number TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS owner_name TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS public_suppliers JSONB DEFAULT '[]'::jsonb;

-- ============================================================================
-- 3. FUNCTIONS & TRIGGERS
-- ============================================================================

-- Function to purge expired items (> 30 days) from recycle bin
CREATE OR REPLACE FUNCTION public.purge_expired_recycle_bin_items()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.recycle_bin
  WHERE expires_at <= NOW() OR deleted_at < (NOW() - INTERVAL '30 days');
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger function to automatically purge expired records before any insert
CREATE OR REPLACE FUNCTION public.trigger_purge_expired_recycle_bin()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM public.recycle_bin
  WHERE expires_at <= NOW() OR deleted_at < (NOW() - INTERVAL '30 days');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_purge_expired_recycle_bin ON public.recycle_bin;
CREATE TRIGGER trg_purge_expired_recycle_bin
BEFORE INSERT ON public.recycle_bin
FOR EACH STATEMENT
EXECUTE FUNCTION public.trigger_purge_expired_recycle_bin();

-- ============================================================================
-- 4. DATABASE VIEWS
-- ============================================================================

CREATE OR REPLACE VIEW public.current_stock AS
SELECT 
    m.id AS material_id,
    m.name,
    m.category,
    COALESCE(SUM(pi.quantity), 0) AS total_purchased,
    COALESCE((SELECT SUM(si.quantity) FROM public.sale_items si WHERE si.material_id = m.id), 0) AS total_sold,
    COALESCE(SUM(pi.quantity), 0) - COALESCE((SELECT SUM(si.quantity) FROM public.sale_items si WHERE si.material_id = m.id), 0) AS current_quantity
FROM 
    public.materials m
LEFT JOIN 
    public.purchase_items pi ON m.id = pi.material_id
GROUP BY 
    m.id, m.name, m.category;

-- ============================================================================
-- 5. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_purchases_shop_id ON public.purchases(shop_id);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON public.purchases(date);
CREATE INDEX IF NOT EXISTS idx_purchases_session ON public.purchases(session_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON public.purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_material_id ON public.purchase_items(material_id);
CREATE INDEX IF NOT EXISTS idx_sales_date ON public.sales(date);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_material_id ON public.sale_items(material_id);
CREATE INDEX IF NOT EXISTS idx_attendance_employee_date ON public.attendance(employee_id, date);
CREATE INDEX IF NOT EXISTS idx_completed_loadings_shop ON public.completed_loadings(shop_id);
CREATE INDEX IF NOT EXISTS idx_completed_loadings_date ON public.completed_loadings(loading_date);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(date);
CREATE INDEX IF NOT EXISTS idx_recycle_bin_expires ON public.recycle_bin(expires_at);

CREATE INDEX IF NOT EXISTS idx_buyer_advance_tx_buyer_name
  ON public.buyer_advance_transactions (buyer_name);
CREATE INDEX IF NOT EXISTS idx_buyer_advance_tx_sale_id
  ON public.buyer_advance_transactions (sale_id);
CREATE INDEX IF NOT EXISTS idx_buyer_old_balances_buyer_name
  ON public.buyer_old_balances (buyer_name);

-- ============================================================================
-- 6. ACCESS: ONLY PEOPLE ON THE ACCESS LIST
-- Nobody can use the app until allow_people.sql has put them on the list.
-- ============================================================================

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

-- ============================================================================
-- 7. NOTIFY POSTGREST SCHEMA CACHE RELOAD
-- ============================================================================
NOTIFY pgrst, 'reload schema';
