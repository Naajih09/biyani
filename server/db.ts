/**
 * Database layer — same proven pattern as Verifi.
 * Local dev: SQLite via node:sqlite (real file, zero setup).
 * Production: Supabase Postgres via `pg` (transaction-pooler DATABASE_URL).
 * Tables are seller_-prefixed so Biyani can share the existing Supabase
 * project (ref rqdfxfvbinkrftrocrhg) with Verifi; RLS is enabled with no
 * policies in supabase/migrations — the API connects as postgres and
 * enforces ownership in code. Money columns are integer kobo.
 */

export interface SqlDb {
  dialect: 'sqlite' | 'postgres'
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  close(): Promise<void>
}

const TABLES = [
  `CREATE TABLE IF NOT EXISTS seller_users (
     id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT,
     "authProvider" TEXT NOT NULL DEFAULT 'dev', "authSubject" TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL, "lastSeenAt" TEXT,
     UNIQUE ("authProvider", "authSubject"))`,
  `CREATE TABLE IF NOT EXISTS seller_profiles (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL UNIQUE REFERENCES seller_users(id) ON DELETE CASCADE,
     "businessName" TEXT NOT NULL, "whatsapp" TEXT NOT NULL,
     "bankName" TEXT, "accountNumber" TEXT, "accountName" TEXT,
     "bankName2" TEXT, "accountNumber2" TEXT, "accountName2" TEXT,
     "paymentLink" TEXT, language TEXT NOT NULL DEFAULT 'en',
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seller_customers (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, "whatsapp" TEXT NOT NULL,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
     UNIQUE ("ownerId", "whatsapp"))`,
  `CREATE TABLE IF NOT EXISTS seller_invoices (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     "customerId" TEXT NOT NULL REFERENCES seller_customers(id) ON DELETE CASCADE,
     number TEXT NOT NULL, "customerName" TEXT, "totalKobo" INTEGER NOT NULL,
     "discountKobo" INTEGER NOT NULL DEFAULT 0,
     "voidedAt" TEXT, "voidReason" TEXT,
     "dueDate" TEXT, note TEXT,
     "publicToken" TEXT NOT NULL UNIQUE, "receiptToken" TEXT NOT NULL UNIQUE,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
     UNIQUE ("ownerId", number))`,
  `CREATE INDEX IF NOT EXISTS seller_invoices_owner_idx ON seller_invoices ("ownerId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS seller_invoice_items (
     id TEXT PRIMARY KEY,
     "invoiceId" TEXT NOT NULL REFERENCES seller_invoices(id) ON DELETE CASCADE,
     description TEXT NOT NULL, quantity DOUBLE PRECISION NOT NULL,
     "unitPriceKobo" INTEGER NOT NULL, "lineTotalKobo" INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seller_payments (
     id TEXT PRIMARY KEY,
     "invoiceId" TEXT NOT NULL REFERENCES seller_invoices(id) ON DELETE CASCADE,
     "amountKobo" INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'transfer',
     note TEXT, "paidAt" TEXT NOT NULL, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_payments_invoice_idx ON seller_payments ("invoiceId")`,
  `CREATE TABLE IF NOT EXISTS seller_reminders_log (
     id TEXT PRIMARY KEY,
     "invoiceId" TEXT NOT NULL REFERENCES seller_invoices(id) ON DELETE CASCADE,
     language TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'whatsapp',
     "sentAt" TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seller_products (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'piece',
     "costKobo" INTEGER NOT NULL DEFAULT 0, "sellKobo" INTEGER NOT NULL DEFAULT 0,
     "stockQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
     "lowStockThreshold" DOUBLE PRECISION NOT NULL DEFAULT 5,
     active INTEGER NOT NULL DEFAULT 1,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_products_owner_idx ON seller_products ("ownerId", name)`,
  `CREATE TABLE IF NOT EXISTS seller_sales (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     "invoiceId" TEXT, "customerName" TEXT,
     "totalKobo" INTEGER NOT NULL, "costKobo" INTEGER NOT NULL DEFAULT 0,
     "paidKobo" INTEGER NOT NULL DEFAULT 0,
     method TEXT NOT NULL DEFAULT 'cash', source TEXT NOT NULL DEFAULT 'manual', note TEXT,
     "soldAt" TEXT NOT NULL, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_sales_owner_idx ON seller_sales ("ownerId", "soldAt")`,
  `CREATE TABLE IF NOT EXISTS seller_sale_items (
     id TEXT PRIMARY KEY,
     "saleId" TEXT NOT NULL REFERENCES seller_sales(id) ON DELETE CASCADE,
     "productId" TEXT, description TEXT NOT NULL, quantity DOUBLE PRECISION NOT NULL,
     "unitPriceKobo" INTEGER NOT NULL, "unitCostKobo" INTEGER NOT NULL DEFAULT 0,
     "lineTotalKobo" INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seller_expenses (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     category TEXT NOT NULL DEFAULT 'other', description TEXT NOT NULL,
     "amountKobo" INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'cash',
     "spentAt" TEXT NOT NULL, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_expenses_owner_idx ON seller_expenses ("ownerId", "spentAt")`,
  `CREATE TABLE IF NOT EXISTS seller_stock_moves (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL, "productId" TEXT NOT NULL,
     delta DOUBLE PRECISION NOT NULL, reason TEXT NOT NULL, "refId" TEXT,
     "createdAt" TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seller_day_closes (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     "closeDate" TEXT NOT NULL,
     "cashKobo" INTEGER NOT NULL DEFAULT 0, "transferKobo" INTEGER NOT NULL DEFAULT 0,
     "posKobo" INTEGER NOT NULL DEFAULT 0, "countedKobo" INTEGER NOT NULL DEFAULT 0,
     "recordedSalesKobo" INTEGER NOT NULL DEFAULT 0,
     "recordedCollectedKobo" INTEGER NOT NULL DEFAULT 0,
     "expensesKobo" INTEGER NOT NULL DEFAULT 0, "gapKobo" INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL, note TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
     UNIQUE ("ownerId", "closeDate"))`,
  `CREATE TABLE IF NOT EXISTS seller_receipt_photos (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL DEFAULT 'expense', "refId" TEXT,
     "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL,
     "sizeBytes" INTEGER NOT NULL, "dataUrl" TEXT NOT NULL,
     "ocrEngine" TEXT NOT NULL DEFAULT 'manual',
     status TEXT NOT NULL DEFAULT 'approved', "draftCategory" TEXT,
     "draftDescription" TEXT, "draftAmountKobo" INTEGER, "draftMethod" TEXT,
     "reviewedAt" TEXT, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_receipt_photos_owner_idx ON seller_receipt_photos ("ownerId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS seller_proof_packs (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     token TEXT NOT NULL UNIQUE, title TEXT,
     snapshot TEXT NOT NULL,
     "viewCount" INTEGER NOT NULL DEFAULT 0,
     "revokedAt" TEXT, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_proof_packs_owner_idx ON seller_proof_packs ("ownerId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS seller_feedback (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT REFERENCES seller_users(id) ON DELETE SET NULL,
     name TEXT, email TEXT, rating INTEGER, category TEXT NOT NULL DEFAULT 'general',
     message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
     source TEXT NOT NULL DEFAULT 'landing',
     "ipHash" TEXT, "messageHash" TEXT, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_feedback_created_idx ON seller_feedback ("createdAt")`,
  `CREATE INDEX IF NOT EXISTS seller_feedback_ip_idx ON seller_feedback ("ipHash", "createdAt")`,
  // Admin roles live in the DB, not an env allowlist: exactly one seeded
  // super-admin, who alone can grant/revoke 'admin' from the dashboard.
  `CREATE TABLE IF NOT EXISTS seller_admins (
     email TEXT PRIMARY KEY,
     role TEXT NOT NULL DEFAULT 'admin',
     "grantedBy" TEXT, "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seller_admin_audit (
     id TEXT PRIMARY KEY,
     "actorEmail" TEXT NOT NULL, "targetEmail" TEXT NOT NULL,
     action TEXT NOT NULL, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_admin_audit_created_idx ON seller_admin_audit ("createdAt")`,
  // Append-only audit trail for sensitive seller actions (void, discount
  // edit, export). No FK: rows survive account deletion anonymously by id.
  `CREATE TABLE IF NOT EXISTS seller_audit_log (
     id TEXT PRIMARY KEY, "ownerId" TEXT, action TEXT NOT NULL,
     entity TEXT, "entityId" TEXT, detail TEXT, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_audit_log_owner_idx ON seller_audit_log ("ownerId", "createdAt")`,
  // KYB verification gate: signup/private books stay open, but public
  // money-facing sharing (invoice/receipt/proof links + payment details)
  // requires status='verified'. Documents are DB-private (dataUrl, same
  // pattern as receipt photos), served only to admins — never public URLs.
  `CREATE TABLE IF NOT EXISTS seller_verifications (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL UNIQUE REFERENCES seller_users(id) ON DELETE CASCADE,
     status TEXT NOT NULL DEFAULT 'unverified',
     "previousStatus" TEXT,
     "ownerFullName" TEXT, phone TEXT, "businessName" TEXT, address TEXT,
     category TEXT, "bankAccountName" TEXT, "evidenceType" TEXT,
     "reviewNote" TEXT, "reviewedBy" TEXT,
     "submittedAt" TEXT, "reviewedAt" TEXT,
     "consentAt" TEXT, "consentVersion" TEXT,
     "decidedAt" TEXT, "documentsDeletedAt" TEXT, "documentKinds" TEXT,
     "legalHoldAt" TEXT, "legalHoldReason" TEXT,
     "frozenAt" TEXT, "frozenReason" TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_verifications_status_idx
     ON seller_verifications (status, "submittedAt")`,
  `CREATE TABLE IF NOT EXISTS seller_verification_documents (
     id TEXT PRIMARY KEY,
     "verificationId" TEXT NOT NULL REFERENCES seller_verifications(id) ON DELETE CASCADE,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL,
     "sizeBytes" INTEGER NOT NULL, "dataUrl" TEXT NOT NULL,
     "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_verification_documents_owner_idx
     ON seller_verification_documents ("ownerId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS seller_business_reports (
     id TEXT PRIMARY KEY,
     "ownerId" TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
     "invoiceId" TEXT, source TEXT NOT NULL DEFAULT 'invoice',
     category TEXT NOT NULL DEFAULT 'other', message TEXT NOT NULL,
     "reporterContact" TEXT, status TEXT NOT NULL DEFAULT 'new',
     "ipHash" TEXT, "reviewedBy" TEXT, "reviewedAt" TEXT,
     "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS seller_business_reports_owner_idx
     ON seller_business_reports ("ownerId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS seller_business_reports_ip_idx
     ON seller_business_reports ("ipHash", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS seller_invoice_items_invoice_idx ON seller_invoice_items ("invoiceId")`,
  `CREATE INDEX IF NOT EXISTS seller_sale_items_sale_idx ON seller_sale_items ("saleId")`,
  `CREATE INDEX IF NOT EXISTS seller_sale_items_product_idx ON seller_sale_items ("productId")`,
  `CREATE INDEX IF NOT EXISTS seller_stock_moves_owner_product_idx ON seller_stock_moves ("ownerId", "productId")`,
  `CREATE INDEX IF NOT EXISTS seller_sales_invoice_idx ON seller_sales ("invoiceId")`,
  `CREATE INDEX IF NOT EXISTS seller_reminders_invoice_idx ON seller_reminders_log ("invoiceId")`,
  `CREATE INDEX IF NOT EXISTS seller_feedback_owner_idx ON seller_feedback ("ownerId")`,
  `CREATE INDEX IF NOT EXISTS seller_users_created_idx ON seller_users ("createdAt")`,
  `CREATE INDEX IF NOT EXISTS seller_users_last_seen_idx ON seller_users ("lastSeenAt")`,
  `CREATE TABLE IF NOT EXISTS seller_schema_meta (id INTEGER PRIMARY KEY, version INTEGER NOT NULL)`,
  // Seed the one super-admin on every startup (idempotent; also repairs a
  // deleted/demoted seed row so the owner can never be locked out).
  `INSERT INTO seller_admins (email, role, "grantedBy", "createdAt", "updatedAt")
   VALUES ('biznaajih@gmail.com', 'super_admin', 'seed',
           '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:00.000Z')
   ON CONFLICT (email) DO UPDATE SET role = 'super_admin'`,
]

