# Biyani backups, uptime and error tracking

Set up 2026-12-28. Read this before touching production data.

## Why this exists

Biyani runs on **Supabase Free, which takes no automatic backups**
(daily backups start on Pro; PITR is a paid add-on). Until the two secrets
below are set, a bad migration or a deleted project loses every seller's
books. The daily GitHub Actions export in `.github/workflows/backup.yml`
is the backup.

## One-time setup (Naajih, ~5 minutes, phone-friendly)

1. **Generate the encryption key** and save it in a password manager /
   safe note *outside* GitHub. Losing it makes every backup unreadable.
   Any 32-byte base64 string works, e.g. from a terminal:
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
2. **Get the database connection string**: Supabase dashboard → project
   `biyani` → Connect → **Session pooler** URI (port 5432). It contains the
   database password — never paste it in chat, WhatsApp or email.
3. **Add both as GitHub secrets**: github.com/Naajih09/biyani → Settings →
   Secrets and variables → Actions → New repository secret:
   - `BIYANI_DATABASE_URL` = the session-pooler URI
   - `BIYANI_BACKUP_ENCRYPTION_KEY` = the key from step 1
4. **Run it once manually**: Actions tab → "Biyani database backup" →
   Run workflow. Green run + a `biyani-backup-…` artifact = first real
   production backup. Until then the daily run fails and emails you —
   that failure email is the "no backup yet" alarm, by design.

Backups run daily 03:17 WAT, are AES-256-GCM encrypted (the dump contains
bank details and KYB documents), and artifacts are kept 14 days. Note the
repo is public: anyone can download the *encrypted* artifact, so the key
must stay secret and strong. Move artifacts to private storage when Biyani
has revenue (or make the repo private).

## Restore drill (do quarterly, and after any schema change)

```bash
BIYANI_BACKUP_ENCRYPTION_KEY=... node scripts/restore.mjs \
  --in biyani-backup-YYYY-MM-DD.json.enc --sqlite /tmp/scratch.db --confirm-scratch
```

Verifies the checksum, restores into a scratch SQLite DB, and re-counts
every table against the backup. `auth.*` rows are skipped in SQLite
drills (they restore only into Postgres).

First drill: 2026-12-28, local seeded DB (demo seller, invoice, payment)
→ encrypted backup → scratch restore, all table counts matched. That
proves the tooling; the first *production* proof is step 4 above plus a
drill on that artifact.

## Real recovery (project lost / data corrupted)

1. Create a **new** Supabase project; set Auth site URL/redirects and
   Resend SMTP as in the split runbook.
2. Create the schema: deploy the app pointed at the new DB and open
   `/api/health` once (tables auto-create), or run `supabase/migrations`.
3. Restore into the empty tables:
   `RESTORE_DATABASE_URL=<new session-pooler URI> BIYANI_BACKUP_ENCRYPTION_KEY=... node scripts/restore.mjs --in <file> --confirm-scratch`
4. Point Vercel env (`DATABASE_URL`/`POSTGRES_*`, `SUPABASE_URL`,
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) at the new project,
   redeploy, verify `/api/health`, sign in as admin, check counts.
5. Sellers sign in again (sessions don't carry). Auth password hashes
   restore with the backup, so existing passwords keep working.

The restore script refuses non-empty targets and anything without
`--confirm-scratch`. Never restore over production to "fix" a few rows —
restore to scratch, extract what's needed, apply it deliberately.

## Uptime monitoring

`.github/workflows/uptime.yml` checks `https://biyani.com.ng/api/health`
every 10 minutes (3 attempts, 20s apart, so a cold start doesn't false-
alarm). `/api/health` queries the real database and returns 503 when it
is down, so this catches DB outages, not just a dead homepage. A failed
run emails the repo owner (GitHub → Settings → Notifications → Actions:
keep "failed workflows only" on).

Limits: GitHub schedules can run a few minutes late, and scheduled
workflows in a public repo are disabled after 60 days without repo
activity. If Biyani outgrows this, add a dedicated monitor
(UptimeRobot/Better Stack free tier) on the same URL.

## Error tracking

`server/observability.ts`: every unexpected API error gets a `requestId`
(returned in the 500 body), one structured JSON log line (Vercel →
project → Logs), and an optional external report. No request bodies,
headers or customer data are sent; messages are redacted and truncated.

To turn on external tracking, set **one** Vercel env var (Production) and
redeploy:

- `SENTRY_DSN` — free Sentry project DSN, or
- `ERROR_WEBHOOK_URL` — any HTTPS endpoint that accepts a JSON POST.

Neither is set yet, so today errors are visible in Vercel logs only.
When a seller reports an error, ask for the time; search logs for
`"level":"error"` around it.
