-- The text of a shop's or worker's own payment QR code, read from a photo.
-- Adds one empty, optional column to each table. Existing records are not changed.
-- Safe to run more than once. Run upi_ids.sql first.
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS upi_qr TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS upi_qr TEXT;

NOTIFY pgrst, 'reload schema';
