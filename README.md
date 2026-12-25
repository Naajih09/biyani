# Biyani — Run your business. Know your money.

**Live: https://biyani.com.ng** (canonical; https://biyani.vercel.app fallback)

**Biya ni** (Hausa: "pay me"). Invoices, part payments, stamped receipts,
polite debt reminders and fake-alert guidance for Nigerian small businesses (shop, online or WhatsApp) —
in **English, Pidgin, Hausa, Yoruba and Igbo**. Mobile-first (360px first), built to
production standard: hackathons are a launch channel, not the finish line.

**Biyani never holds funds.** Customers pay the seller's own bank account or
the seller's own Paystack/Flutterwave payment link. No escrow, no wallet, no
money-transmission regulation in v1.

Name check (2026-12-22): no existing Nigerian product found named "Biyani"
(Lissafi, Sauki, Tabbatar were already taken by Nigerian products). Trademark
search still required before paid launch.

## Features

- **Installable PWA (2026-12-23 night)**: free home-screen install, no
  Play/App Store fees — `public/manifest.webmanifest` (start `/app`,
  standalone, shortcuts), icons generated at build time by
  `scripts/generate-icons.mjs` (pure Node PNG encoder, no binary assets
  in repo: 192/512/maskable/apple-touch/favicon), service worker
  `public/sw.js` (navigations network-first with cached-shell +
  `/offline.html` fallback, hashed assets cache-first, icons/manifest
  stale-while-revalidate; **`/api/*` and Supabase are network-only,
  never cached**), install prompt (`src/components/InstallPrompt.tsx`:
  native Android/Chrome dialog, iOS Share → Add to Home Screen steps,
  14-day dismiss snooze, hidden when already installed) and an offline
  pill. Honest limit: offline = app shell + offline page only; invoices
  and books still need internet (no offline data sync yet). Store
  listings (Play $25 one-time, Apple $99/yr) remain a later option via
  a TWA/wrapper once revenue covers them.

- **P0 trust pass (2026-12-23 night)**: legal pages `/terms`, `/privacy`
  (NDPA notice), `/refunds` (linked from landing footer + sign-in); data
  rights in Business → Your data — full export (`GET /api/account/export`,
  JSON + client CSVs, share tokens/photo images excluded) and permanent
  account deletion (`DELETE /api/account`, exact-email confirm, admin
  accounts blocked); invoice corrections — edit discount after creation
  (`PATCH /api/invoices/:id/discount`, never below amount already paid)
  and cancel/void unpaid invoices (`POST /api/invoices/:id/void` with
  reason; public page shows CANCELLED, books sale reversed, stock
  restored; invoices with payments cannot be voided); security headers
  (CSP/HSTS/frame-deny/nosniff/referrer/permissions in `vercel.json`,
  no-store on API), per-instance rate limits (public 120/min/IP,
  feedback 10/min, AI 20/min, API 600/min — shared store is the scale
  upgrade), seller audit log (`seller_audit_log`), and monitoring basics
  (`/api/health` returns 503 when DB is down, with version + db latency —
  point an uptime checker at it). Migration
  `20261223000010_biyani_p0_void_audit.sql` (also auto-applied on startup).
  Still open: auth confirmation test (parent), backups/restore proof,
  error tracking (e.g. Sentry), separate Supabase project, trademark +
  native-language review.

- **Landing page + feedback** (added 2026-12-23): `/` is a premium animated
  landing page (hero with live product mock, features, how it works, pricing
  free for everyone until February 2027, then Pro ₦5,000/month; FAQ) with a public feedback section
  (`/#feedback`, also `/feedback`). Feedback (optional name, 1–5 rating,
  category, message) is stored in `seller_feedback` with spam guards
  (honeypot, fill-time, link cap, per-IP hourly cap, duplicate detection;
  signed-in submissions are attributed). Admin inbox at `/admin/feedback`
  (`GET /api/admin/feedback`), gated to DB admin roles (below). The seller app
  lives at `/app`; public invoice/receipt/proof links are unchanged.
- **Admin dashboard** (added 2026-12-23): `/admin` (`GET /api/admin/overview`),
  gated to DB admin roles in `seller_admins`: exactly one seeded
  super-admin (biznaajih@gmail.com — the old env allowlist and the
  naajihibnsiraj@gmail.com default are gone), who alone can assign/revoke
  `admin` by email from the dashboard (`POST`/`DELETE /api/admin/admins`);
  the super-admin can never be removed, and every grant/revoke is written
  to `seller_admin_audit` and shown in the dashboard. Totals (users, sign-ups 7/30d, active 7d, invoices,
  sales, books entries, feedback + average rating), a searchable user list
  (email, business, signed up, last seen, last activity, per-user usage
  counts/values) and a recent-activity feed. `seller_users.lastSeenAt` is
  stamped on sign-in (throttled to one write/minute). Privacy: admin-only,
  and the payload never includes passwords (none stored), bank details,
  share tokens, or customers' phone numbers.

