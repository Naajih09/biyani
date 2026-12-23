-- Invoice discount: amount deducted from the item subtotal at creation
-- (entered as a fixed naira amount or a % in the app, stored as kobo).
-- seller_invoices."totalKobo" remains the net payable total, so balances,
-- payments, dashboard and proof-pack maths are unchanged.
-- Also applied automatically on API startup (server/db.ts MIGRATIONS).
ALTER TABLE seller_invoices
  ADD COLUMN IF NOT EXISTS "discountKobo" INTEGER NOT NULL DEFAULT 0;
