-- Biyani Phase 3: proof packs (dated snapshot, shareable token, revocable).
-- Idempotent; server/db.ts also creates this on startup.
CREATE TABLE IF NOT EXISTS public.seller_proof_packs (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE, title TEXT,
  snapshot TEXT NOT NULL,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "revokedAt" TEXT, "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_proof_packs_owner_idx
  ON public.seller_proof_packs ("ownerId", "createdAt");
ALTER TABLE public.seller_proof_packs ENABLE ROW LEVEL SECURITY;