- **Voice input** (added 2026-12-23, seller feedback): tap “Say the sale” on
  New invoice or Books quick-sale and speak the sale; the browser's own
  speech recognition (`SpeechRecognition`/`webkitSpeechRecognition`,
  `src/components/VoiceInputButton.tsx` + `src/lib/voice.ts`) transcribes
  it in the seller's language (en-NG / ha-NG / yo-NG / ig-NG; Pidgin uses
  en-NG, no Pidgin recogniser locale exists) and the same reviewable draft
  flow runs. Biyani never records/uploads audio — only transcript text.
  Unsupported browsers (Firefox, some webviews) show an honest
  type-instead note; permission/no-speech/network errors are explained
  plainly. Nothing auto-sends.
- **AI invoice assistant** (added 2026-12-23, ForgeHacks build): type the sale
  like you would say it — "Aisha bought 2 bags of rice 85k, paid 50k" in
  English, Pidgin, Hausa, Yoruba or Igbo — and Biyani drafts the invoice (customer, items,
  quantities, unit prices, paid/balance) with a confidence score and
  warnings. The seller reviews/edits before creating; nothing auto-sends.
  Engine: a real LLM (Groq `llama-3.3-70b-versatile` or Gemini, JSON mode,
  validated server-side) when `GROQ_API_KEY`/`GEMINI_API_KEY` is configured;
  otherwise a local multilingual NLP extraction engine
  (`shared/ai-invoice.ts`) runs and the UI labels which engine produced the
  draft. No fake AI claims.

- Seller onboarding: business name, WhatsApp number, bank details and/or own
  payment link, message language (EN/Pidgin/Hausa/Yoruba/Igbo toggle in the header).
- Create an invoice in <30s: customer, items, due date → public invoice page
  (`/i/:token`, unguessable 256-bit token) + one-tap `wa.me` message.
- Part payments with balance tracking; overpayment is rejected; status is
  derived (unpaid / part_paid / paid / overdue), never hand-set.
- Fully paid → stamped "PAID IN FULL" receipt page (`/r/:token`) + WhatsApp
  receipt message. Receipt returns 409 until fully paid.
- Debt reminders: due/overdue list on Home, one-tap polite `wa.me` reminder
  in the seller's language, every reminder logged (`seller_reminders_log`).
- Fake-alert checker (lite): paste alert text (+ optional expected balance)
  → explained risk signals (amount mismatch, pressure language, debit vs
  credit, pending/reversed). Clearly labelled guidance, not a guarantee —
  only the seller's bank app confirms money landed.
- **Books (Phase 1, 2026-12-23)**: sales ledger (quick-text via the AI parser
  or form; invoices auto-record as sales), expenses by category, products
  with cost/sell price + stock that decrements on sale/invoice, low-stock
  alerts, restock, and today/week/month sales − cost − expenses = profit
  with margin % on Home + Books tab. Debtors total from outstanding invoices.
  Tables `seller_products/sales/sale_items/expenses/stock_moves`
  (migration `20261223000002_biyani_books.sql`; runtime also creates them
  idempotently on startup, so deploy applies it).
