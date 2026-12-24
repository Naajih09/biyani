-- Biyani KYB privacy tightening (2026-12-24): explicit consent record +
-- auto-delete document images 30 days after a FINAL decision.
-- server/db.ts applies these idempotently on startup; file keeps history.
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "consentAt" TEXT;
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "consentVersion" TEXT;
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "decidedAt" TEXT;
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "documentsDeletedAt" TEXT;
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "documentKinds" TEXT;
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "legalHoldAt" TEXT;
ALTER TABLE public.seller_verifications ADD COLUMN IF NOT EXISTS "legalHoldReason" TEXT;
UPDATE public.seller_verifications SET "decidedAt" = "reviewedAt"
 WHERE "decidedAt" IS NULL AND status IN ('verified', 'rejected')
   AND "reviewedAt" IS NOT NULL;
