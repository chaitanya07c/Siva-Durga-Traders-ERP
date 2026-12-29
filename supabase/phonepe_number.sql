-- The mobile number a shop or worker uses for PhonePe, when it differs from the contact number.
-- Adds one empty, optional column to each table. Existing records are not changed.
-- Safe to run more than once.
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS phonepe_number TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS phonepe_number TEXT;

NOTIFY pgrst, 'reload schema';
