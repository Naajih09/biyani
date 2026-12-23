-- Invoice customer-name snapshot: customers are keyed by WhatsApp number,
-- so a later invoice on the same number under another name renamed earlier
-- invoices in the dashboard. Snapshot the name per invoice; backfill from
-- the linked ledger sale (stored correctly), else current customer name.
-- Also applied automatically on API startup (server/db.ts MIGRATIONS).
ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "customerName" TEXT;

UPDATE seller_invoices SET "customerName" = (
  SELECT s."customerName" FROM seller_sales s
  WHERE s."invoiceId" = seller_invoices.id AND s."customerName" IS NOT NULL
  ORDER BY s."createdAt" ASC LIMIT 1)
WHERE "customerName" IS NULL;

UPDATE seller_invoices SET "customerName" = (
  SELECT c.name FROM seller_customers c WHERE c.id = seller_invoices."customerId")
WHERE "customerName" IS NULL;
