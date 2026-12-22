import { randomBytes, randomUUID } from 'node:crypto'
import type { SqlDb } from './db.js'
import { invoiceMath, type InvoiceMath } from '../shared/money.js'

export interface SellerUserRow {
  id: string
  email: string
  name: string | null
  authProvider: string
  authSubject: string | null
  createdAt: string
  updatedAt: string
}

export interface ProfileRow {
  id: string
  ownerId: string
  businessName: string
  whatsapp: string
  bankName: string | null
  accountNumber: string | null
  accountName: string | null
  paymentLink: string | null
  language: string
}

export interface CustomerRow {
  id: string
  ownerId: string
  name: string
  whatsapp: string
}

export interface InvoiceRow {
  id: string
  ownerId: string
  customerId: string
  number: string
  totalKobo: number
  dueDate: string | null
  note: string | null
  publicToken: string
  receiptToken: string
  createdAt: string
  updatedAt: string
}

export interface ItemRow {
  id: string
  invoiceId: string
  description: string
  quantity: number
  unitPriceKobo: number
  lineTotalKobo: number
}

export interface PaymentRow {
  id: string
  invoiceId: string
  amountKobo: number
  method: string
  note: string | null
  paidAt: string
  createdAt: string
}

export interface InvoiceDetail extends InvoiceRow {
  customer: CustomerRow
  items: ItemRow[]
  payments: PaymentRow[]
  math: InvoiceMath
}

const now = () => new Date().toISOString()
export const today = () => new Date().toISOString().slice(0, 10)

/** Unguessable public-link token (256-bit). */
export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export async function upsertSellerUser(
  db: SqlDb,
  input: { email: string; name?: string | null; authProvider: string; authSubject?: string },
): Promise<SellerUserRow> {
  if (input.authSubject) {
    const rows = await db.query<SellerUserRow>(
      'SELECT * FROM seller_users WHERE "authProvider" = ? AND "authSubject" = ?',
      [input.authProvider, input.authSubject],
    )
    if (rows[0]) return rows[0]
  }
  const byEmail = await db.query<SellerUserRow>('SELECT * FROM seller_users WHERE email = ?', [
    input.email,
  ])
  if (byEmail[0]) {
    // Adopt a dev/legacy row into the verified identity on first real sign-in.
    if (input.authSubject && byEmail[0].authSubject !== input.authSubject) {
      await db.query(
        'UPDATE seller_users SET "authProvider" = ?, "authSubject" = ?, "updatedAt" = ? WHERE id = ?',
        [input.authProvider, input.authSubject, now(), byEmail[0].id],
      )
      return { ...byEmail[0], authProvider: input.authProvider, authSubject: input.authSubject }
    }
    return byEmail[0]
  }
  const row: SellerUserRow = {
    id: randomUUID(),
    email: input.email,
    name: input.name ?? null,
    authProvider: input.authProvider,
    authSubject: input.authSubject ?? null,
    createdAt: now(),
    updatedAt: now(),
  }
  await db.query(
    'INSERT INTO seller_users (id, email, name, "authProvider", "authSubject", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?)',
    [row.id, row.email, row.name, row.authProvider, row.authSubject, row.createdAt, row.updatedAt],
  )
  return row
}

export async function getProfile(db: SqlDb, ownerId: string): Promise<ProfileRow | null> {
  const rows = await db.query<ProfileRow>('SELECT * FROM seller_profiles WHERE "ownerId" = ?', [
    ownerId,
  ])
  return rows[0] ?? null
}