- **Books Phase 2 (2026-12-23)**: day-close reconciliation (count cash +
  transfer + POS vs recorded collections; extra money flags likely forgotten
  sales, short flags till expenses/counting errors; one saved close per day),
  ask-your-books Q&A in English/Pidgin/Hausa/Yoruba/Igbo ("How much did I sell this
  week?", "Who dey owe me?", "Wetin sell pass?", "Nawa riba ta yau?")
  answered deterministically from the seller's own records — an LLM, when
  configured, may only classify an unrecognised question, never produce
  numbers — and receipt-photo entry (photo compressed on-device, attached to
  the expense/sale record; Gemini vision pre-fills when `GEMINI_API_KEY` is
  set, otherwise honest manual guided entry, no fake OCR). Tables
  `seller_day_closes/seller_receipt_photos` (migration
  `20261223000003_biyani_phase2.sql`; runtime creates them idempotently).
- Dashboard: outstanding, paid this month, overdue count, needs-attention list.
- Empty states are real; demo data only via `npm run seed:demo` (labelled).

Money is integer **kobo** everywhere; no floats near money.

## Architecture

Same proven pattern as Verifi:

- React + TypeScript + Vite + Tailwind (mobile-first, bottom nav, ≥44px
  targets, 16px inputs).
- Vercel serverless functions (`api/*.ts`, explicit `.js` ESM extensions —
  extensionless imports crash Vercel's Node ESM runtime) delegating to one
  framework-agnostic router (`server/router.ts`); Vite dev middleware serves
  the same router locally.
- Supabase Postgres + Auth. Biyani **shares Verifi's Supabase project**
  (`rqdfxfvbinkrftrocrhg`) using `seller_`-prefixed tables — one free-tier
  project, one auth user pool, RLS enabled with no policies (API connects as
  `postgres`, ownership enforced in code on every route). Split into its own
  project when either product outgrows free tier or needs separate billing.
- API verifies Supabase JWTs via JWKS (ES256/RS256; legacy HS256 via
  `SUPABASE_JWT_SECRET`). `AUTH_MODE=dev` is local-only and refused in prod.
- Local dev: real SQLite file via `node:sqlite`, zero setup.
- Shared logic (`shared/money.ts`, `shared/templates.ts`, `shared/alert.ts`)
  runs on both client and server and is unit-tested.

### Data model

`seller_users`, `seller_profiles`, `seller_customers`, `seller_invoices`
(public + receipt tokens, total snapshot), `seller_invoice_items`,
`seller_payments`, `seller_reminders_log`. Migration:
`supabase/migrations/20261222000001_biyani_init.sql` (idempotent; runtime
also creates tables if missing, mirroring the migration).

## Run locally

```bash
npm install
cp .env.example .env   # dev defaults work as-is
npm run dev            # http://localhost:5173, dev auth, SQLite
npm test               # 19 tests: money, templates, alert checker, API e2e
npm run build
npm run seed:demo      # optional labelled demo data
```

## Environment variables (Vercel, Production)

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase transaction-pooler URI (port 6543) — same project as Verifi; `POSTGRES_PRISMA_URL`/`POSTGRES_URL`/`SUPABASE_DB_URL` (Vercel Supabase integration) accepted as fallbacks |
| `AUTH_MODE` | `supabase` |
| `SUPABASE_URL` | `https://rqdfxfvbinkrftrocrhg.supabase.co` |
| `VITE_SUPABASE_URL` | same |
| `VITE_SUPABASE_ANON_KEY` | publishable/anon key (browser-safe) |
| `APP_ORIGIN` | deployed origin, e.g. `https://biyani.com.ng` |

## Phase 3 — proof pack, credit readiness, pricing (2026-12-23)

- **Proof pack:** dated, immutable snapshot of the seller's own records
  (sales/profit history, invoice payment record, stock value, day closes)
  at a shareable public token page `/p/:token` with print/PDF view. Seller
  creates, shares on WhatsApp (`wa.me` tap-to-send), copies, or revokes —
  revoking kills the link immediately. Designed to feed a Verifi claim or
  NaajihBiz pitch as supporting evidence; figures are seller-recorded and
  labelled as such.
- **Credit-readiness indicator:** transparent 0–100 gauge from own records
  only — months active, sales consistency (last 8 weeks), collection rate,
  records completeness — each factor explained. Explicitly **not** a lender
  decision or bureau score.
- **Pricing advisor:** cost + target margin + %/fixed fees → suggested price
  (rounded up to nearest ₦10) with profit-per-unit; flags low-margin,
  at-loss, missing-cost/price products with a suggested price.
- **Daily summary:** today's sales/collected/expenses/profit/owed as a
  WhatsApp-ready message. No WhatsApp Business API yet (tap-to-send).
- Migration `supabase/migrations/20261223000004_biyani_phase3.sql`
  (`seller_proof_packs`, RLS on); `server/db.ts` also creates it on startup,
  so deploy alone applies it. Still 1 serverless function.

## KYB verification gate (2026-12-24)

Trust model (after fintech feedback that a disclaimer will not save the
brand if a fake business defrauds through a Biyani invoice):

- **Open:** signup, private books/stock/profit, draft invoices, payments
  recording, private credit-readiness preview.
- **Gated server-side until admin-verified:** public invoice/receipt/proof
  links, payment details on public pages, WhatsApp invoice/reminder/
  receipt messages carrying links, proof-pack creation/sharing. Existing
  links for unverified/pending/rejected/frozen sellers return a 403
  notice with no payment details.
- **Application** (Business tab): owner name/phone, business
  name/address/category, bank account name + attestation it matches
  owner/business, government ID, plus CAC certificate OR shop photo +
  utility bill/market association letter. Each document ≤1.5MB, total
  ≤4MB, JPEG/PNG/WebP/PDF.
- **Documents are DB-private** (`seller_verification_documents.dataUrl`,
  same pattern as receipt photos; no Supabase Storage bucket needed),
  returned only via `GET /api/admin/verification-documents/:id` to DB
  admins, view audit-logged. Resubmission replaces old documents.
- **Admin** (`/admin` → Business verification): pending queue, document
  view, approve / reject / request clearer docs (reason required),
  freeze/unfreeze, business reports with freeze-from-report, KYB audit
  log. Only DB admins; super-admin rules unchanged.
- **Badge:** Verified Business on public invoice/receipt/proof pages.
- **Reports:** "Report this business" on public pages (including gated
  links), rate-limited (5/min/IP + DB hourly caps), reporter contact
  admin-only.
- **Badge-then-swap guard:** changing business name or payment details
  after verification returns the seller to `pending` and pauses public
  sharing until re-review.
- **Existing users:** not locked out of private use; in-app banner +
  Business tab prompts verification before next public sharing.
- Migration `supabase/migrations/20261224000011_biyani_kyb.sql`;
  `server/db.ts` also creates tables idempotently on startup, so deploy
  applies it to live Supabase. No manual bucket/env step.
- **Privacy tightening (2026-12-24):** explicit unchecked consent
  checkbox (server-required, consent time + version recorded), never ask
  BVN, mask-unrelated-numbers guidance, and document images auto-delete
  30 days after a FINAL approve/reject (pending/request-clearer-docs
  kept; frozen/open-report legal hold until resolved, then 30 days).
  Metadata (status, dates, reviewer, document kinds, consent, reason,
  audit) is kept. Purge runs opportunistically on KYB API access,
  `POST /api/admin/verifications/purge-documents`, or `npm run purge:kyb`.
  Migration `20261224000012_biyani_kyb_privacy.sql`; internal checklist
  `docs/kyb-compliance-checklist.md` (CAC/NDPC/2FA/breach/lawyer steps).
- Known limits: manual review does not scale forever (add reviewer
  capacity / automated checks later); documents in Postgres dataUrls
  should move to private object storage before large volume; KYB
  translations need native-speaker review like the rest of the app.

## Go-live steps remaining

1. Create GitHub repo (e.g. `Naajih09/biyani`) and push this folder.
2. Run `supabase/migrations/20261222000001_biyani_init.sql` in the Supabase
   SQL editor (project `rqdfxfvbinkrftrocrhg`).
3. Import the repo into Vercel (biznaajih@gmail.com account, Vite preset),
   set the env vars above (DATABASE_URL needs the DB-password paste step,
   same as Verifi).
4. Add the deployed origin to Supabase Auth → URL Configuration (Site URL +
   redirect allowlist) so email confirmations land correctly. Sign-in uses a 6-digit email code (see docs/email-code-signin.md for the required Supabase template).
5. Verify: `/api/health` → `{"ok":true,"db":"postgres"}`, sign up, onboard,
   create invoice, open public link logged-out, record part + full payment,
   open stamped receipt.
6. Native-speaker review of Pidgin/Hausa/Yoruba/Igbo strings before paid
   launch (Yoruba/Igbo added 2026-12-23 in plain market wording, tone
   marks omitted — review is REQUIRED, not optional);
   trademark/domain check for "Biyani".

## Monetization

- **Bundled (primary):** included in the SME care plan (₦25,000/month) with
  website + WhatsApp setup — retention feature that makes the care plan
  sticky; setup done for the client during onboarding.
- **Free until February 2027 (decided 2026-12-23):** Biyani is free for
  every customer until February 2027 — no card, no billing. Monthly
  charging begins February 2027 for every customer (Pro ₦5,000/month
  planned; final free/paid split to confirm before then). Copy on the
  landing pricing/FAQ and legal pages says this plainly, with notice
  promised before any charge. Billing (Paystack/Flutterwave
  subscriptions, plan gating, failed-payment handling) must be built and
  tested before February 2027 — it is not live yet.
- **Standalone (from Feb 2027):** Pro ₦5,000–₦10,000/month (unlimited
  invoices, reminders, alert checker, no branding). Price against
  Lissafi-class competitors (₦10,000/month Growth observed 2026-12-22) —
  undercut via bundle, not headline price war.

## Roadmap

1. Paystack subaccounts / payment-link auto-confirmation (webhook marks
   invoices paid — still never holding funds; settlement to seller).
2. WhatsApp Business API: template reminders + delivery receipts (needs
   Meta verification; `wa.me` tap-to-send until then).
3. Status-image + caption generator (Zura ideas bank #3) as care-plan add-on.
4. ~~Voice-note invoice creation~~ — in-app voice input shipped 2026-12-23
   (browser speech recognition, above). WhatsApp voice-note ingestion
   remains future work once the WhatsApp Business API lands.
4b. Billing launch February 2027: subscriptions, plan gating, dunning,
   receipts — build/test in January 2027, announce before first charge.
5. Customer statements, export (CSV/PDF), multi-staff roles.
6. Split Supabase project when revenue justifies it. Custom domain done 2026-12-23: https://biyani.com.ng (WhoGoHost, expires 2027-12-23) is canonical; biyani.vercel.app remains as fallback. Supabase Auth Site URL/redirects and social bios must point to biyani.com.ng.
