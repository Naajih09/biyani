#!/usr/bin/env node
/**
 * Biyani backup restore — SCRATCH / NEW database only.
 *
 * Drill into a fresh SQLite file:
 *   BIYANI_BACKUP_ENCRYPTION_KEY=... node scripts/restore.mjs \
 *     --in biyani-backup.json.enc --sqlite /tmp/scratch.db --confirm-scratch
 * Real recovery into a NEW Supabase project (schema already created by
 * deploying the app / running supabase/migrations, tables empty):
 *   RESTORE_DATABASE_URL=postgres://... BIYANI_BACKUP_ENCRYPTION_KEY=... \
 *     node scripts/restore.mjs --in biyani-backup.json.enc --confirm-scratch
 *
 * Safety: refuses without --confirm-scratch, refuses a non-empty target
 * (unless --allow-nonempty), verifies checksum before touching anything,
 * and re-counts every table after insert. auth.* rows restore only into
 * Postgres targets; they are reported as skipped for SQLite drills.
 */
import { readFileSync } from 'node:fs'
import { TABLES, decryptBackup, parseKey, pgOptions, verifyBackup } from './backup-lib.mjs'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const inPath = opt('--in')
const sqlitePath = opt('--sqlite')
if (!inPath) { console.error('Pass --in <backup file>'); process.exit(2) }
if (!args.includes('--confirm-scratch')) {
  console.error('Refusing: pass --confirm-scratch to confirm the target is a scratch/new DB, never production')
  process.exit(2)
}
const allowNonempty = args.includes('--allow-nonempty')

const keyRaw = process.env.BIYANI_BACKUP_ENCRYPTION_KEY
const backup = decryptBackup(readFileSync(inPath, 'utf8'), keyRaw ? parseKey(keyRaw) : null)
verifyBackup(backup)
console.log(`Backup OK: created ${backup.createdAt}, source ${backup.sourceDialect}, ` +
  `${backup.totalRows} rows, checksum verified`)

const orderedNames = [
  ...TABLES.filter((t) => backup.tables[t]),
  ...Object.keys(backup.tables).filter((t) => !TABLES.includes(t)),
]

function sqliteType(pgType) {
  const t = String(pgType ?? 'TEXT').toLowerCase()
  if (/(int|serial)/.test(t)) return 'INTEGER'
  if (/(double|real|numeric|decimal|float)/.test(t)) return 'REAL'
  return 'TEXT'
}

async function restoreSqlite(path) {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA foreign_keys = OFF')
    const results = {}
    for (const name of orderedNames) {
      if (name.startsWith('auth.')) {
        console.log(`  ${name}: skipped (auth rows restore into Postgres only)`)
        continue
      }
      const { columns, rows } = backup.tables[name]
      const colDefs = columns.map((c) => `"${c.name}" ${sqliteType(c.type)}`).join(', ')
      db.exec(`CREATE TABLE IF NOT EXISTS "${name}" (${colDefs})`)
      const existing = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n
      if (existing > 0 && !allowNonempty)
        throw new Error(`Target table ${name} already has ${existing} rows — refusing (use a fresh scratch DB)`)
      const placeholders = columns.map(() => '?').join(', ')
      const stmt = db.prepare(
        `INSERT INTO "${name}" (${columns.map((c) => `"${c.name}"`).join(', ')}) VALUES (${placeholders})`)
      db.exec('BEGIN')
      try {
        for (const row of rows)
          stmt.run(...columns.map((c) => {
            const v = row[c.name]
            if (v === undefined || v === null) return null
            if (typeof v === 'boolean') return v ? 1 : 0
            if (typeof v === 'object') return JSON.stringify(v)
            return v
          }))
        db.exec('COMMIT')
      } catch (e) { db.exec('ROLLBACK'); throw e }
      results[name] = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n
    }
    const integrity = db.prepare('PRAGMA integrity_check').get()
    console.log(`  integrity_check: ${Object.values(integrity)[0]}`)
    return results
  } finally {
    db.close()
  }
}

async function restorePostgres(url) {
  const { default: pg } = await import('pg')
  const client = new pg.Client(pgOptions(url))
  await client.connect()
  try {
    const results = {}
    await client.query('BEGIN')
    await client.query("SET LOCAL session_replication_role = 'replica'") // FK-safe bulk load
    for (const name of orderedNames) {
      const { columns, rows } = backup.tables[name]
      const [schema, table] = name.includes('.') ? name.split('.') : ['public', name]
      const existing = await client.query(
        `SELECT COUNT(*)::int AS n FROM "${schema}"."${table}"`)
      if (existing.rows[0].n > 0 && !allowNonempty)
        throw new Error(`Target ${name} already has ${existing.rows[0].n} rows — refusing`)
      for (const row of rows) {
        const cols = columns.map((c) => c.name).filter((c) => row[c] !== undefined)
        await client.query(
          `INSERT INTO "${schema}"."${table}" (${cols.map((c) => `"${c}"`).join(', ')})
           VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
          cols.map((c) => {
            const v = row[c]
            return v !== null && typeof v === 'object' ? JSON.stringify(v) : v
          }),
        )
      }
      const after = await client.query(
        `SELECT COUNT(*)::int AS n FROM "${schema}"."${table}"`)
      results[name] = after.rows[0].n
    }
    await client.query('COMMIT')
    return results
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    await client.end().catch(() => {})
  }
}

let results
if (sqlitePath) {
  results = await restoreSqlite(sqlitePath)
} else if (process.env.RESTORE_DATABASE_URL) {
  results = await restorePostgres(process.env.RESTORE_DATABASE_URL)
} else {
  console.error('Pass --sqlite <scratch path> or set RESTORE_DATABASE_URL (new project only)')
  process.exit(2)
}

let failed = false
for (const [name, count] of Object.entries(results)) {
  const expected = backup.counts[name]
  const ok = count === expected || (allowNonempty && count >= expected)
  if (!ok) failed = true
  console.log(`  ${name}: restored ${count} / backup ${expected} ${ok ? 'OK' : 'MISMATCH'}`)
}
if (failed) { console.error('Restore verification FAILED'); process.exit(1) }
console.log('Restore verified: every table count matches the backup')
