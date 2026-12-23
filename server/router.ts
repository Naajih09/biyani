import { createHash } from 'node:crypto'
import { z } from 'zod'
import { getDb } from './db.js'
import { getCurrentUser, HttpError } from './auth.js'
import * as repo from './repository.js'
import {
  discountKoboFor, invoiceTotalKobo, lineTotalKobo, nairaToKobo, normalisePhone, validatePayment, waLink,
} from '../shared/money.js'
import { invoiceMessage, receiptMessage, reminderMessage, type Lang } from '../shared/templates.js'
import { checkAlert } from '../shared/alert.js'
import { draftInvoiceFromNote } from './ai.js'
import { answerQuestion, ASK_SUGGESTIONS } from '../shared/ask-books.js'
import { classifyWithLlmFallback, extractReceipt } from './phase2-ai.js'
import { dailySummaryMessage, proofShareMessage, suggestPrice, waShareLink } from '../shared/proof.js'
import { clientIp, rateLimit } from './rate-limit.js'

/**
 * Framework-agnostic API router. Vercel functions (api/*.ts) and the Vite dev
 * middleware both delegate here. Every seller route is ownership-checked;
 * public invoice/receipt routes require the unguessable token and expose
 * only what the customer needs (never other customers or seller internals).
 * Biyani never holds funds: payment goes to the seller's own bank account
 * or their own Paystack/Flutterwave link.
 */

export interface ApiResult {
  status: number
  body: unknown
}

const langSchema = z.enum(['en', 'pcm', 'ha', 'yo', 'ig'])

const profileSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  whatsapp: z.string().trim().min(7).max(20),
  bankName: z.string().trim().max(80).optional().nullable(),
  accountNumber: z.string().trim().max(20).optional().nullable(),
  accountName: z.string().trim().max(120).optional().nullable(),
  paymentLink: z.string().trim().url().max(500).optional().nullable(),
  language: langSchema.default('en'),
})

const invoiceSchema = z.object({
  customerName: z.string().trim().min(1).max(120),
  customerWhatsapp: z.string().trim().min(7).max(20),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(200),
        quantity: z.number().positive().max(100000),
        unitPriceNaira: z.number().nonnegative().max(1_000_000_000),
        productId: z.string().max(80).optional().nullable(),
      }),
    )
    .min(1)
    .max(50),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  // Discount deducted from the subtotal: fixed amount OR %, never both.
  discountNaira: z.number().nonnegative().max(1_000_000_000).optional().nullable(),
  discountPercent: z.number().nonnegative().max(100).optional().nullable(),
})

const productSchema = z.object({
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(30).default('piece'),
  costNaira: z.number().nonnegative().max(1_000_000_000).default(0),
  sellNaira: z.number().nonnegative().max(1_000_000_000).default(0),
  stockQty: z.number().min(0).max(1_000_000).default(0),
  lowStockThreshold: z.number().min(0).max(1_000_000).default(5),
})
const saleSchema = z.object({
  customerName: z.string().trim().max(120).optional().nullable(),
  items: z.array(z.object({
    productId: z.string().max(80).optional().nullable(),
    description: z.string().trim().min(1).max(200),
    quantity: z.number().positive().max(100000),
    unitPriceNaira: z.number().nonnegative().max(1_000_000_000),
    unitCostNaira: z.number().nonnegative().max(1_000_000_000).optional(),
  })).min(1).max(50),
  paidNaira: z.number().nonnegative().max(1_000_000_000).optional(),
  method: z.enum(['transfer','cash','pos','payment_link','other']).default('cash'),
  note: z.string().trim().max(500).optional().nullable(),
})
const expenseSchema = z.object({
  category: z.enum(['stock','transport','rent','fuel','data','staff','packaging','fees','other']).default('other'),
  description: z.string().trim().min(1).max(200),
  amountNaira: z.number().positive().max(1_000_000_000),
  method: z.enum(['transfer','cash','pos','payment_link','other']).default('cash'),
})
const feedbackSchema = z.object({
  name: z.string().trim().max(80).optional().nullable(),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  category: z.enum(['general', 'bug', 'feature', 'pricing', 'support']).default('general'),
  message: z.string().trim().min(3).max(2000),
  // Spam guards: honeypot (humans leave empty) + form-open timestamp.
  website: z.string().max(200).optional().default(''),
  startedAt: z.number().optional(),
})

const adminGrantSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
})

const paymentSchema = z.object({
  amountNaira: z.number().positive().max(1_000_000_000),
  method: z.enum(['transfer', 'cash', 'pos', 'payment_link', 'other']).default('transfer'),
  note: z.string().trim().max(300).optional().nullable(),
})

