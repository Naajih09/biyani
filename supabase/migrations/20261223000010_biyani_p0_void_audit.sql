-- P0 trust pass: invoice voiding + seller audit log.
-- Applied automatically on API startup too (server/db.ts TABLES/MIGRATIONS);
-- this file keeps the migration history complete. RLS stays enabled with
-- no policies (API connects as postgres and enforces ownership in code).
ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "voidedAt" TEXT;
ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "voidReason" TEXT;
CREATE TABLE IF NOT EXISTS seller_audit_log (
  id TEXT PRIMARY KEY, "ownerId" TEXT, action TEXT NOT NULL,
  entity TEXT, "entityId" TEXT, detail TEXT, "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_audit_log_owner_idx
  ON seller_audit_log ("ownerId", "createdAt");
ALTER TABLE seller_audit_log ENABLE ROW LEVEL SECURITY;