export async function upsertProfile(
  db: SqlDb,
  ownerId: string,
  input: Omit<ProfileRow, 'id' | 'ownerId'>,
): Promise<ProfileRow> {
  const existing = await getProfile(db, ownerId)
  if (existing) {
    await db.query(
      `UPDATE seller_profiles SET "businessName" = ?, whatsapp = ?, "bankName" = ?,
       "accountNumber" = ?, "accountName" = ?, "paymentLink" = ?, language = ?, "updatedAt" = ?
       WHERE id = ?`,
      [
        input.businessName, input.whatsapp, input.bankName, input.accountNumber,
        input.accountName, input.paymentLink, input.language, now(), existing.id,
      ],
    )
    return { ...existing, ...input }
  }
  const row: ProfileRow = { id: randomUUID(), ownerId, ...input }
  await db.query(
    `INSERT INTO seller_profiles (id, "ownerId", "businessName", whatsapp, "bankName",
     "accountNumber", "accountName", "paymentLink", language, "createdAt", "updatedAt")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id, ownerId, row.businessName, row.whatsapp, row.bankName, row.accountNumber,
      row.accountName, row.paymentLink, row.language, now(), now(),
    ],
  )
  return row
}

export async function upsertCustomer(
  db: SqlDb,
  ownerId: string,
  name: string,
  whatsapp: string,
): Promise<CustomerRow> {
  const rows = await db.query<CustomerRow>(
    'SELECT * FROM seller_customers WHERE "ownerId" = ? AND whatsapp = ?',
    [ownerId, whatsapp],
  )
  if (rows[0]) {
    if (rows[0].name !== name) {
      await db.query('UPDATE seller_customers SET name = ?, "updatedAt" = ? WHERE id = ?', [
        name, now(), rows[0].id,
      ])
      return { ...rows[0], name }
    }
    return rows[0]
  }
  const row: CustomerRow = { id: randomUUID(), ownerId, name, whatsapp }
  await db.query(
    'INSERT INTO seller_customers (id, "ownerId", name, whatsapp, "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?)',
    [row.id, ownerId, name, whatsapp, now(), now()],
  )
  return row
}

export async function listCustomers(db: SqlDb, ownerId: string): Promise<CustomerRow[]> {
  return db.query<CustomerRow>(
    'SELECT * FROM seller_customers WHERE "ownerId" = ? ORDER BY name ASC',
    [ownerId],
  )
}

async function nextInvoiceNumber(db: SqlDb, ownerId: string): Promise<string> {
  const rows = await db.query<{ n: number }>(
    'SELECT COUNT(*) AS n FROM seller_invoices WHERE "ownerId" = ?',
    [ownerId],
  )
  return `INV-${String(Number(rows[0]?.n ?? 0) + 1).padStart(4, '0')}`
}

export async function createInvoice(
  db: SqlDb,
  ownerId: string,
  input: {
    customerId: string
    items: { description: string; quantity: number; unitPriceKobo: number; lineTotalKobo: number }[]
    totalKobo: number
    dueDate: string | null
    note: string | null
  },
): Promise<InvoiceRow> {
  const row: InvoiceRow = {
    id: randomUUID(),
    ownerId,
    customerId: input.customerId,
    number: await nextInvoiceNumber(db, ownerId),
    totalKobo: input.totalKobo,
    dueDate: input.dueDate,
    note: input.note,
    publicToken: newToken(),
    receiptToken: newToken(),
    createdAt: now(),
    updatedAt: now(),
  }
  await db.query(
    `INSERT INTO seller_invoices (id, "ownerId", "customerId", number, "totalKobo", "dueDate",
     note, "publicToken", "receiptToken", "createdAt", "updatedAt")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id, ownerId, row.customerId, row.number, row.totalKobo, row.dueDate, row.note,
      row.publicToken, row.receiptToken, row.createdAt, row.updatedAt,
    ],
  )
  for (const item of input.items) {
    await db.query(
      `INSERT INTO seller_invoice_items (id, "invoiceId", description, quantity,
       "unitPriceKobo", "lineTotalKobo") VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), row.id, item.description, item.quantity, item.unitPriceKobo, item.lineTotalKobo],
    )
  }
  return row
}

async function detail(db: SqlDb, invoice: InvoiceRow): Promise<InvoiceDetail> {
  const [customers, items, payments] = await Promise.all([
    db.query<CustomerRow>('SELECT * FROM seller_customers WHERE id = ?', [invoice.customerId]),
    db.query<ItemRow>('SELECT * FROM seller_invoice_items WHERE "invoiceId" = ?', [invoice.id]),
    db.query<PaymentRow>(
      'SELECT * FROM seller_payments WHERE "invoiceId" = ? ORDER BY "paidAt" ASC',
      [invoice.id],
    ),
  ])
  const math = invoiceMath(
    Number(invoice.totalKobo),
    payments.map((p) => Number(p.amountKobo)),
    invoice.dueDate,
    today(),
  )
  return { ...invoice, totalKobo: Number(invoice.totalKobo), customer: customers[0], items, payments, math }
}

export async function listInvoices(db: SqlDb, ownerId: string): Promise<InvoiceDetail[]> {
  const rows = await db.query<InvoiceRow>(
    'SELECT * FROM seller_invoices WHERE "ownerId" = ? ORDER BY "createdAt" DESC',
    [ownerId],
  )
  return Promise.all(rows.map((r) => detail(db, r)))
}

/** Ownership-checked fetch: another seller's invoice is indistinguishable from missing. */
export async function getInvoiceForOwner(
  db: SqlDb,
  ownerId: string,
  id: string,
): Promise<InvoiceDetail | null> {
  const rows = await db.query<InvoiceRow>(
    'SELECT * FROM seller_invoices WHERE id = ? AND "ownerId" = ?',
    [id, ownerId],
  )
  return rows[0] ? detail(db, rows[0]) : null
}

export async function getInvoiceByToken(
  db: SqlDb,
  token: string,
  kind: 'publicToken' | 'receiptToken',
): Promise<InvoiceDetail | null> {
  if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) return null
  const rows = await db.query<InvoiceRow>(
    `SELECT * FROM seller_invoices WHERE "${kind}" = ?`,
    [token],
  )
  return rows[0] ? detail(db, rows[0]) : null
}

export async function addPayment(
  db: SqlDb,
  invoiceId: string,
  amountKobo: number,
  method: string,
  note: string | null,
): Promise<PaymentRow> {
  const row: PaymentRow = {
    id: randomUUID(),
    invoiceId,
    amountKobo,
    method,
    note,
    paidAt: now(),
    createdAt: now(),
  }
  await db.query(
    `INSERT INTO seller_payments (id, "invoiceId", "amountKobo", method, note, "paidAt", "createdAt")
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [row.id, invoiceId, amountKobo, method, note, row.paidAt, row.createdAt],
  )
  return row
}

export async function logReminder(db: SqlDb, invoiceId: string, language: string): Promise<void> {
  await db.query(
    'INSERT INTO seller_reminders_log (id, "invoiceId", language, channel, "sentAt") VALUES (?, ?, ?, ?, ?)',
    [randomUUID(), invoiceId, language, 'whatsapp', now()],
  )
}

export async function dashboard(db: SqlDb, ownerId: string) {
  const invoices = await listInvoices(db, ownerId)
  const month = today().slice(0, 7)
  let outstandingKobo = 0
  let overdueCount = 0
  let paidThisMonthKobo = 0
  for (const inv of invoices) {
    outstandingKobo += inv.math.balanceKobo
    if (inv.math.isOverdue) overdueCount += 1
    for (const p of inv.payments) {
      if (p.paidAt.slice(0, 7) === month) paidThisMonthKobo += Number(p.amountKobo)
    }
  }
  return {
    outstandingKobo,
    overdueCount,
    paidThisMonthKobo,
    invoiceCount: invoices.length,
    dueSoon: invoices
      .filter((i) => i.math.balanceKobo > 0)
      .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
      .slice(0, 10),
  }
}
