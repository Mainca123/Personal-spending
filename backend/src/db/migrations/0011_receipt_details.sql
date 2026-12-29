ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS receipt_details jsonb;

ALTER TABLE transactions
  DROP CONSTRAINT IF EXISTS transactions_source_check;

ALTER TABLE transactions
  ADD CONSTRAINT transactions_source_check
  CHECK (source IN ('manual', 'receipt_scan', 'qr_static', 'qr_dynamic', 'sepay_webhook'));
