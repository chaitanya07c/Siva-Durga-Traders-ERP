-- UPI IDs for paying shops and workers through PhonePe.
-- Adds one empty, optional column to each table. Existing records are not changed.
-- Safe to run more than once.
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS upi_id TEXT;

NOTIFY pgrst, 'reload schema';
