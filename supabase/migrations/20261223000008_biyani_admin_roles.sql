-- Biyani admin security: DB-backed roles, one seeded super-admin.
-- Replaces the BIYANI_ADMIN_EMAILS env allowlist (naajihibnsiraj@gmail.com
-- default removed). Only the super-admin can grant/revoke 'admin' from
-- the dashboard; every change is audited. Idempotent; server/db.ts also
-- creates + seeds this on startup.
CREATE TABLE IF NOT EXISTS public.seller_admins (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin',
  "grantedBy" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS public.seller_admin_audit (
  id TEXT PRIMARY KEY,
  "actorEmail" TEXT NOT NULL,
  "targetEmail" TEXT NOT NULL,
  action TEXT NOT NULL,
  "createdAt" TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS seller_admin_audit_created_idx
  ON public.seller_admin_audit ("createdAt");
ALTER TABLE public.seller_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_admin_audit ENABLE ROW LEVEL SECURITY;

-- The one and only initial admin.
INSERT INTO public.seller_admins (email, role, "grantedBy", "createdAt", "updatedAt")
VALUES ('biznaajih@gmail.com', 'super_admin', 'seed',
        '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:00.000Z')
ON CONFLICT (email) DO UPDATE SET role = 'super_admin';
