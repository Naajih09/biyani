/**
 * Shared backup/restore core for Biyani (2026-12-28).
 *
 * Why: Biyani runs on Supabase Free, which takes NO automatic backups.
 * These scripts export every seller_* table (plus Supabase auth users when
 * reachable) into one JSON document, encrypted with AES-256-GCM. The dump
 * contains bank details and KYB documents, so plaintext output is refused
 * unless --allow-plaintext is passed explicitly (local drills only).
 *
 * Key: BIYANI_BACKUP_ENCRYPTION_KEY = base64(32 bytes) or 64 hex chars.
 * Generate: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 * Losing the key = losing every backup. Keep a copy outside GitHub.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/** Parent tables first so a restore inserts in FK-safe order. */
export const TABLES = [
  'seller_users', 'seller_profiles', 'seller_customers', 'seller_invoices',
  'seller_invoice_items', 'seller_payments', 'seller_reminders_log',
  'seller_products', 'seller_sales', 'seller_sale_items', 'seller_expenses',
  'seller_stock_moves', 'seller_day_closes', 'seller_receipt_photos',
  'seller_proof_packs', 'seller_feedback', 'seller_admins',
  'seller_admin_audit', 'seller_audit_log', 'seller_verifications',
  'seller_verification_documents', 'seller_business_reports',
]

export function parseKey(raw) {
  if (!raw) throw new Error('BIYANI_BACKUP_ENCRYPTION_KEY is not set')
  const key = /^[0-9a-f]{64}$/i.test(raw.trim())
    ? Buffer.from(raw.trim(), 'hex')
    : Buffer.from(raw.trim(), 'base64')
  if (key.length !== 32)
    throw new Error('BIYANI_BACKUP_ENCRYPTION_KEY must decode to 32 bytes (base64 or hex)')
  return key
}

export function encryptBackup(plainJson, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plainJson, 'utf8'), cipher.final()])
  return JSON.stringify({
    format: 'biyani-backup-encrypted-v1',
    alg: 'aes-256-gcm',
    createdAt: new Date().toISOString(),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  })
}

export function decryptBackup(fileText, key) {
  const parsed = JSON.parse(fileText)
  if (parsed.format === 'biyani-backup-v1') return parsed // plaintext drill file
  if (parsed.format !== 'biyani-backup-encrypted-v1')
    throw new Error(`Unknown backup format: ${parsed.format ?? '(none)'}`)
  if (!key) throw new Error('Encrypted backup: BIYANI_BACKUP_ENCRYPTION_KEY is required')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(parsed.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8')
  return JSON.parse(plain)
}

export function checksum(tables) {
  return createHash('sha256').update(JSON.stringify(tables)).digest('hex')
}

export function buildBackup(sourceDialect, tables) {
  const counts = Object.fromEntries(
    Object.entries(tables).map(([name, t]) => [name, t.rows.length]),
  )
  return {
    format: 'biyani-backup-v1',
    app: 'biyani',
    createdAt: new Date().toISOString(),
    sourceDialect,
    counts,
    totalRows: Object.values(counts).reduce((a, b) => a + b, 0),
    sha256: checksum(tables),
    tables,
  }
}

export function verifyBackup(backup) {
  if (backup.format !== 'biyani-backup-v1') throw new Error('Not a biyani-backup-v1 file')
  if (checksum(backup.tables) !== backup.sha256)
    throw new Error('Backup checksum mismatch — file is corrupt or tampered')
  for (const [name, t] of Object.entries(backup.tables))
    if (backup.counts[name] !== t.rows.length)
      throw new Error(`Count mismatch for ${name}`)
  return true
}

/** pg connection options matching server/db.ts TLS behaviour. */
export function pgOptions(url) {
  const u = new URL(url)
  u.searchParams.delete('pgbouncer')
  u.searchParams.delete('connection_limit')
  u.searchParams.delete('sslmode')
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname)
  return {
    connectionString: u.toString(),
    ssl: local ? false : { rejectUnauthorized: false },
    statement_timeout: 120_000,
  }
}
