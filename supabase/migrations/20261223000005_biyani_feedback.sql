-- Biyani feedback: public landing form, admin inbox. Idempotent;
-- server/db.ts also creates this on startup.
CREATE TABLE IF NOT EXISTS public.seller_feedback (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT REFERENCES public.seller_users(id) ON DELETE SET NULL,
  name TEXT, email TEXT, rating INTEGER, category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  source TEXT NOT NULL DEFAULT 'landing',
  "ipHash" TEXT, "messageHash" TEXT, "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_feedback_created_idx
  ON public.seller_feedback ("createdAt");
CREATE INDEX IF NOT EXISTS seller_feedback_ip_idx
  ON public.seller_feedback ("ipHash", "createdAt");
ALTER TABLE public.seller_feedback ENABLE ROW LEVEL SECURITY;