/** Additive migrations for existing DBs + repair backfill.
 *  Invoice customerName is a snapshot taken at creation: customers are keyed
 *  by WhatsApp number, so a later invoice on the same number under another
 *  name must not rename earlier invoices. Backfill recovers the original
 *  name from the linked ledger sale (stored correctly at creation), else
 *  the current customer name. */
const MIGRATIONS = [
  // Optional second bank account (2027-01-01): sellers can give customers
  // two transfer destinations. Nullable, so existing profiles are unchanged.
  `ALTER TABLE seller_profiles ADD COLUMN IF NOT EXISTS "bankName2" TEXT`,
  `ALTER TABLE seller_profiles ADD COLUMN IF NOT EXISTS "accountNumber2" TEXT`,
  `ALTER TABLE seller_profiles ADD COLUMN IF NOT EXISTS "accountName2" TEXT`,
  `ALTER TABLE seller_users ADD COLUMN IF NOT EXISTS "lastSeenAt" TEXT`,
  `ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "customerName" TEXT`,
  `ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "discountKobo" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "voidedAt" TEXT`,
  `ALTER TABLE seller_invoices ADD COLUMN IF NOT EXISTS "voidReason" TEXT`,
  `UPDATE seller_invoices SET "customerName" = (
     SELECT s."customerName" FROM seller_sales s
     WHERE s."invoiceId" = seller_invoices.id AND s."customerName" IS NOT NULL
     ORDER BY s."createdAt" ASC LIMIT 1)
   WHERE "customerName" IS NULL`,
  `UPDATE seller_invoices SET "customerName" = (
     SELECT c.name FROM seller_customers c WHERE c.id = seller_invoices."customerId")
   WHERE "customerName" IS NULL`,
  // KYB privacy tightening (2026-12-24): consent record + 30-day
  // post-decision document purge with legal hold.
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "consentAt" TEXT`,
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "consentVersion" TEXT`,
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "decidedAt" TEXT`,
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "documentsDeletedAt" TEXT`,
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "documentKinds" TEXT`,
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "legalHoldAt" TEXT`,
  `ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS "legalHoldReason" TEXT`,
  // Backfill final-decision time for rows decided before this column
  // existed (request_documents also lands in 'rejected' but, going
  // forward, leaves decidedAt NULL so its documents are not purged).
  // Receipt approval queue (2026-12-30): receipt -> draft -> approve.
  // Legacy photos were saved already-recorded, so default 'approved'.
  `ALTER TABLE seller_receipt_photos ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved'`,
  `ALTER TABLE seller_receipt_photos ADD COLUMN IF NOT EXISTS "draftCategory" TEXT`,
  `ALTER TABLE seller_receipt_photos ADD COLUMN IF NOT EXISTS "draftDescription" TEXT`,
  `ALTER TABLE seller_receipt_photos ADD COLUMN IF NOT EXISTS "draftAmountKobo" INTEGER`,
  `ALTER TABLE seller_receipt_photos ADD COLUMN IF NOT EXISTS "draftMethod" TEXT`,
  `ALTER TABLE seller_receipt_photos ADD COLUMN IF NOT EXISTS "reviewedAt" TEXT`,
  `CREATE INDEX IF NOT EXISTS seller_receipt_photos_queue_idx ON seller_receipt_photos ("ownerId", status, "createdAt")`,
  `UPDATE seller_verifications SET "decidedAt" = "reviewedAt"
   WHERE "decidedAt" IS NULL AND status IN ('verified', 'rejected')
     AND "reviewedAt" IS NOT NULL`,
]

