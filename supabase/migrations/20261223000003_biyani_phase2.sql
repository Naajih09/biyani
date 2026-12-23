-- Biyani Phase 2: day-close reconciliation + receipt photos.
-- Idempotent; server/db.ts also creates these on startup.
CREATE TABLE IF NOT EXISTS public.seller_day_closes (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  "closeDate" TEXT NOT NULL,
  "cashKobo" INTEGER NOT NULL DEFAULT 0, "transferKobo" INTEGER NOT NULL DEFAULT 0,
  "posKobo" INTEGER NOT NULL DEFAULT 0, "countedKobo" INTEGER NOT NULL DEFAULT 0,
  "recordedSalesKobo" INTEGER NOT NULL DEFAULT 0,
  "recordedCollectedKobo" INTEGER NOT NULL DEFAULT 0,
  "expensesKobo" INTEGER NOT NULL DEFAULT 0, "gapKobo" INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL, note TEXT,
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
  UNIQUE ("ownerId", "closeDate"));
CREATE TABLE IF NOT EXISTS public.seller_receipt_photos (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'expense', "refId" TEXT,
  "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL, "dataUrl" TEXT NOT NULL,
  "ocrEngine" TEXT NOT NULL DEFAULT 'manual',
  "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_receipt_photos_owner_idx
  ON public.seller_receipt_photos ("ownerId", "createdAt");
ALTER TABLE public.seller_day_closes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_receipt_photos ENABLE ROW LEVEL SECURITY;
