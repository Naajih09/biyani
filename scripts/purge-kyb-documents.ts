/**
 * Scheduled-friendly KYB document purge: deletes verification document
 * images 30 days after a final decision (legal hold / open reports
 * excluded). Same function the API runs opportunistically on admin and
 * seller KYB access, and via POST /api/admin/verifications/purge-documents.
 * Usage (with production DATABASE_URL in env): npm run purge:kyb
 * Prints counts only — never document contents.
 */
const { getDb } = await import('../server/db.js')
const repo = await import('../server/repository.js')
const db = await getDb()
const purged = await repo.purgeExpiredVerificationDocuments(db)
console.log(JSON.stringify({ purged, retentionDays: repo.KYB_DOCUMENT_RETENTION_DAYS }))
await db.close()
