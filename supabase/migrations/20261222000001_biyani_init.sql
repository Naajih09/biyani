-- Biyani initial schema — shares Verifi's Supabase project (seller_ prefix).
-- Idempotent. RLS enabled with no policies: API connects as postgres and
-- enforces ownership in code; direct Data-API access is denied.
-- Money columns are integer kobo.

CREATE TABLE IF NOT EXISTS public.seller_users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT,
  "authProvider" TEXT NOT NULL DEFAULT 'dev', "authSubject" TEXT,
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
  UNIQUE ("authProvider", "authSubject"));
CREATE TABLE IF NOT EXISTS public.seller_profiles (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL UNIQUE REFERENCES public.seller_users(id) ON DELETE CASCADE,
  "businessName" TEXT NOT NULL, whatsapp TEXT NOT NULL,
  "bankName" TEXT, "accountNumber" TEXT, "accountName" TEXT,
  "paymentLink" TEXT, language TEXT NOT NULL DEFAULT 'en',
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS public.seller_customers (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, whatsapp TEXT NOT NULL,
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
  UNIQUE ("ownerId", whatsapp));
CREATE TABLE IF NOT EXISTS public.seller_invoices (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  "customerId" TEXT NOT NULL REFERENCES public.seller_customers(id) ON DELETE CASCADE,
  number TEXT NOT NULL, "totalKobo" INTEGER NOT NULL,
  "dueDate" TEXT, note TEXT,
  "publicToken" TEXT NOT NULL UNIQUE, "receiptToken" TEXT NOT NULL UNIQUE,
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
  UNIQUE ("ownerId", number));
CREATE INDEX IF NOT EXISTS seller_invoices_owner_idx ON public.seller_invoices ("ownerId", "createdAt");
CREATE TABLE IF NOT EXISTS public.seller_invoice_items (
  id TEXT PRIMARY KEY,
  "invoiceId" TEXT NOT NULL REFERENCES public.seller_invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL, quantity DOUBLE PRECISION NOT NULL,
  "unitPriceKobo" INTEGER NOT NULL, "lineTotalKobo" INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS public.seller_payments (
  id TEXT PRIMARY KEY,
  "invoiceId" TEXT NOT NULL REFERENCES public.seller_invoices(id) ON DELETE CASCADE,
  "amountKobo" INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'transfer',
  note TEXT, "paidAt" TEXT NOT NULL, "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_payments_invoice_idx ON public.seller_payments ("invoiceId");
CREATE TABLE IF NOT EXISTS public.seller_reminders_log (
  id TEXT PRIMARY KEY,
  "invoiceId" TEXT NOT NULL REFERENCES public.seller_invoices(id) ON DELETE CASCADE,
  language TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'whatsapp',
  "sentAt" TEXT NOT NULL);

ALTER TABLE public.seller_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_reminders_log ENABLE ROW LEVEL SECURITY;
