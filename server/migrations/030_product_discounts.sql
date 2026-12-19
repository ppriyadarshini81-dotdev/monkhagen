ALTER TABLE products ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2)
  CHECK (discount_percent >= 0 AND discount_percent < 100);