export const CANONICAL_ORIGIN = 'https://biyani.com.ng'

function appOrigin(headers: Record<string, string | string[] | undefined>): string {
  // Share links (invoice/receipt/proof) always use the canonical domain in
  // production, even when the seller opened the old *.vercel.app URL, so
  // customers always land on biyani.com.ng. APP_ORIGIN overrides (tests/preview).
  if (process.env.APP_ORIGIN) return process.env.APP_ORIGIN.replace(/\/$/, '')
  const host = headers['x-forwarded-host'] ?? headers['host']
  const h = Array.isArray(host) ? host[0] : host
  if (h && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h)) return `http://${h}`
  return CANONICAL_ORIGIN
}

function sellerView(inv: repo.InvoiceDetail, profile: repo.ProfileRow | null, origin: string) {
  const lang = (profile?.language ?? 'en') as Lang
  const ctx = {
    businessName: profile?.businessName ?? 'Seller',
    customerName: inv.customer.name,
    invoiceNumber: inv.number,
    totalKobo: inv.math.totalKobo,
    discountKobo: inv.math.discountKobo,
    balanceKobo: inv.math.balanceKobo,
    dueDate: inv.dueDate,
    link: `${origin}/i/${inv.publicToken}`,
  }
  return {
    ...inv,
    publicLink: ctx.link,
    receiptLink: `${origin}/r/${inv.receiptToken}`,
    whatsapp: {
      invoice: waLink(inv.customer.whatsapp, invoiceMessage(ctx, lang)),
      reminder: waLink(inv.customer.whatsapp, reminderMessage(ctx, lang)),
      receipt: waLink(
        inv.customer.whatsapp,
        receiptMessage({ ...ctx, link: `${origin}/r/${inv.receiptToken}` }, lang),
      ),
    },
    messages: {
      invoice: invoiceMessage(ctx, lang),
      reminder: reminderMessage(ctx, lang),
      receipt: receiptMessage({ ...ctx, link: `${origin}/r/${inv.receiptToken}` }, lang),
    },
  }
}

function publicView(inv: repo.InvoiceDetail, profile: repo.ProfileRow | null) {
  return {
    number: inv.number,
    businessName: profile?.businessName ?? 'Seller',
    sellerWhatsapp: profile?.whatsapp ?? null,
    customerName: inv.customer.name,
    items: inv.items,
    subtotalKobo: inv.math.subtotalKobo,
    discountKobo: inv.math.discountKobo,
    totalKobo: inv.math.totalKobo,
    paidKobo: inv.math.paidKobo,
    balanceKobo: inv.math.balanceKobo,
    status: inv.math.status,
    voided: !!inv.voidedAt,
    dueDate: inv.dueDate,
    note: inv.note,
    createdAt: inv.createdAt,
    payments: inv.payments.map((p) => ({
      amountKobo: Number(p.amountKobo),
      method: p.method,
      paidAt: p.paidAt,
    })),
    payTo:
      inv.math.balanceKobo > 0
        ? {
            bankName: profile?.bankName ?? null,
            accountNumber: profile?.accountNumber ?? null,
            accountName: profile?.accountName ?? null,
            paymentLink: profile?.paymentLink ?? null,
          }
        : null,
  }
}

export async function handleApiRequest(
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  try {
    return await route(method, path, body, headers)
  } catch (err) {
    if (err instanceof HttpError) return { status: err.status, body: { error: err.message } }
    if (err instanceof z.ZodError)
      return { status: 400, body: { error: err.issues[0]?.message ?? 'Invalid input' } }
    console.error('API error', err)
    return { status: 500, body: { error: 'Internal server error' } }
  }
}

