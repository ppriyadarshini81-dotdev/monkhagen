-- Keep existing percentage discounts intact until an administrator changes them.
ALTER TABLE products ADD COLUMN IF NOT EXISTS sale_price NUMERIC(10,2)
  CHECK (sale_price > 0 AND sale_price <= base_price);
