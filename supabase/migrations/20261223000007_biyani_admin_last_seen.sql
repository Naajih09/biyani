-- Admin dashboard: last sign-in/activity per seller (throttled writes in API).
ALTER TABLE seller_users ADD COLUMN IF NOT EXISTS "lastSeenAt" TEXT;