async function route(
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  const origin = appOrigin(headers)
  const ip = clientIp(headers)

  // Monitoring basics: proper 503 when the DB is down so uptime checks
  // actually alert; version = deployed commit (Vercel) for incident triage.
  if (method === 'GET' && path === '/api/health') {
    const started = Date.now()
    const version = (process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7)
    try {
      const db = await getDb()
      await db.query('SELECT 1')
      return { status: 200, body: { ok: true, db: db.dialect, app: 'biyani',
        version, dbLatencyMs: Date.now() - started, time: new Date().toISOString() } }
    } catch (e) {
      const dbError = String((e as Error)?.message ?? e).replace(/postgres(ql)?:\/\/\S+/g, '[url]').slice(0, 200)
      console.error('health: db unavailable', dbError)
      return { status: 503, body: { ok: false, db: 'unavailable', dbError, app: 'biyani',
        version, time: new Date().toISOString() } }
    }
  }

  // Rate limits (per instance; see rate-limit.ts). Public token pages and
  // feedback are the abuse surface; AI endpoints cost money per call.
  const limitFor = (): [string, number] =>
    path.startsWith('/api/public/') ? [`public:${ip}`, 120]
    : path === '/api/feedback' ? [`feedback:${ip}`, 10]
    : path === '/api/ai/invoice-draft' || path === '/api/receipts/extract' ? [`ai:${ip}`, 20]
    : [`api:${ip}`, 600]
  const [limitKey, limitMax] = limitFor()
  if (!rateLimit(limitKey, limitMax))
    throw new HttpError(429, 'Too many requests — please wait a minute and try again')

  // Public token routes (no auth).
  const publicInvoice = path.match(/^\/api\/public\/invoices\/([^/]+)$/)
  if (method === 'GET' && publicInvoice) {
    const db = await getDb()
    const inv = await repo.getInvoiceByToken(db, decodeURIComponent(publicInvoice[1]), 'publicToken')
    if (!inv) throw new HttpError(404, 'Invoice not found')
    return { status: 200, body: publicView(inv, await repo.getProfile(db, inv.ownerId)) }
  }
  const publicReceipt = path.match(/^\/api\/public\/receipts\/([^/]+)$/)
  if (method === 'GET' && publicReceipt) {
    const db = await getDb()
    const inv = await repo.getInvoiceByToken(db, decodeURIComponent(publicReceipt[1]), 'receiptToken')
    if (!inv) throw new HttpError(404, 'Receipt not found')
    if (inv.voidedAt) throw new HttpError(409, 'This invoice was cancelled by the seller')
    if (inv.math.balanceKobo > 0) throw new HttpError(409, 'Receipt is issued when fully paid')
    return {
      status: 200,
      body: { ...publicView(inv, await repo.getProfile(db, inv.ownerId)), stamped: 'PAID IN FULL' },
    }
  }

  const publicProof = path.match(/^\/api\/public\/proof\/([^/]+)$/)
  if (method === 'GET' && publicProof) {
    const db = await getDb()
    const pack = await repo.getProofPackByToken(db, decodeURIComponent(publicProof[1]))
    if (!pack) throw new HttpError(404, 'Proof pack not found or sharing was turned off')
    return { status: 200, body: pack }
  }

  // Public feedback submission (landing page). Spam-guarded: honeypot,
  // minimum fill time, link cap, per-IP hourly cap, duplicate detection.
  if (method === 'POST' && path === '/api/feedback') {
    const input = feedbackSchema.parse(body)
    if (input.website) return { status: 201, body: { ok: true } } // bot: pretend success
    if (input.startedAt && Date.now() - input.startedAt < 2000)
      throw new HttpError(400, 'That was very fast — please take a moment and try again')
    if ((input.message.match(/https?:\/\//gi) ?? []).length > 2)
      throw new HttpError(400, 'Please remove extra links and try again')
    const db = await getDb()
    const fwd = headers['x-forwarded-for']
    const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim()
    const ipHash = ip ? createHash('sha256').update(ip).digest('hex') : null
    const messageHash = createHash('sha256')
      .update(input.message.toLowerCase().replace(/\s+/g, ' ')).digest('hex')
    const counts = await repo.feedbackSpamCounts(db, ipHash, messageHash)
    if (counts.byIp >= 5)
      throw new HttpError(429, 'Too many messages from this connection — please try again in an hour')
    if (counts.duplicate >= 1)
      throw new HttpError(409, 'We already received this exact message — thank you')
    // Attribute to the signed-in seller when a valid token is present.
    let ownerId: string | null = null
    let email: string | null = null
    if (headers['authorization'] || headers['Authorization']) {
      try {
        const u = await getCurrentUser(db, headers)
        ownerId = u.id; email = u.email
      } catch { /* public submission stays anonymous */ }
    }
    const saved = await repo.createFeedback(db, {
      ownerId, email,
      name: input.name?.trim() || null,
      rating: input.rating ?? null,
      category: input.category,
      message: input.message,
      ipHash, messageHash,
    })
    return { status: 201, body: { ok: true, id: saved.id } }
  }

  // Everything below requires a signed-in seller.
  const db = await getDb()
  const user = await getCurrentUser(db, headers)

  // Admin area: roles live in seller_admins (one seeded super-admin,
  // biznaajih@gmail.com; no env allowlist, no profile required).
  if (path.startsWith('/api/admin/')) {
    const role = await repo.getAdminRole(db, user.email)
    if (!role) throw new HttpError(403, 'Admin access required')
    const me = { email: repo.normaliseEmail(user.email), role }

    if (method === 'GET' && path === '/api/admin/overview') {
      const [overview, admins, audit] = await Promise.all([
        repo.adminOverview(db), repo.listAdmins(db), repo.listAdminAudit(db),
      ])
      return { status: 200, body: { ...overview, me, admins, audit } }
    }
    if (method === 'GET' && path === '/api/admin/admins') {
      const [admins, audit] = await Promise.all([
        repo.listAdmins(db), repo.listAdminAudit(db),
      ])
      return { status: 200, body: { me, admins, audit } }
    }
    // Only the super-admin assigns/revokes admin; every change is audited.
    if (method === 'POST' && path === '/api/admin/admins') {
      if (role !== 'super_admin')
        throw new HttpError(403, 'Only the super-admin can assign admin roles')
      const input = adminGrantSchema.parse(body)
      const { admin, already } = await repo.grantAdmin(db, user.email, input.email)
      return { status: already ? 200 : 201, body: { admin, already } }
    }
    const revokeAdminMatch = path.match(/^\/api\/admin\/admins\/(.+)$/)
    if (method === 'DELETE' && revokeAdminMatch) {
      if (role !== 'super_admin')
        throw new HttpError(403, 'Only the super-admin can revoke admin roles')
      const target = repo.normaliseEmail(decodeURIComponent(revokeAdminMatch[1]))
      if (target === repo.SUPER_ADMIN_EMAIL)
        throw new HttpError(403, 'The super-admin cannot be removed')
      if (!(await repo.revokeAdmin(db, user.email, target)))
        throw new HttpError(404, 'That email is not an admin')
      return { status: 200, body: { ok: true, revoked: target } }
    }
    if (method !== 'GET' || path !== '/api/admin/feedback')
      throw new HttpError(404, 'Not found')
    // GET /api/admin/feedback falls through to the inbox below.
  }
  // Admin feedback inbox (admin role required; checked above).
  if (method === 'GET' && path === '/api/admin/feedback') {
    const feedback = await repo.listFeedback(db, 100)
    const rated = feedback.filter((f) => f.rating != null)
    return {
      status: 200,
      body: {
        feedback,
        summary: {
          total: feedback.length,
          averageRating: rated.length
            ? Math.round((rated.reduce((a, f) => a + (f.rating ?? 0), 0) / rated.length) * 10) / 10
            : null,
        },
      },
    }
  }
  const profile = await repo.getProfile(db, user.id)

  if (method === 'GET' && path === '/api/me')
    return { status: 200, body: { user: { email: user.email, name: user.name }, profile } }

  // Data rights (NDPA): export + delete work with or without a profile.
  if (method === 'GET' && path === '/api/account/export') {
    return { status: 200, body: await repo.exportAccountData(db, user.id, user.email) }
  }
  if (method === 'DELETE' && path === '/api/account') {
    const input = z.object({ confirmEmail: z.string().trim().toLowerCase().email() }).parse(body)
    if (input.confirmEmail !== repo.normaliseEmail(user.email))
      throw new HttpError(400, 'Type your account email exactly to confirm deletion')
    if (await repo.getAdminRole(db, user.email))
      throw new HttpError(403, 'Admin accounts cannot be deleted here — revoke the admin role first')
    await repo.deleteAccount(db, user.id)
    return { status: 200, body: { ok: true, deleted: true } }
  }

  if (method === 'PUT' && path === '/api/profile') {
    const input = profileSchema.parse(body)
    const whatsapp = normalisePhone(input.whatsapp)
    if (!whatsapp) throw new HttpError(400, 'Enter a valid Nigerian WhatsApp number')
    if (input.accountNumber && !/^\d{10}$/.test(input.accountNumber.replace(/\s/g, '')))
      throw new HttpError(400, 'Bank account number should be 10 digits')
    if (!input.paymentLink && !(input.bankName && input.accountNumber && input.accountName))
      throw new HttpError(400, 'Add your bank details or your own payment link so customers can pay you')
    const saved = await repo.upsertProfile(db, user.id, {
      businessName: input.businessName,
      whatsapp,
      bankName: input.bankName ?? null,
      accountNumber: input.accountNumber?.replace(/\s/g, '') ?? null,
      accountName: input.accountName ?? null,
      paymentLink: input.paymentLink ?? null,
      language: input.language,
    })
    return { status: 200, body: { profile: saved } }
  }

  if (!profile && path !== '/api/me')
    throw new HttpError(409, 'Set up your business profile first')

  if (method === 'GET' && path === '/api/dashboard') {
    const dash = await repo.dashboard(db, user.id)
    const books = await repo.booksSummary(db, user.id).catch(() => null)
    return {
      status: 200,
      body: { ...dash, books, debtorsKobo: dash.outstandingKobo,
        dueSoon: dash.dueSoon.map((i) => sellerView(i, profile, origin)) },
    }
  }

  if (method === 'GET' && path === '/api/customers')
    return { status: 200, body: { customers: await repo.listCustomers(db, user.id) } }

  if (method === 'GET' && path === '/api/invoices') {
    const invoices = await repo.listInvoices(db, user.id)
    return { status: 200, body: { invoices: invoices.map((i) => sellerView(i, profile, origin)) } }
  }

  if (method === 'POST' && path === '/api/invoices') {
    const input = invoiceSchema.parse(body)
    const customerWhatsapp = normalisePhone(input.customerWhatsapp)
    if (!customerWhatsapp) throw new HttpError(400, 'Enter a valid customer WhatsApp number')
    const items = input.items.map((item) => {
      const unitPriceKobo = nairaToKobo(item.unitPriceNaira)
      return {
        description: item.description,
        quantity: item.quantity,
        unitPriceKobo,
        lineTotalKobo: lineTotalKobo({ ...item, unitPriceKobo }),
      }
    })
    const subtotalKobo = invoiceTotalKobo(items)
    if (subtotalKobo <= 0) throw new HttpError(400, 'Invoice total must be above ₦0')
    const { discountKobo, error: discountError } = discountKoboFor(subtotalKobo, input)
    if (discountError) throw new HttpError(400, discountError)
    const totalKobo = subtotalKobo - discountKobo
    const customer = await repo.upsertCustomer(db, user.id, input.customerName, customerWhatsapp)
    const created = await repo.createInvoice(db, user.id, {
      customerId: customer.id,
      customerName: input.customerName,
      items,
      totalKobo,
      discountKobo,
      dueDate: input.dueDate ?? null,
      note: input.note ?? null,
    })
    // Books: invoice is a sale; matching products decrement stock.
    await repo.recordSale(db, user.id, {
      customerName: input.customerName, invoiceId: created.id, paidKobo: 0,
      method: 'transfer', source: 'invoice', discountKobo,
      items: input.items.map((item, i) => ({
        productId: item.productId ?? null, description: item.description,
        quantity: item.quantity, unitPriceKobo: items[i].unitPriceKobo,
      })),
    }).catch((e) => console.error('ledger sale for invoice failed', e))
    const detail = await repo.getInvoiceForOwner(db, user.id, created.id)
    return { status: 201, body: { invoice: sellerView(detail!, profile, origin) } }
  }

  const invoiceMatch = path.match(/^\/api\/invoices\/([^/]+)$/)
  if (method === 'GET' && invoiceMatch) {
    const inv = await repo.getInvoiceForOwner(db, user.id, invoiceMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    return { status: 200, body: { invoice: sellerView(inv, profile, origin) } }
  }

  const voidMatch = path.match(/^\/api\/invoices\/([^/]+)\/void$/)
  if (method === 'POST' && voidMatch) {
    const input = z.object({ reason: z.string().trim().min(3).max(300) }).parse(body)
    const result = await repo.voidInvoice(db, user.id, voidMatch[1], input.reason)
    if (result.error === 'not_found') throw new HttpError(404, 'Invoice not found')
    if (result.error === 'already_void') throw new HttpError(409, 'This invoice is already cancelled')
    if (result.error === 'has_payments')
      throw new HttpError(409, 'This invoice has payments recorded, so it cannot be cancelled. Refund the customer directly first.')
    return { status: 200, body: { invoice: sellerView(result.invoice!, profile, origin) } }
  }

  const discountMatch = path.match(/^\/api\/invoices\/([^/]+)\/discount$/)
  if (method === 'PATCH' && discountMatch) {
    const input = z.object({
      discountNaira: z.number().nonnegative().max(1_000_000_000).optional().nullable(),
      discountPercent: z.number().nonnegative().max(100).optional().nullable(),
    }).parse(body)
    const inv = await repo.getInvoiceForOwner(db, user.id, discountMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    if (inv.voidedAt) throw new HttpError(409, 'This invoice is cancelled')
    const { discountKobo, error: discountError } = discountKoboFor(inv.math.subtotalKobo, input)
    if (discountError) throw new HttpError(400, discountError)
    const result = await repo.updateInvoiceDiscount(db, user.id, inv.id, discountKobo)
    if (result.error === 'below_paid')
      throw new HttpError(400, 'That discount would take the total below what the customer already paid')
    if (result.error) throw new HttpError(400, 'Could not update the discount')
    return { status: 200, body: { invoice: sellerView(result.invoice!, profile, origin) } }
  }

  const paymentMatch = path.match(/^\/api\/invoices\/([^/]+)\/payments$/)
  if (method === 'POST' && paymentMatch) {
    const inv = await repo.getInvoiceForOwner(db, user.id, paymentMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    if (inv.voidedAt) throw new HttpError(409, 'This invoice is cancelled')
    const input = paymentSchema.parse(body)
    const amountKobo = nairaToKobo(input.amountNaira)
    const problem = validatePayment(inv.math.balanceKobo, amountKobo)
    if (problem) throw new HttpError(400, problem)
    await repo.addPayment(db, inv.id, amountKobo, input.method, input.note ?? null)
    await db.query(
      'UPDATE seller_sales SET "paidKobo" = "paidKobo" + ? WHERE "invoiceId" = ? AND "ownerId" = ?',
      [amountKobo, inv.id, user.id]).catch(() => {})
    const updated = await repo.getInvoiceForOwner(db, user.id, inv.id)
    return { status: 201, body: { invoice: sellerView(updated!, profile, origin) } }
  }

  const remindMatch = path.match(/^\/api\/invoices\/([^/]+)\/remind$/)
  if (method === 'POST' && remindMatch) {
    const inv = await repo.getInvoiceForOwner(db, user.id, remindMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    if (inv.voidedAt) throw new HttpError(409, 'This invoice is cancelled')
    if (inv.math.balanceKobo <= 0) throw new HttpError(400, 'Already fully paid — send the receipt instead')
    const lang = langSchema.parse((body as { language?: string })?.language ?? profile!.language)
    await repo.logReminder(db, inv.id, lang)
    const view = sellerView(inv, { ...profile!, language: lang }, origin)
    return { status: 200, body: { whatsappLink: view.whatsapp.reminder, message: view.messages.reminder } }
  }


  if (method === 'GET' && path === '/api/books') {
    const [summary, sales, expenses, products, closes, photos] = await Promise.all([
      repo.booksSummary(db, user.id), repo.listSales(db, user.id),
      repo.listExpenses(db, user.id), repo.listProducts(db, user.id),
      repo.listDayCloses(db, user.id).catch(() => []),
      repo.listReceiptPhotos(db, user.id).catch(() => []),
    ])
    return { status: 200, body: { summary, sales, expenses, products, closes, photos } }
  }
  if (method === 'GET' && path === '/api/products')
    return { status: 200, body: { products: await repo.listProducts(db, user.id) } }
  if (method === 'POST' && path === '/api/products') {
    const input = productSchema.parse(body)
    const product = await repo.createProduct(db, user.id, {
      name: input.name, unit: input.unit, costKobo: nairaToKobo(input.costNaira),
      sellKobo: nairaToKobo(input.sellNaira), stockQty: input.stockQty,
      lowStockThreshold: input.lowStockThreshold,
    })
    return { status: 201, body: { product } }
  }
  const productMatch = path.match(/^\/api\/products\/([^/]+)$/)
  if (method === 'PUT' && productMatch) {
    const input = productSchema.partial().parse(body)
    const product = await repo.updateProduct(db, user.id, productMatch[1], {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.costNaira !== undefined ? { costKobo: nairaToKobo(input.costNaira) } : {}),
      ...(input.sellNaira !== undefined ? { sellKobo: nairaToKobo(input.sellNaira) } : {}),
      ...(input.lowStockThreshold !== undefined ? { lowStockThreshold: input.lowStockThreshold } : {}),
    })
    if (!product) throw new HttpError(404, 'Product not found')
    return { status: 200, body: { product } }
  }
  const stockMatch = path.match(/^\/api\/products\/([^/]+)\/stock$/)
  if (method === 'POST' && stockMatch) {
    const input = z.object({ delta: z.number().min(-1000000).max(1000000).refine((n) => n !== 0, 'Delta must not be zero'),
      reason: z.enum(['restock','correction','damage']).default('restock') }).parse(body)
    const product = await repo.adjustStock(db, user.id, stockMatch[1], input.delta, input.reason)
    if (!product) throw new HttpError(404, 'Product not found')
    return { status: 200, body: { product } }
  }
  if (method === 'POST' && path === '/api/sales') {
    const input = saleSchema.parse(body)
    const items = input.items.map((i) => ({
      productId: i.productId ?? null, description: i.description, quantity: i.quantity,
      unitPriceKobo: nairaToKobo(i.unitPriceNaira),
      ...(i.unitCostNaira !== undefined ? { unitCostKobo: nairaToKobo(i.unitCostNaira) } : {}),
    }))
    const totalKobo = items.reduce((a, i) => a + Math.round(i.quantity * i.unitPriceKobo), 0)
    if (totalKobo <= 0) throw new HttpError(400, 'Sale total must be above ₦0')
    const paidKobo = input.paidNaira !== undefined ? nairaToKobo(input.paidNaira) : totalKobo
    if (paidKobo > totalKobo) throw new HttpError(400, 'Paid amount is more than the sale total')
    const { sale, lowStock } = await repo.recordSale(db, user.id, {
      customerName: input.customerName ?? null, items, paidKobo,
      method: input.method, source: 'manual', note: input.note ?? null,
    })
    return { status: 201, body: { sale, lowStock } }
  }
  if (method === 'GET' && path === '/api/expenses')
    return { status: 200, body: { expenses: await repo.listExpenses(db, user.id) } }
  if (method === 'POST' && path === '/api/expenses') {
    const input = expenseSchema.parse(body)
    const expense = await repo.addExpense(db, user.id, {
      category: input.category, description: input.description,
      amountKobo: nairaToKobo(input.amountNaira), method: input.method,
    })
    return { status: 201, body: { expense } }
  }
  const expenseMatch = path.match(/^\/api\/expenses\/([^/]+)$/)
  if (method === 'DELETE' && expenseMatch) {
    if (!(await repo.deleteExpense(db, user.id, expenseMatch[1])))
      throw new HttpError(404, 'Expense not found')
    return { status: 200, body: { ok: true } }
  }

  if (method === 'POST' && path === '/api/alert-check') {
    const input = z
      .object({
        text: z.string().min(3).max(4000),
        expectedNaira: z.number().positive().optional(),
      })
      .parse(body)
    return {
      status: 200,
      body: checkAlert(
        input.text,
        input.expectedNaira !== undefined ? nairaToKobo(input.expectedNaira) : undefined,
      ),
    }
  }

  if (method === 'POST' && path === '/api/ai/invoice-draft') {
    const input = z.object({ text: z.string().trim().min(3).max(2000) }).parse(body)
    return { status: 200, body: { draft: await draftInvoiceFromNote(input.text) } }
  }

  // ---- Phase 2: day-close, ask-your-books, receipt photos ----
  const dayClosePreview = path.match(/^\/api\/day-close\/(\d{4}-\d{2}-\d{2})$/)
  if (method === 'GET' && dayClosePreview) {
    const [totals, closes] = await Promise.all([
      repo.dayTotals(db, user.id, dayClosePreview[1]), repo.listDayCloses(db, user.id),
    ])
    return { status: 200, body: { totals, closes,
      existing: closes.find((c) => c.closeDate === dayClosePreview[1]) ?? null } }
  }
  if (method === 'GET' && path === '/api/day-closes')
    return { status: 200, body: { closes: await repo.listDayCloses(db, user.id) } }
  if (method === 'POST' && path === '/api/day-close') {
    const input = z.object({
      closeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      cashNaira: z.number().nonnegative().max(1_000_000_000).default(0),
      transferNaira: z.number().nonnegative().max(1_000_000_000).default(0),
      posNaira: z.number().nonnegative().max(1_000_000_000).default(0),
      note: z.string().trim().max(300).optional().nullable(),
    }).parse(body)
    if (input.closeDate > repo.today()) throw new HttpError(400, 'Close date cannot be in the future')
    const close = await repo.saveDayClose(db, user.id, {
      closeDate: input.closeDate, cashKobo: nairaToKobo(input.cashNaira),
      transferKobo: nairaToKobo(input.transferNaira), posKobo: nairaToKobo(input.posNaira),
      note: input.note ?? null,
    })
    return { status: 201, body: { close } }
  }
  if (method === 'POST' && path === '/api/books/ask') {
    const input = z.object({ question: z.string().trim().min(3).max(500) }).parse(body)
    const [data, forced] = await Promise.all([
      repo.askData(db, user.id), classifyWithLlmFallback(input.question),
    ])
    return { status: 200, body: { answer: answerQuestion(input.question, data, repo.today(), forced),
      suggestions: ASK_SUGGESTIONS } }
  }
  const receiptImageSchema = z.object({
    dataUrl: z.string().max(3_000_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Upload a JPEG, PNG or WebP photo'),
    fileName: z.string().trim().min(1).max(200).default('receipt.jpg'),
  })
  if (method === 'POST' && path === '/api/receipts/extract') {
    const input = receiptImageSchema.parse(body)
    return { status: 200, body: { draft: await extractReceipt(input.dataUrl) } }
  }
  if (method === 'POST' && path === '/api/receipts') {
    const input = receiptImageSchema.extend({
      kind: z.enum(['expense', 'sale', 'unassigned']).default('expense'),
      refId: z.string().max(80).optional().nullable(),
      ocrEngine: z.enum(['manual', 'gemini-vision']).default('manual'),
    }).parse(body)
    const mimeType = input.dataUrl.slice(5, input.dataUrl.indexOf(';'))
    const sizeBytes = Math.floor((input.dataUrl.length - input.dataUrl.indexOf(',') - 1) * 0.75)
    if (sizeBytes > 2_000_000) throw new HttpError(413, 'Photo is too large — retake it closer or use a smaller image')
    const photo = await repo.addReceiptPhoto(db, user.id, {
      kind: input.kind, refId: input.refId ?? null, fileName: input.fileName,
      mimeType, sizeBytes, dataUrl: input.dataUrl, ocrEngine: input.ocrEngine,
    })
    return { status: 201, body: { photo } }
  }
  if (method === 'GET' && path === '/api/receipts')
    return { status: 200, body: { photos: await repo.listReceiptPhotos(db, user.id) } }
  const receiptMatch = path.match(/^\/api\/receipts\/([^/]+)$/)
  if (method === 'GET' && receiptMatch) {
    const photo = await repo.getReceiptPhoto(db, user.id, receiptMatch[1])
    if (!photo) throw new HttpError(404, 'Receipt photo not found')
    return { status: 200, body: { photo } }
  }
  if (method === 'DELETE' && receiptMatch) {
    if (!(await repo.deleteReceiptPhoto(db, user.id, receiptMatch[1])))
      throw new HttpError(404, 'Receipt photo not found')
    return { status: 200, body: { ok: true } }
  }

  // ---- Phase 3: proof pack, credit-readiness, pricing, WhatsApp share ----
  if (method === 'GET' && path === '/api/proof') {
    const [preview, packs, dash] = await Promise.all([
      repo.proofPreview(db, user.id), repo.listProofPacks(db, user.id),
      repo.booksSummary(db, user.id),
    ])
    const dailyMessage = dailySummaryMessage({
      businessName: profile!.businessName, date: repo.today(),
      salesKobo: dash.today.salesKobo, collectedKobo: dash.today.collectedKobo,
      expensesKobo: dash.today.expensesKobo, netProfitKobo: dash.today.netProfitKobo,
      saleCount: dash.today.saleCount,
      outstandingKobo: preview.snapshot.totals.outstandingKobo,
    })
    return { status: 200, body: {
      ...preview,
      packs: packs.map((pk) => ({ ...pk, link: `${origin}/p/${pk.token}`,
        whatsappShare: waShareLink(proofShareMessage(profile!.businessName, `${origin}/p/${pk.token}`, pk.generatedAt)),
        message: proofShareMessage(profile!.businessName, `${origin}/p/${pk.token}`, pk.generatedAt) })),
      dailySummary: { message: dailyMessage, whatsappShare: waShareLink(dailyMessage) },
    } }
  }
  if (method === 'POST' && path === '/api/proof-packs') {
    const input = z.object({ title: z.string().trim().max(120).optional().nullable() }).parse(body ?? {})
    const pack = await repo.createProofPack(db, user.id, input.title ?? null)
    const link = `${origin}/p/${pack.token}`
    const message = proofShareMessage(profile!.businessName, link, pack.snapshot.generatedAt)
    return { status: 201, body: { pack: { ...pack, link, message, whatsappShare: waShareLink(message) } } }
  }
  const revokeMatch = path.match(/^\/api\/proof-packs\/([^/]+)\/revoke$/)
  if (method === 'POST' && revokeMatch) {
    if (!(await repo.revokeProofPack(db, user.id, revokeMatch[1])))
      throw new HttpError(404, 'Proof pack not found')
    return { status: 200, body: { ok: true } }
  }
  if (method === 'POST' && path === '/api/pricing/suggest') {
    const input = z.object({
      costNaira: z.number().nonnegative().max(1_000_000_000),
      targetMarginPercent: z.number().min(0).max(94).default(25),
      feePercent: z.number().min(0).max(94).default(0),
      fixedFeesNaira: z.number().nonnegative().max(1_000_000_000).default(0),
    }).parse(body)
    try {
      return { status: 200, body: { suggestion: suggestPrice({
        costKobo: nairaToKobo(input.costNaira),
        targetMarginPercent: input.targetMarginPercent,
        feePercent: input.feePercent,
        fixedFeesKobo: nairaToKobo(input.fixedFeesNaira),
      }) } }
    } catch (e) {
      throw new HttpError(400, (e as Error).message)
    }
  }


  throw new HttpError(404, 'Not found')
}
