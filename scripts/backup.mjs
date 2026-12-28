#!/usr/bin/env node
/**
 * Biyani database backup.
 *
 * Production (Supabase Postgres, session-pooler URL):
 *   BIYANI_DATABASE_URL=postgres://... BIYANI_BACKUP_ENCRYPTION_KEY=... \
 *     node scripts/backup.mjs --out biyani-backup.json.enc
 * Local SQLite drill:
 *   node scripts/backup.mjs --sqlite .data/biyani.db --out /tmp/b.json.enc
 *
 * Read-only transaction for a consistent snapshot. Never prints the
 * connection string or row contents; prints table counts only.
 */
import { writeFileSync } from 'node:fs'
import { TABLES, buildBackup, encryptBackup, parseKey, pgOptions } from './backup-lib.mjs'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const out = opt('--out') ?? `biyani-backup-${new Date().toISOString().slice(0, 10)}.json.enc`
const sqlitePath = opt('--sqlite')
const allowPlaintext = args.includes('--allow-plaintext')

async function dumpPostgres(url) {
  const { default: pg } = await import('pg')
  const client = new pg.Client(pgOptions(url))
  await client.connect()
  try {
    await client.query('BEGIN TRANSACTION READ ONLY')
    const tables = {}
    for (const name of TABLES) {
      const cols = await client.query(
        `SELECT column_name, data_type FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1
         ORDER BY ordinal_position`, [name])
      if (cols.rows.length === 0) {
        console.warn(`WARN table ${name} missing — skipped`)
        continue
      }
      const res = await client.query(`SELECT * FROM "${name}"`)
      tables[name] = {
        columns: cols.rows.map((c) => ({ name: c.column_name, type: c.data_type })),
        rows: res.rows,
      }
    }
    // Supabase auth (password hashes + identities) so sellers keep their
    // logins after a restore. Best-effort: app data above is the priority.
    for (const name of ['users', 'identities']) {
      try {
        const cols = await client.query(
          `SELECT column_name, data_type FROM information_schema.columns
           WHERE table_schema = 'auth' AND table_name = $1
           ORDER BY ordinal_position`, [name])
        if (cols.rows.length === 0) continue
        const res = await client.query(`SELECT * FROM auth."${name}"`)
        tables[`auth.${name}`] = {
          columns: cols.rows.map((c) => ({ name: c.column_name, type: c.data_type })),
          rows: res.rows,
        }
      } catch (e) {
        console.warn(`WARN auth.${name} not exported: ${e.message}`)
      }
    }
    await client.query('COMMIT')
    return tables
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    await client.end().catch(() => {})
  }
}

async function dumpSqlite(path) {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const tables = {}
    for (const name of TABLES) {
      const cols = db.prepare(`PRAGMA table_info("${name}")`).all()
      if (cols.length === 0) {
        console.warn(`WARN table ${name} missing — skipped`)
        continue
      }
      tables[name] = {
        columns: cols.map((c) => ({ name: c.name, type: c.type || 'TEXT' })),
        rows: db.prepare(`SELECT * FROM "${name}"`).all(),
      }
    }
    return tables
  } finally {
    db.close()
  }
}

const url = process.env.BIYANI_DATABASE_URL || process.env.DATABASE_URL
let backup
if (sqlitePath) {
  backup = buildBackup('sqlite', await dumpSqlite(sqlitePath))
} else if (url && /^postgres(ql)?:\/\//.test(url)) {
  backup = buildBackup('postgres', await dumpPostgres(url))
} else {
  console.error('Set BIYANI_DATABASE_URL (Supabase session-pooler URL) or pass --sqlite <path>')
  process.exit(2)
}

if (backup.totalRows === 0) {
  console.error('Refusing to write an empty backup (0 rows) — check the source')
  process.exit(2)
}

let fileText
if (allowPlaintext) {
  console.warn('WARN writing PLAINTEXT backup (--allow-plaintext): local drill only, delete after')
  fileText = JSON.stringify(backup)
} else {
  fileText = encryptBackup(JSON.stringify(backup), parseKey(process.env.BIYANI_BACKUP_ENCRYPTION_KEY))
}
writeFileSync(out, fileText, { mode: 0o600 })
console.log(`Backup written: ${out}`)
console.log(`Source: ${backup.sourceDialect}  tables: ${Object.keys(backup.tables).length}  totalRows: ${backup.totalRows}`)
for (const [name, count] of Object.entries(backup.counts)) console.log(`  ${name}: ${count}`)
console.log(`sha256(tables): ${backup.sha256}`)