async function createSqliteDb(databaseUrl: string | undefined): Promise<SqlDb> {
  const { DatabaseSync } = await import('node:sqlite')
  let path = '.data/biyani.db'
  if (databaseUrl === ':memory:' || databaseUrl === 'file::memory:') path = ':memory:'
  else if (databaseUrl) path = databaseUrl.replace(/^file:/, '')
  if (path !== ':memory:') {
    const { mkdirSync } = await import('node:fs')
    const { dirname } = await import('node:path')
    mkdirSync(dirname(path) || '.', { recursive: true })
  }
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  for (const sql of TABLES) db.exec(sql.replaceAll('DOUBLE PRECISION', 'REAL'))
  for (const sql of MIGRATIONS) {
    try { db.exec(sql.replace('ADD COLUMN IF NOT EXISTS', 'ADD COLUMN')) } catch { /* column exists */ }
  }
  return {
    dialect: 'sqlite',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = db.prepare(sql)
      const bound = params.map((p) =>
        typeof p === 'boolean' ? (p ? 1 : 0) : p === undefined ? null : p,
      ) as never[]
      if (/^\s*(select|pragma)/i.test(sql)) return stmt.all(...bound) as T[]
      stmt.run(...bound)
      return []
    },
    async close() {
      db.close()
    },
  }
}


