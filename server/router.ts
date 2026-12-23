import { z } from 'zod'
import { getDb } from './db.js'
import { getCurrentUser, HttpError } from './auth.js'
import * as repo from './repository.js'
import {
  invoiceTotalKobo, lineTotalKobo, nairaToKobo, normalisePhone, validatePayment, waLink,
} from '../shared/money.js'
import { invoiceMessage, receiptMessage, reminderMessage, type Lang } from '../shared/templates.js'
import { checkAlert } from '../shared/alert.js'
import { draftInvoiceFromNote } from './ai.js'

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

const langSchema = z.enum(['en', 'pcm', 'ha'])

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
      }),
    )
    .min(1)
    .max(50),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
})

const paymentSchema = z.object({
  amountNaira: z.number().positive().max(1_000_000_000),
  method: z.enum(['transfer', 'cash', 'pos', 'payment_link', 'other']).default('transfer'),
  note: z.string().trim().max(300).optional().nullable(),
})

function appOrigin(headers: Record<string, string | string[] | undefined>): string {
  const host = headers['x-forwarded-host'] ?? headers['host']
  const proto = headers['x-forwarded-proto'] ?? 'https'
  const h = Array.isArray(host) ? host[0] : host
  if (h) return `${Array.isArray(proto) ? proto[0] : proto}://${h}`
  return process.env.APP_ORIGIN ?? 'http://localhost:5173'
}

function sellerView(inv: repo.InvoiceDetail, profile: repo.ProfileRow | null, origin: string) {
  const lang = (profile?.language ?? 'en') as Lang
  const ctx = {
    businessName: profile?.businessName ?? 'Seller',
    customerName: inv.customer.name,
    invoiceNumber: inv.number,
    totalKobo: inv.math.totalKobo,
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
    totalKobo: inv.math.totalKobo,
    paidKobo: inv.math.paidKobo,
    balanceKobo: inv.math.balanceKobo,
    status: inv.math.status,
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

  if (method === 'GET' && path === '/api/health') {
    try {
      const db = await getDb()
      await db.query('SELECT 1')
      return { status: 200, body: { ok: true, db: db.dialect, app: 'biyani' } }
    } catch (e) {
      const dbError = String((e as Error)?.message ?? e).replace(/postgres(ql)?:\/\/\S+/g, '[url]').slice(0, 200)
      return { status: 200, body: { ok: true, db: 'unavailable', dbError, app: 'biyani' } }
    }
  }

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
    if (inv.math.balanceKobo > 0) throw new HttpError(409, 'Receipt is issued when fully paid')
    return {
      status: 200,
      body: { ...publicView(inv, await repo.getProfile(db, inv.ownerId)), stamped: 'PAID IN FULL' },
    }
  }

  // Everything below requires a signed-in seller.
  const db = await getDb()
  const user = await getCurrentUser(db, headers)
  const profile = await repo.getProfile(db, user.id)

  if (method === 'GET' && path === '/api/me')
    return { status: 200, body: { user: { email: user.email, name: user.name }, profile } }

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
    return {
      status: 200,
      body: { ...dash, dueSoon: dash.dueSoon.map((i) => sellerView(i, profile, origin)) },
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
    const totalKobo = invoiceTotalKobo(items)
    if (totalKobo <= 0) throw new HttpError(400, 'Invoice total must be above ₦0')
    const customer = await repo.upsertCustomer(db, user.id, input.customerName, customerWhatsapp)
    const created = await repo.createInvoice(db, user.id, {
      customerId: customer.id,
      items,
      totalKobo,
      dueDate: input.dueDate ?? null,
      note: input.note ?? null,
    })
    const detail = await repo.getInvoiceForOwner(db, user.id, created.id)
    return { status: 201, body: { invoice: sellerView(detail!, profile, origin) } }
  }

  const invoiceMatch = path.match(/^\/api\/invoices\/([^/]+)$/)
  if (method === 'GET' && invoiceMatch) {
    const inv = await repo.getInvoiceForOwner(db, user.id, invoiceMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    return { status: 200, body: { invoice: sellerView(inv, profile, origin) } }
  }

  const paymentMatch = path.match(/^\/api\/invoices\/([^/]+)\/payments$/)
  if (method === 'POST' && paymentMatch) {
    const inv = await repo.getInvoiceForOwner(db, user.id, paymentMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    const input = paymentSchema.parse(body)
    const amountKobo = nairaToKobo(input.amountNaira)
    const problem = validatePayment(inv.math.balanceKobo, amountKobo)
    if (problem) throw new HttpError(400, problem)
    await repo.addPayment(db, inv.id, amountKobo, input.method, input.note ?? null)
    const updated = await repo.getInvoiceForOwner(db, user.id, inv.id)
    return { status: 201, body: { invoice: sellerView(updated!, profile, origin) } }
  }

  const remindMatch = path.match(/^\/api\/invoices\/([^/]+)\/remind$/)
  if (method === 'POST' && remindMatch) {
    const inv = await repo.getInvoiceForOwner(db, user.id, remindMatch[1])
    if (!inv) throw new HttpError(404, 'Invoice not found')
    if (inv.math.balanceKobo <= 0) throw new HttpError(400, 'Already fully paid — send the receipt instead')
    const lang = langSchema.parse((body as { language?: string })?.language ?? profile!.language)
    await repo.logReminder(db, inv.id, lang)
    const view = sellerView(inv, { ...profile!, language: lang }, origin)
    return { status: 200, body: { whatsappLink: view.whatsapp.reminder, message: view.messages.reminder } }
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

  throw new HttpError(404, 'Not found')
}
