-- Biyani KYB verification gate (2026-12-24).
-- Signup/private books stay open; public invoice/receipt/proof sharing
-- requires seller_verifications.status = 'verified' (admin-approved).
-- Documents are DB-private (dataUrl, same pattern as receipt photos),
-- served only through the admin API — no public storage URLs.
-- server/db.ts also creates these idempotently on startup, so deploying
-- the API applies this migration; this file keeps history complete.
-- RLS enabled with no policies (API connects as postgres, enforces in code).
CREATE TABLE IF NOT EXISTS public.seller_verifications (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL UNIQUE REFERENCES public.seller_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'unverified',
  "previousStatus" TEXT,
  "ownerFullName" TEXT, phone TEXT, "businessName" TEXT, address TEXT,
  category TEXT, "bankAccountName" TEXT, "evidenceType" TEXT,
  "reviewNote" TEXT, "reviewedBy" TEXT,
  "submittedAt" TEXT, "reviewedAt" TEXT,
  "frozenAt" TEXT, "frozenReason" TEXT,
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_verifications_status_idx
  ON public.seller_verifications (status, "submittedAt");
CREATE TABLE IF NOT EXISTS public.seller_verification_documents (
  id TEXT PRIMARY KEY,
  "verificationId" TEXT NOT NULL REFERENCES public.seller_verifications(id) ON DELETE CASCADE,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL, "dataUrl" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_verification_documents_owner_idx
  ON public.seller_verification_documents ("ownerId", "createdAt");
CREATE TABLE IF NOT EXISTS public.seller_business_reports (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  "invoiceId" TEXT, source TEXT NOT NULL DEFAULT 'invoice',
  category TEXT NOT NULL DEFAULT 'other', message TEXT NOT NULL,
  "reporterContact" TEXT, status TEXT NOT NULL DEFAULT 'new',
  "ipHash" TEXT, "reviewedBy" TEXT, "reviewedAt" TEXT,
  "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_business_reports_owner_idx
  ON public.seller_business_reports ("ownerId", "createdAt");
CREATE INDEX IF NOT EXISTS seller_business_reports_ip_idx
  ON public.seller_business_reports ("ipHash", "createdAt");
ALTER TABLE public.seller_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_business_reports ENABLE ROW LEVEL SECURITY;
