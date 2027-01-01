-- Optional second bank account (2027-01-01): sellers can give customers
-- two transfer destinations on invoices / public pay pages. Nullable and
-- additive, so existing profiles keep working unchanged.
ALTER TABLE seller_profiles ADD COLUMN IF NOT EXISTS "bankName2" TEXT;
ALTER TABLE seller_profiles ADD COLUMN IF NOT EXISTS "accountNumber2" TEXT;
ALTER TABLE seller_profiles ADD COLUMN IF NOT EXISTS "accountName2" TEXT;
