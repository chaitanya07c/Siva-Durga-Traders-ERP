-- Migration: Add buyer_advance_transactions and buyer_old_balances tables
-- Safe, additive, non-destructive migration for Siva Durga Traders ERP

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