/** Strip Prisma-only query params (pgbouncer, connection_limit) that `pg`
 *  would forward to the server and choke on. */
function sanitizePgUrl(raw: string): string {
  try {
    const u = new URL(raw)
    u.searchParams.delete('pgbouncer')
    u.searchParams.delete('connection_limit')
    // sslmode=require in the URL overrides Pool ssl.rejectUnauthorized=false
    // and Supabase's chain then fails verification; Pool ssl config governs.
    u.searchParams.delete('sslmode')
    return u.toString()
  } catch {
    return raw
  }
}

async function createPostgresDb(rawUrl: string): Promise<SqlDb> {
  const databaseUrl = sanitizePgUrl(rawUrl)
  const { default: pg } = await import('pg')
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: /sslmode=disable/.test(databaseUrl)
      ? false
      : /@(localhost|127\.0\.0\.1)/.test(databaseUrl)
        ? false
        : { rejectUnauthorized: false },
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    query_timeout: 20_000,
  })
  // Cold-start guard: schema setup runs once per schema version, not on
  // every serverless instance. Bump SCHEMA_VERSION when TABLES/MIGRATIONS
  // change; the first instance after deploy applies them and records it.
  const SCHEMA_VERSION = 4
  let schemaReady = false
  try {
    const r = await pool.query('SELECT version FROM seller_schema_meta WHERE id = 1')
    schemaReady = Number(r.rows[0]?.version ?? 0) >= SCHEMA_VERSION
  } catch { schemaReady = false }
  if (!schemaReady) {
    for (const sql of TABLES) await pool.query(sql)
    for (const sql of MIGRATIONS) await pool.query(sql)
    await pool.query(
      'INSERT INTO seller_schema_meta (id, version) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version',
      [SCHEMA_VERSION],
    )
  }
  return {
    dialect: 'postgres',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      let i = 0
      const pgSql = sql.replaceAll('?', () => `$${++i}`)
      const res = await pool.query(pgSql, params as never[])
      return res.rows as T[]
    },
    async close() {
      await pool.end()
    },
  }
}

let cached: Promise<SqlDb> | null = null

export function getDb(): Promise<SqlDb> {
  if (!cached) {
    // Integration-provisioned vars first: a manually set DATABASE_URL may
    // hold a stale (pre-rotation) password.
    const url =
      process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL ||
      process.env.SUPABASE_DB_URL ||
      process.env.DATABASE_URL
    cached = url && /^postgres(ql)?:\/\//.test(url) ? createPostgresDb(url) : createSqliteDb(url)
    cached.catch(() => {
      cached = null
    })
  }
  return cached
}

export async function resetDbForTests(databaseUrl: string): Promise<SqlDb> {
  if (cached) {
    const old = await cached.catch(() => null)
    await old?.close().catch(() => {})
  }
  process.env.DATABASE_URL = databaseUrl
  cached = null
  return getDb()
}
