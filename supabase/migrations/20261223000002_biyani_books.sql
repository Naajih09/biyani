-- Biyani Phase 1 books: products/inventory, sales ledger, expenses, stock moves.
-- Idempotent. Note: server/db.ts also CREATE TABLE IF NOT EXISTS these on
-- startup (postgres + sqlite), so deploy alone applies this migration.
-- Money integer kobo; quantities may be fractional (e.g. 2.5 kg).
CREATE TABLE IF NOT EXISTS public.seller_products (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'piece',
  "costKobo" INTEGER NOT NULL DEFAULT 0, "sellKobo" INTEGER NOT NULL DEFAULT 0,
  "stockQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "lowStockThreshold" DOUBLE PRECISION NOT NULL DEFAULT 5,
  active INTEGER NOT NULL DEFAULT 1,
  "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_products_owner_idx ON public.seller_products ("ownerId", name);
CREATE TABLE IF NOT EXISTS public.seller_sales (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  "invoiceId" TEXT, "customerName" TEXT,
  "totalKobo" INTEGER NOT NULL, "costKobo" INTEGER NOT NULL DEFAULT 0,
  "paidKobo" INTEGER NOT NULL DEFAULT 0,
  method TEXT NOT NULL DEFAULT 'cash', source TEXT NOT NULL DEFAULT 'manual', note TEXT,
  "soldAt" TEXT NOT NULL, "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_sales_owner_idx ON public.seller_sales ("ownerId", "soldAt");
CREATE TABLE IF NOT EXISTS public.seller_sale_items (
  id TEXT PRIMARY KEY,
  "saleId" TEXT NOT NULL REFERENCES public.seller_sales(id) ON DELETE CASCADE,
  "productId" TEXT, description TEXT NOT NULL, quantity DOUBLE PRECISION NOT NULL,
  "unitPriceKobo" INTEGER NOT NULL, "unitCostKobo" INTEGER NOT NULL DEFAULT 0,
  "lineTotalKobo" INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS public.seller_expenses (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES public.seller_users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'other', description TEXT NOT NULL,
  "amountKobo" INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'cash',
  "spentAt" TEXT NOT NULL, "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_expenses_owner_idx ON public.seller_expenses ("ownerId", "spentAt");
CREATE TABLE IF NOT EXISTS public.seller_stock_moves (
  id TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL, "productId" TEXT NOT NULL,
  delta DOUBLE PRECISION NOT NULL, reason TEXT NOT NULL, "refId" TEXT,
  "createdAt" TEXT NOT NULL);
ALTER TABLE public.seller_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_stock_moves ENABLE ROW LEVEL SECURITY;
