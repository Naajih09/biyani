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
  lastSeenAt: string | null
}

export interface ProfileRow {
  id: string
  ownerId: string
  businessName: string
  whatsapp: string
  bankName: string | null
  accountNumber: string | null
  accountName: string | null
  bankName2?: string | null
  accountNumber2?: string | null
  accountName2?: string | null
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
  customerName: string | null
  number: string
  totalKobo: number
  discountKobo: number
  voidedAt: string | null
  voidReason: string | null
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

/** Record sign-in/activity, throttled to one write per minute per user. */
async function touchLastSeen(db: SqlDb, row: SellerUserRow): Promise<SellerUserRow> {
  const seen = row.lastSeenAt ? Date.parse(row.lastSeenAt) : 0
  if (Date.now() - seen < 60_000) return row
  const ts = now()
  await db.query('UPDATE seller_users SET "lastSeenAt" = ? WHERE id = ?', [ts, row.id])
    .catch(() => {})
  return { ...row, lastSeenAt: ts }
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
    if (rows[0]) return touchLastSeen(db, rows[0])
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
      return touchLastSeen(db, { ...byEmail[0], authProvider: input.authProvider, authSubject: input.authSubject })
    }
    return touchLastSeen(db, byEmail[0])
  }
  const row: SellerUserRow = {
    id: randomUUID(),
    email: input.email,
    name: input.name ?? null,
    authProvider: input.authProvider,
    authSubject: input.authSubject ?? null,
    createdAt: now(),
    updatedAt: now(),
    lastSeenAt: now(),
  }
  await db.query(
    'INSERT INTO seller_users (id, email, name, "authProvider", "authSubject", "createdAt", "updatedAt", "lastSeenAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [row.id, row.email, row.name, row.authProvider, row.authSubject, row.createdAt, row.updatedAt, row.lastSeenAt],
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
       "accountNumber" = ?, "accountName" = ?, "bankName2" = ?,
       "accountNumber2" = ?, "accountName2" = ?, "paymentLink" = ?, language = ?, "updatedAt" = ?
       WHERE id = ?`,
      [
        input.businessName, input.whatsapp, input.bankName, input.accountNumber,
        input.accountName, input.bankName2 ?? null, input.accountNumber2 ?? null,
        input.accountName2 ?? null, input.paymentLink, input.language, now(), existing.id,
      ],
    )
    return { ...existing, ...input, bankName2: input.bankName2 ?? null,
      accountNumber2: input.accountNumber2 ?? null, accountName2: input.accountName2 ?? null }
  }
  const row: ProfileRow = { id: randomUUID(), ownerId, ...input,
    bankName2: input.bankName2 ?? null, accountNumber2: input.accountNumber2 ?? null,
    accountName2: input.accountName2 ?? null }
  await db.query(
    `INSERT INTO seller_profiles (id, "ownerId", "businessName", whatsapp, "bankName",
     "accountNumber", "accountName", "bankName2", "accountNumber2", "accountName2",
     "paymentLink", language, "createdAt", "updatedAt")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id, ownerId, row.businessName, row.whatsapp, row.bankName, row.accountNumber,
      row.accountName, row.bankName2, row.accountNumber2, row.accountName2,
      row.paymentLink, row.language, now(), now(),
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
  // Never rename an existing customer: the same WhatsApp number may be
  // shared/reused under another name; each invoice snapshots its own name.
  if (rows[0]) return rows[0]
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
    customerName: string
    items: { description: string; quantity: number; unitPriceKobo: number; lineTotalKobo: number }[]
    totalKobo: number
    discountKobo?: number
    dueDate: string | null
    note: string | null
  },
): Promise<InvoiceRow> {
  const row: InvoiceRow = {
    id: randomUUID(),
    ownerId,
    customerId: input.customerId,
    customerName: input.customerName,
    number: await nextInvoiceNumber(db, ownerId),
    totalKobo: input.totalKobo,
    discountKobo: input.discountKobo ?? 0,
    voidedAt: null,
    voidReason: null,
    dueDate: input.dueDate,
    note: input.note,
    publicToken: newToken(),
    receiptToken: newToken(),
    createdAt: now(),
    updatedAt: now(),
  }
  await db.query(
    `INSERT INTO seller_invoices (id, "ownerId", "customerId", "customerName", number, "totalKobo", "discountKobo", "dueDate",
     note, "publicToken", "receiptToken", "createdAt", "updatedAt")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id, ownerId, row.customerId, row.customerName, row.number, row.totalKobo, row.discountKobo, row.dueDate, row.note,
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
    Number(invoice.discountKobo ?? 0),
    !!invoice.voidedAt,
  )
  return { ...invoice, totalKobo: Number(invoice.totalKobo), discountKobo: Number(invoice.discountKobo ?? 0), customer: { ...customers[0], name: invoice.customerName ?? customers[0]?.name }, items, payments, math }
}

export async function listInvoices(
  db: SqlDb, ownerId: string, limit?: number, offset = 0,
): Promise<InvoiceDetail[]> {
  // Batched: 4 queries total regardless of invoice count (was 1 + 3/invoice).
  // Pagination is opt-in; default returns all so dashboard/export totals
  // stay correct. Callers that only display a page should pass a limit.
  const page = limit !== undefined && Number.isFinite(limit)
    ? ` LIMIT ${Math.max(1, Math.min(1000, Math.floor(limit)))} OFFSET ${Math.max(0, Math.floor(offset))}`
    : ''
  const rows = await db.query<InvoiceRow>(
    `SELECT * FROM seller_invoices WHERE "ownerId" = ? ORDER BY "createdAt" DESC${page}`,
    [ownerId],
  )
  if (!rows.length) return []
  const invoiceIds = rows.map((r) => r.id)
  const customerIds = [...new Set(rows.map((r) => r.customerId))]
  const inList = (ids: string[]) => ids.map(() => '?').join(',')
  // Chunk IN lists so a huge seller cannot hit Postgres' parameter limit.
  const chunked = async <T>(ids: string[], run: (part: string[]) => Promise<T[]>): Promise<T[]> => {
    const out: T[] = []
    for (let i = 0; i < ids.length; i += 500) out.push(...await run(ids.slice(i, i + 500)))
    return out
  }
  const [customers, items, payments] = await Promise.all([
    chunked(customerIds, (part) => db.query<CustomerRow>(
      `SELECT * FROM seller_customers WHERE id IN (${inList(part)})`, part)),
    chunked(invoiceIds, (part) => db.query<ItemRow>(
      `SELECT * FROM seller_invoice_items WHERE "invoiceId" IN (${inList(part)})`, part)),
    chunked(invoiceIds, (part) => db.query<PaymentRow>(
      `SELECT * FROM seller_payments WHERE "invoiceId" IN (${inList(part)}) ORDER BY "paidAt" ASC`, part)),
  ])
  const custById = new Map(customers.map((c) => [c.id, c]))
  const itemsBy = new Map<string, ItemRow[]>()
  for (const i of items) itemsBy.set(i.invoiceId, [...(itemsBy.get(i.invoiceId) ?? []), i])
  const paysBy = new Map<string, PaymentRow[]>()
  for (const pay of payments) paysBy.set(pay.invoiceId, [...(paysBy.get(pay.invoiceId) ?? []), pay])
  return rows.map((invoice) => {
    const invItems = itemsBy.get(invoice.id) ?? []
    const invPays = paysBy.get(invoice.id) ?? []
    const customer = custById.get(invoice.customerId) as CustomerRow
    const math = invoiceMath(
      Number(invoice.totalKobo), invPays.map((x) => Number(x.amountKobo)),
      invoice.dueDate, today(), Number(invoice.discountKobo ?? 0), !!invoice.voidedAt,
    )
    return {
      ...invoice, totalKobo: Number(invoice.totalKobo),
      discountKobo: Number(invoice.discountKobo ?? 0),
      customer: { ...customer, name: invoice.customerName ?? customer?.name },
      items: invItems, payments: invPays, math,
    }
  })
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

// ---- Phase 1 books: products, sales ledger, expenses ----
import { weekRange, isLowStock, stockValueKobo } from '../shared/ledger.js'
import { reorderSuggestions, type ReorderSuggestion } from '../shared/reorder.js'
export type { ReorderSuggestion }

export interface ProductRow {
  id: string; ownerId: string; name: string; unit: string
  costKobo: number; sellKobo: number; stockQty: number; lowStockThreshold: number
  active: number; createdAt: string; updatedAt: string
}
export interface SaleRow {
  id: string; ownerId: string; invoiceId: string | null; customerName: string | null
  totalKobo: number; costKobo: number; paidKobo: number; method: string; source: string
  note: string | null; soldAt: string; createdAt: string
}
export interface ExpenseRow {
  id: string; ownerId: string; category: string; description: string
  amountKobo: number; method: string; spentAt: string; createdAt: string
}
const numProduct = (p: ProductRow): ProductRow => ({
  ...p, costKobo: Number(p.costKobo), sellKobo: Number(p.sellKobo),
  stockQty: Number(p.stockQty), lowStockThreshold: Number(p.lowStockThreshold),
})

export async function listProducts(db: SqlDb, ownerId: string): Promise<ProductRow[]> {
  const rows = await db.query<ProductRow>(
    'SELECT * FROM seller_products WHERE "ownerId" = ? AND active = 1 ORDER BY name ASC', [ownerId])
  return rows.map(numProduct)
}
export async function getProductForOwner(db: SqlDb, ownerId: string, id: string) {
  const rows = await db.query<ProductRow>(
    'SELECT * FROM seller_products WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  return rows[0] ? numProduct(rows[0]) : null
}
export async function findProductByName(db: SqlDb, ownerId: string, name: string) {
  const rows = await db.query<ProductRow>(
    'SELECT * FROM seller_products WHERE "ownerId" = ? AND active = 1 AND LOWER(name) = LOWER(?)',
    [ownerId, name.trim()])
  return rows[0] ? numProduct(rows[0]) : null
}
export async function createProduct(db: SqlDb, ownerId: string, input: {
  name: string; unit: string; costKobo: number; sellKobo: number; stockQty: number; lowStockThreshold: number
}): Promise<ProductRow> {
  const row: ProductRow = { id: randomUUID(), ownerId, ...input, active: 1, createdAt: now(), updatedAt: now() }
  await db.query(
    `INSERT INTO seller_products (id,"ownerId",name,unit,"costKobo","sellKobo","stockQty","lowStockThreshold",active,"createdAt","updatedAt")
     VALUES (?,?,?,?,?,?,?,?,1,?,?)`,
    [row.id, ownerId, row.name, row.unit, row.costKobo, row.sellKobo, row.stockQty, row.lowStockThreshold, row.createdAt, row.updatedAt])
  if (row.stockQty !== 0) await logStockMove(db, ownerId, row.id, row.stockQty, 'opening', null)
  return row
}
export async function updateProduct(db: SqlDb, ownerId: string, id: string, input: Partial<{
  name: string; unit: string; costKobo: number; sellKobo: number; lowStockThreshold: number
}>) {
  const existing = await getProductForOwner(db, ownerId, id)
  if (!existing) return null
  const merged = { ...existing, ...input }
  await db.query(
    `UPDATE seller_products SET name=?,unit=?,"costKobo"=?,"sellKobo"=?,"lowStockThreshold"=?,"updatedAt"=? WHERE id=? AND "ownerId"=?`,
    [merged.name, merged.unit, merged.costKobo, merged.sellKobo, merged.lowStockThreshold, now(), id, ownerId])
  return getProductForOwner(db, ownerId, id)
}
async function logStockMove(db: SqlDb, ownerId: string, productId: string, delta: number, reason: string, refId: string | null) {
  await db.query(
    'INSERT INTO seller_stock_moves (id,"ownerId","productId",delta,reason,"refId","createdAt") VALUES (?,?,?,?,?,?,?)',
    [randomUUID(), ownerId, productId, delta, reason, refId, now()])
}
/** Adjust stock (restock +, correction ±, sale −). Ownership-checked; may go negative only via sale (warned, not blocked — seller records reality). */
export async function adjustStock(db: SqlDb, ownerId: string, productId: string, delta: number, reason: string, refId: string | null = null) {
  const product = await getProductForOwner(db, ownerId, productId)
  if (!product) return null
  await db.query('UPDATE seller_products SET "stockQty" = "stockQty" + ?, "updatedAt" = ? WHERE id = ? AND "ownerId" = ?',
    [delta, now(), productId, ownerId])
  await logStockMove(db, ownerId, productId, delta, reason, refId)
  return getProductForOwner(db, ownerId, productId)
}

export interface SaleItemInput {
  productId?: string | null; description: string; quantity: number
  unitPriceKobo: number; unitCostKobo?: number
}
export async function recordSale(db: SqlDb, ownerId: string, input: {
  customerName?: string | null; items: SaleItemInput[]; paidKobo: number
  method: string; source: string; note?: string | null; invoiceId?: string | null; soldAt?: string
  discountKobo?: number
}): Promise<{ sale: SaleRow; lowStock: ProductRow[] }> {
  let totalKobo = 0; let costKobo = 0
  const resolved: (SaleItemInput & { lineTotalKobo: number; unitCostKobo: number })[] = []
  for (const item of input.items) {
    let product: ProductRow | null = null
    if (item.productId) product = await getProductForOwner(db, ownerId, item.productId)
    if (!product) product = await findProductByName(db, ownerId, item.description)
    const unitCostKobo = item.unitCostKobo ?? product?.costKobo ?? 0
    const lineTotalKobo = Math.round(item.quantity * item.unitPriceKobo)
    totalKobo += lineTotalKobo
    costKobo += Math.round(item.quantity * unitCostKobo)
    resolved.push({ ...item, productId: product?.id ?? null, unitCostKobo, lineTotalKobo })
  }
  // Books record what the customer actually owes: subtotal minus discount.
  totalKobo = Math.max(0, totalKobo - (input.discountKobo ?? 0))
  const sale: SaleRow = {
    id: randomUUID(), ownerId, invoiceId: input.invoiceId ?? null,
    customerName: input.customerName ?? null, totalKobo, costKobo,
    paidKobo: Math.min(input.paidKobo, totalKobo), method: input.method,
    source: input.source, note: input.note ?? null,
    soldAt: input.soldAt ?? now(), createdAt: now(),
  }
  await db.query(
    `INSERT INTO seller_sales (id,"ownerId","invoiceId","customerName","totalKobo","costKobo","paidKobo",method,source,note,"soldAt","createdAt")
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [sale.id, ownerId, sale.invoiceId, sale.customerName, sale.totalKobo, sale.costKobo,
     sale.paidKobo, sale.method, sale.source, sale.note, sale.soldAt, sale.createdAt])
  const lowStock: ProductRow[] = []
  for (const item of resolved) {
    await db.query(
      `INSERT INTO seller_sale_items (id,"saleId","productId",description,quantity,"unitPriceKobo","unitCostKobo","lineTotalKobo")
       VALUES (?,?,?,?,?,?,?,?)`,
      [randomUUID(), sale.id, item.productId, item.description, item.quantity,
       item.unitPriceKobo, item.unitCostKobo, item.lineTotalKobo])
    if (item.productId) {
      const updated = await adjustStock(db, ownerId, item.productId, -item.quantity, 'sale', sale.id)
      if (updated && isLowStock(updated.stockQty, updated.lowStockThreshold)) lowStock.push(updated)
    }
  }
  return { sale, lowStock }
}
export async function listSales(db: SqlDb, ownerId: string, limit = 50): Promise<SaleRow[]> {
  const rows = await db.query<SaleRow>(
    'SELECT * FROM seller_sales WHERE "ownerId" = ? ORDER BY "soldAt" DESC LIMIT ?', [ownerId, limit])
  return rows.map((r) => ({ ...r, totalKobo: Number(r.totalKobo), costKobo: Number(r.costKobo), paidKobo: Number(r.paidKobo) }))
}
export async function addExpense(db: SqlDb, ownerId: string, input: {
  category: string; description: string; amountKobo: number; method: string; spentAt?: string
}): Promise<ExpenseRow> {
  const row: ExpenseRow = { id: randomUUID(), ownerId, ...input, spentAt: input.spentAt ?? now(), createdAt: now() }
  await db.query(
    `INSERT INTO seller_expenses (id,"ownerId",category,description,"amountKobo",method,"spentAt","createdAt")
     VALUES (?,?,?,?,?,?,?,?)`,
    [row.id, ownerId, row.category, row.description, row.amountKobo, row.method, row.spentAt, row.createdAt])
  return row
}
export async function listExpenses(db: SqlDb, ownerId: string, limit = 50): Promise<ExpenseRow[]> {
  const rows = await db.query<ExpenseRow>(
    'SELECT * FROM seller_expenses WHERE "ownerId" = ? ORDER BY "spentAt" DESC LIMIT ?', [ownerId, limit])
  return rows.map((r) => ({ ...r, amountKobo: Number(r.amountKobo) }))
}
export async function deleteExpense(db: SqlDb, ownerId: string, id: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    'SELECT id FROM seller_expenses WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  if (!rows[0]) return false
  await db.query('DELETE FROM seller_expenses WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  return true
}
async function periodSummarySql(db: SqlDb, ownerId: string, from: string, to: string) {
  // SQL aggregation (was: fetch 1,000 rows + sum in JS, silently wrong past
  // 1,000). Date filter on the ISO text prefix matches summarisePeriod.
  const [sales, expenses] = await Promise.all([
    db.query<{ salesKobo: number; costKobo: number; collectedKobo: number; saleCount: number }>(
      `SELECT COALESCE(SUM("totalKobo"),0) AS "salesKobo",
              COALESCE(SUM("costKobo"),0) AS "costKobo",
              COALESCE(SUM("paidKobo"),0) AS "collectedKobo",
              COUNT(*) AS "saleCount"
       FROM seller_sales WHERE "ownerId" = ?
         AND substr("soldAt",1,10) >= ? AND substr("soldAt",1,10) <= ?`,
      [ownerId, from, to]),
    db.query<{ expensesKobo: number }>(
      `SELECT COALESCE(SUM("amountKobo"),0) AS "expensesKobo"
       FROM seller_expenses WHERE "ownerId" = ?
         AND substr("spentAt",1,10) >= ? AND substr("spentAt",1,10) <= ?`,
      [ownerId, from, to]),
  ])
  const salesKobo = Number(sales[0]?.salesKobo ?? 0)
  const costKobo = Number(sales[0]?.costKobo ?? 0)
  const expensesKobo = Number(expenses[0]?.expensesKobo ?? 0)
  const grossProfitKobo = salesKobo - costKobo
  return {
    salesKobo, costKobo, grossProfitKobo, expensesKobo,
    netProfitKobo: grossProfitKobo - expensesKobo,
    marginPercent: salesKobo > 0 ? Math.round((grossProfitKobo / salesKobo) * 1000) / 10 : null,
    collectedKobo: Number(sales[0]?.collectedKobo ?? 0),
    saleCount: Number(sales[0]?.saleCount ?? 0),
  }
}

export async function reorderReminders(db: SqlDb, ownerId: string): Promise<ReorderSuggestion[]> {
  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)
  const [products, sold] = await Promise.all([
    listProducts(db, ownerId),
    db.query<{ productId: string; qty: number }>(
      `SELECT i."productId" AS "productId", COALESCE(SUM(i.quantity),0) AS qty
       FROM seller_sale_items i JOIN seller_sales s ON s.id = i."saleId"
       WHERE s."ownerId" = ? AND i."productId" IS NOT NULL AND substr(s."soldAt",1,10) >= ?
       GROUP BY i."productId"`, [ownerId, since]).catch(() => []),
  ])
  const byId: Record<string, number> = {}
  for (const r of sold) byId[r.productId] = Number(r.qty)
  return reorderSuggestions(products, byId)
}

export async function booksSummary(db: SqlDb, ownerId: string) {
  const t = today(); const week = weekRange(t); const month = t.slice(0, 7)
  const [todaySum, weekSum, monthSum, products, reorder, pending] = await Promise.all([
    periodSummarySql(db, ownerId, t, t),
    periodSummarySql(db, ownerId, week.from, week.to),
    periodSummarySql(db, ownerId, `${month}-01`, `${month}-31`),
    listProducts(db, ownerId),
    reorderReminders(db, ownerId).catch(() => [] as ReorderSuggestion[]),
    db.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM seller_receipt_photos WHERE "ownerId" = ? AND status = 'pending'`,
      [ownerId]).catch(() => [{ n: 0 }]),
  ])
  return {
    today: todaySum, week: weekSum, month: monthSum,
    lowStock: products.filter((p) => isLowStock(p.stockQty, p.lowStockThreshold)),
    reorder, pendingReceipts: Number(pending[0]?.n ?? 0),
    stockValueKobo: stockValueKobo(products),
    productCount: products.length,
  }
}

// ---- Phase 2: day-close, ask-your-books data, receipt photos ----
import { reconcileDay, type AskData } from '../shared/ask-books.js'

export interface DayCloseRow {
  id: string; ownerId: string; closeDate: string
  cashKobo: number; transferKobo: number; posKobo: number; countedKobo: number
  recordedSalesKobo: number; recordedCollectedKobo: number; expensesKobo: number
  gapKobo: number; status: string; note: string | null; createdAt: string; updatedAt: string
}
const numClose = (r: DayCloseRow): DayCloseRow => ({
  ...r, cashKobo: Number(r.cashKobo), transferKobo: Number(r.transferKobo),
  posKobo: Number(r.posKobo), countedKobo: Number(r.countedKobo),
  recordedSalesKobo: Number(r.recordedSalesKobo),
  recordedCollectedKobo: Number(r.recordedCollectedKobo),
  expensesKobo: Number(r.expensesKobo), gapKobo: Number(r.gapKobo),
})

/** Recorded totals for one calendar date (sales sold that day). */
export async function dayTotals(db: SqlDb, ownerId: string, date: string) {
  const [sales, expenses] = await Promise.all([
    db.query<{ recordedSalesKobo: number; recordedCollectedKobo: number; saleCount: number }>(
      `SELECT COALESCE(SUM("totalKobo"),0) AS "recordedSalesKobo",
              COALESCE(SUM("paidKobo"),0) AS "recordedCollectedKobo",
              COUNT(*) AS "saleCount"
       FROM seller_sales WHERE "ownerId" = ? AND substr("soldAt",1,10) = ?`,
      [ownerId, date]),
    db.query<{ expensesKobo: number }>(
      `SELECT COALESCE(SUM("amountKobo"),0) AS "expensesKobo"
       FROM seller_expenses WHERE "ownerId" = ? AND substr("spentAt",1,10) = ?`,
      [ownerId, date]),
  ])
  return {
    date,
    recordedSalesKobo: Number(sales[0]?.recordedSalesKobo ?? 0),
    recordedCollectedKobo: Number(sales[0]?.recordedCollectedKobo ?? 0),
    expensesKobo: Number(expenses[0]?.expensesKobo ?? 0),
    saleCount: Number(sales[0]?.saleCount ?? 0),
  }
}

export async function saveDayClose(db: SqlDb, ownerId: string, input: {
  closeDate: string; cashKobo: number; transferKobo: number; posKobo: number; note: string | null
}): Promise<DayCloseRow & { message: string }> {
  const totals = await dayTotals(db, ownerId, input.closeDate)
  const result = reconcileDay({ ...input, ...totals })
  const existing = await db.query<DayCloseRow>(
    'SELECT * FROM seller_day_closes WHERE "ownerId" = ? AND "closeDate" = ?',
    [ownerId, input.closeDate])
  const row: DayCloseRow = {
    id: existing[0]?.id ?? randomUUID(), ownerId, closeDate: input.closeDate,
    cashKobo: input.cashKobo, transferKobo: input.transferKobo, posKobo: input.posKobo,
    countedKobo: result.countedKobo, recordedSalesKobo: totals.recordedSalesKobo,
    recordedCollectedKobo: totals.recordedCollectedKobo, expensesKobo: totals.expensesKobo,
    gapKobo: result.gapKobo, status: result.status, note: input.note,
    createdAt: existing[0]?.createdAt ?? now(), updatedAt: now(),
  }
  if (existing[0]) {
    await db.query(
      `UPDATE seller_day_closes SET "cashKobo"=?,"transferKobo"=?,"posKobo"=?,"countedKobo"=?,
       "recordedSalesKobo"=?,"recordedCollectedKobo"=?,"expensesKobo"=?,"gapKobo"=?,status=?,note=?,"updatedAt"=?
       WHERE id=? AND "ownerId"=?`,
      [row.cashKobo, row.transferKobo, row.posKobo, row.countedKobo, row.recordedSalesKobo,
       row.recordedCollectedKobo, row.expensesKobo, row.gapKobo, row.status, row.note,
       row.updatedAt, row.id, ownerId])
  } else {
    await db.query(
      `INSERT INTO seller_day_closes (id,"ownerId","closeDate","cashKobo","transferKobo","posKobo",
       "countedKobo","recordedSalesKobo","recordedCollectedKobo","expensesKobo","gapKobo",status,note,"createdAt","updatedAt")
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [row.id, ownerId, row.closeDate, row.cashKobo, row.transferKobo, row.posKobo, row.countedKobo,
       row.recordedSalesKobo, row.recordedCollectedKobo, row.expensesKobo, row.gapKobo,
       row.status, row.note, row.createdAt, row.updatedAt])
  }
  return { ...row, message: result.message }
}

export async function listDayCloses(db: SqlDb, ownerId: string, limit = 14): Promise<DayCloseRow[]> {
  const rows = await db.query<DayCloseRow>(
    'SELECT * FROM seller_day_closes WHERE "ownerId" = ? ORDER BY "closeDate" DESC LIMIT ?',
    [ownerId, limit])
  return rows.map(numClose)
}

export async function askData(db: SqlDb, ownerId: string): Promise<AskData> {
  const [sales, expenses, products, invoices, items] = await Promise.all([
    listSales(db, ownerId, 1000), listExpenses(db, ownerId, 1000),
    listProducts(db, ownerId), listInvoices(db, ownerId),
    db.query<{ description: string; quantity: number; lineTotalKobo: number; soldAt: string }>(
      `SELECT i.description, i.quantity, i."lineTotalKobo", s."soldAt"
       FROM seller_sale_items i JOIN seller_sales s ON s.id = i."saleId"
       WHERE s."ownerId" = ?`, [ownerId]),
  ])
  return {
    sales, expenses, products,
    items: items.map((i) => ({ ...i, quantity: Number(i.quantity), lineTotalKobo: Number(i.lineTotalKobo) })),
    debtors: invoices.filter((i) => i.math.balanceKobo > 0)
      .map((i) => ({ customerName: i.customer.name, balanceKobo: i.math.balanceKobo })),
  }
}

export interface ReceiptPhotoRow {
  id: string; ownerId: string; kind: string; refId: string | null
  fileName: string; mimeType: string; sizeBytes: number; dataUrl: string
  ocrEngine: string; createdAt: string
  status: string; draftCategory: string | null; draftDescription: string | null
  draftAmountKobo: number | null; draftMethod: string | null; reviewedAt: string | null
}
const numPhoto = <T extends { sizeBytes: number; draftAmountKobo?: number | null }>(r: T): T => ({
  ...r, sizeBytes: Number(r.sizeBytes),
  draftAmountKobo: r.draftAmountKobo === null || r.draftAmountKobo === undefined ? null : Number(r.draftAmountKobo),
})
export async function addReceiptPhoto(db: SqlDb, ownerId: string, input: {
  kind: string; refId: string | null; fileName: string; mimeType: string
  sizeBytes: number; dataUrl: string; ocrEngine: string
  status?: string; draftCategory?: string | null; draftDescription?: string | null
  draftAmountKobo?: number | null; draftMethod?: string | null
}): Promise<Omit<ReceiptPhotoRow, 'dataUrl'>> {
  const row: ReceiptPhotoRow = {
    id: randomUUID(), ownerId, kind: input.kind, refId: input.refId,
    fileName: input.fileName, mimeType: input.mimeType, sizeBytes: input.sizeBytes,
    dataUrl: input.dataUrl, ocrEngine: input.ocrEngine, createdAt: now(),
    status: input.status ?? 'approved', draftCategory: input.draftCategory ?? null,
    draftDescription: input.draftDescription ?? null,
    draftAmountKobo: input.draftAmountKobo ?? null, draftMethod: input.draftMethod ?? null,
    reviewedAt: null,
  }
  await db.query(
    `INSERT INTO seller_receipt_photos (id,"ownerId",kind,"refId","fileName","mimeType","sizeBytes","dataUrl","ocrEngine",status,"draftCategory","draftDescription","draftAmountKobo","draftMethod","reviewedAt","createdAt")
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [row.id, ownerId, row.kind, row.refId, row.fileName, row.mimeType, row.sizeBytes,
     row.dataUrl, row.ocrEngine, row.status, row.draftCategory, row.draftDescription,
     row.draftAmountKobo, row.draftMethod, row.reviewedAt, row.createdAt])
  const { dataUrl: _omit, ...meta } = row
  return meta
}
const PHOTO_META = `id,"ownerId",kind,"refId","fileName","mimeType","sizeBytes","ocrEngine",status,"draftCategory","draftDescription","draftAmountKobo","draftMethod","reviewedAt","createdAt"`
export async function listReceiptPhotos(db: SqlDb, ownerId: string, limit = 30) {
  const rows = await db.query<Omit<ReceiptPhotoRow, 'dataUrl'>>(
    `SELECT ${PHOTO_META} FROM seller_receipt_photos WHERE "ownerId" = ? ORDER BY "createdAt" DESC LIMIT ?`,
    [ownerId, limit])
  return rows.map(numPhoto)
}
/** Pending approval queue + duplicate warning (same amount+description
 *  already in expenses or pending, last 7 days — Axum-style check). */
export async function listReceiptQueue(db: SqlDb, ownerId: string) {
  const rows = await db.query<Omit<ReceiptPhotoRow, 'dataUrl'>>(
    `SELECT ${PHOTO_META} FROM seller_receipt_photos
     WHERE "ownerId" = ? AND status = 'pending' ORDER BY "createdAt" ASC LIMIT 50`, [ownerId])
  const queue = []
  for (const r of rows.map(numPhoto)) {
    let duplicateWarning = false
    if (r.draftAmountKobo && r.draftDescription) {
      const dup = await db.query<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM seller_expenses WHERE "ownerId" = ? AND "amountKobo" = ?
                   AND LOWER(description) = LOWER(?))
              + (SELECT COUNT(*) FROM seller_receipt_photos WHERE "ownerId" = ? AND id <> ?
                   AND status IN ('pending','approved') AND "draftAmountKobo" = ?
                   AND LOWER(COALESCE("draftDescription",'')) = LOWER(?)) AS n`,
        [ownerId, r.draftAmountKobo, r.draftDescription, ownerId, r.id,
         r.draftAmountKobo, r.draftDescription]).catch(() => [{ n: 0 }])
      duplicateWarning = Number(dup[0]?.n ?? 0) > 0
    }
    queue.push({ ...r, duplicateWarning })
  }
  return queue
}
export async function getReceiptPhoto(db: SqlDb, ownerId: string, id: string) {
  const rows = await db.query<ReceiptPhotoRow>(
    'SELECT * FROM seller_receipt_photos WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  return rows[0] ? numPhoto(rows[0]) : null
}
export async function deleteReceiptPhoto(db: SqlDb, ownerId: string, id: string): Promise<boolean> {
  if (!(await getReceiptPhoto(db, ownerId, id))) return false
  await db.query('DELETE FROM seller_receipt_photos WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  return true
}
/** Approve a queued receipt: creates the expense/sale once (idempotent —
 *  approving again returns the same record, never duplicates books). */
export async function approveReceipt(db: SqlDb, ownerId: string, id: string, edit?: {
  category?: string; description?: string; amountKobo?: number; method?: string
}) {
  const photo = await getReceiptPhoto(db, ownerId, id)
  if (!photo) return null
  if (photo.status === 'approved') return { photo, alreadyApproved: true }
  if (photo.status === 'rejected') throw new Error('This receipt was rejected — upload it again to record it')
  const description = (edit?.description ?? photo.draftDescription ?? '').trim()
  const amountKobo = edit?.amountKobo ?? photo.draftAmountKobo ?? 0
  if (!description || amountKobo <= 0) throw new Error('Add a description and amount before approving')
  let refId: string
  if (photo.kind === 'sale') {
    const { sale } = await recordSale(db, ownerId, {
      items: [{ description, quantity: 1, unitPriceKobo: amountKobo }],
      paidKobo: amountKobo, method: edit?.method ?? photo.draftMethod ?? 'cash',
      source: 'receipt', note: 'From receipt approval queue',
    })
    refId = sale.id
  } else {
    const expense = await addExpense(db, ownerId, {
      category: edit?.category ?? photo.draftCategory ?? 'other', description,
      amountKobo, method: edit?.method ?? photo.draftMethod ?? 'cash',
    })
    refId = expense.id
  }
  await db.query(
    `UPDATE seller_receipt_photos SET status='approved',"refId"=?,"draftDescription"=?,
     "draftAmountKobo"=?,"reviewedAt"=? WHERE id=? AND "ownerId"=?`,
    [refId, description, amountKobo, now(), id, ownerId])
  return { photo: await getReceiptPhoto(db, ownerId, id), alreadyApproved: false }
}
export async function rejectReceipt(db: SqlDb, ownerId: string, id: string) {
  const photo = await getReceiptPhoto(db, ownerId, id)
  if (!photo) return null
  if (photo.status === 'approved') throw new Error('Already approved and in your books')
  await db.query(
    `UPDATE seller_receipt_photos SET status='rejected',"reviewedAt"=? WHERE id=? AND "ownerId"=?`,
    [now(), id, ownerId])
  return getReceiptPhoto(db, ownerId, id)
}

// ---- Phase 3: proof packs, credit-readiness, pricing advisor ----
import {
  buildProofPack, creditReadiness, productMargins,
  type ProofData, type ProofPackSnapshot,
} from '../shared/proof.js'

export async function proofData(db: SqlDb, ownerId: string): Promise<ProofData> {
  const [profile, sales, expenses, products, invoices, closes] = await Promise.all([
    getProfile(db, ownerId), listSales(db, ownerId, 5000), listExpenses(db, ownerId, 5000),
    listProducts(db, ownerId), listInvoices(db, ownerId), listDayCloses(db, ownerId, 500),
  ])
  return {
    businessName: profile?.businessName ?? 'Seller',
    sales, expenses, products,
    invoices: invoices.filter((i) => !i.voidedAt).map((i) => ({
      totalKobo: i.math.totalKobo, paidKobo: i.math.paidKobo,
      balanceKobo: i.math.balanceKobo, status: i.math.status, createdAt: i.createdAt,
    })),
    dayCloses: closes,
  }
}

/** Live preview (not saved): snapshot the seller would share right now. */
export async function proofPreview(db: SqlDb, ownerId: string) {
  const data = await proofData(db, ownerId)
  const generatedAt = now()
  return {
    snapshot: buildProofPack(data, generatedAt),
    credit: creditReadiness(data, generatedAt),
    margins: productMargins(data.products),
  }
}

export interface ProofPackRow {
  id: string; ownerId: string; token: string; title: string | null
  snapshot: string; viewCount: number; revokedAt: string | null; createdAt: string
}
const packMeta = (r: ProofPackRow) => ({
  id: r.id, token: r.token, title: r.title, viewCount: Number(r.viewCount),
  revokedAt: r.revokedAt, createdAt: r.createdAt,
  generatedAt: (JSON.parse(r.snapshot) as ProofPackSnapshot).generatedAt,
})

/** Create a dated, immutable snapshot with an unguessable share token. */
export async function createProofPack(db: SqlDb, ownerId: string, title: string | null) {
  const data = await proofData(db, ownerId)
  const snapshot = buildProofPack(data, now())
  const row: ProofPackRow = {
    id: randomUUID(), ownerId, token: newToken(), title,
    snapshot: JSON.stringify(snapshot), viewCount: 0, revokedAt: null, createdAt: now(),
  }
  await db.query(
    `INSERT INTO seller_proof_packs (id,"ownerId",token,title,snapshot,"viewCount","revokedAt","createdAt")
     VALUES (?,?,?,?,?,0,NULL,?)`,
    [row.id, ownerId, row.token, row.title, row.snapshot, row.createdAt])
  return { ...packMeta(row), snapshot }
}

export async function listProofPacks(db: SqlDb, ownerId: string) {
  const rows = await db.query<ProofPackRow>(
    'SELECT * FROM seller_proof_packs WHERE "ownerId" = ? ORDER BY "createdAt" DESC LIMIT 30',
    [ownerId])
  return rows.map(packMeta)
}

/** Seller-controlled sharing: revoke kills the public link immediately. */
export async function revokeProofPack(db: SqlDb, ownerId: string, id: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    'SELECT id FROM seller_proof_packs WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  if (!rows[0]) return false
  await db.query(
    'UPDATE seller_proof_packs SET "revokedAt" = ? WHERE id = ? AND "ownerId" = ?',
    [now(), id, ownerId])
  return true
}

/** Public token view. Revoked or unknown tokens are indistinguishable (404). */
export async function getProofPackByToken(db: SqlDb, token: string) {
  if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) return null
  const rows = await db.query<ProofPackRow>(
    'SELECT * FROM seller_proof_packs WHERE token = ?', [token])
  const row = rows[0]
  if (!row || row.revokedAt) return null
  await db.query(
    'UPDATE seller_proof_packs SET "viewCount" = "viewCount" + 1 WHERE id = ?', [row.id])
    .catch(() => {})
  return {
    // ownerId/packId are for the router's KYB gate + report route only;
    // the router strips them from the public response.
    ownerId: row.ownerId, packId: row.id,
    title: row.title, createdAt: row.createdAt,
    snapshot: JSON.parse(row.snapshot) as ProofPackSnapshot,
  }
}

// ---- Feedback (public landing form + admin inbox) ----
export interface FeedbackRow {
  id: string; ownerId: string | null; name: string | null; email: string | null
  rating: number | null; category: string; message: string; status: string
  source: string; createdAt: string
}
export async function createFeedback(db: SqlDb, input: {
  ownerId: string | null; name: string | null; email: string | null
  rating: number | null; category: string; message: string
  ipHash: string | null; messageHash: string
}): Promise<FeedbackRow> {
  const row: FeedbackRow = {
    id: randomUUID(), ownerId: input.ownerId, name: input.name, email: input.email,
    rating: input.rating, category: input.category, message: input.message,
    status: 'new', source: 'landing', createdAt: now(),
  }
  await db.query(
    `INSERT INTO seller_feedback (id,"ownerId",name,email,rating,category,message,status,source,"ipHash","messageHash","createdAt")
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [row.id, row.ownerId, row.name, row.email, row.rating, row.category, row.message,
     row.status, row.source, input.ipHash, input.messageHash, row.createdAt])
  return row
}
/** Spam guard counts: recent submissions from one IP hash / identical message. */
export async function feedbackSpamCounts(db: SqlDb, ipHash: string | null, messageHash: string) {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const byIp = ipHash
    ? await db.query<{ n: number }>(
        'SELECT COUNT(*) AS n FROM seller_feedback WHERE "ipHash" = ? AND "createdAt" >= ?',
        [ipHash, since])
    : [{ n: 0 }]
  const dup = await db.query<{ n: number }>(
    'SELECT COUNT(*) AS n FROM seller_feedback WHERE "messageHash" = ? AND "createdAt" >= ?',
    [messageHash, since])
  return { byIp: Number(byIp[0]?.n ?? 0), duplicate: Number(dup[0]?.n ?? 0) }
}
export async function listFeedback(db: SqlDb, limit = 100): Promise<FeedbackRow[]> {
  const rows = await db.query<FeedbackRow>(
    `SELECT id,"ownerId",name,email,rating,category,message,status,source,"createdAt"
     FROM seller_feedback ORDER BY "createdAt" DESC LIMIT ?`, [limit])
  return rows.map((r) => ({ ...r, rating: r.rating == null ? null : Number(r.rating) }))
}

// ---- Admin dashboard (allowlisted admins only; enforced in router) ----
// Privacy: emails/business names/usage counts for the operator only.
// Never exposes passwords (none stored), bank details, tokens, or
// customer WhatsApp numbers.

export interface AdminUserRow {
  id: string; email: string; name: string | null
  businessName: string | null; language: string | null
  createdAt: string; lastSeenAt: string | null; lastActivityAt: string | null
  invoiceCount: number; saleCount: number; expenseCount: number
  productCount: number; customerCount: number; feedbackCount: number
  invoicedKobo: number; salesKobo: number
}

export interface AdminActivityRow {
  type: string; label: string; email: string | null
  businessName: string | null; amountKobo: number | null; createdAt: string
}

const countOf = async (db: SqlDb, sql: string, params: unknown[] = []) => {
  const rows = await db.query<{ n: number }>(sql, params)
  return Number(rows[0]?.n ?? 0)
}

export async function adminOverview(db: SqlDb) {
  const day = 24 * 60 * 60 * 1000
  const since = (days: number) => new Date(Date.now() - days * day).toISOString()
  const [
    userCount, businessCount, invoiceCount, saleCount, expenseCount,
    productCount, customerCount, dayCloseCount, proofPackCount,
    feedbackCount, signups7d, signups30d, active7d,
  ] = await Promise.all([
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_users'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_profiles'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_invoices'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_sales'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_expenses'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_products WHERE active = 1'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_customers'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_day_closes'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_proof_packs WHERE "revokedAt" IS NULL'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_feedback'),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_users WHERE "createdAt" >= ?', [since(7)]),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_users WHERE "createdAt" >= ?', [since(30)]),
    countOf(db, 'SELECT COUNT(*) AS n FROM seller_users WHERE "lastSeenAt" >= ?', [since(7)]),
  ])
  const sums = await db.query<{
    invoicedKobo: number; salesKobo: number; collectedKobo: number; avgRating: number | null
  }>(
    `SELECT
       (SELECT COALESCE(SUM("totalKobo"),0) FROM seller_invoices WHERE "voidedAt" IS NULL) AS "invoicedKobo",
       (SELECT COALESCE(SUM("totalKobo"),0) FROM seller_sales) AS "salesKobo",
       (SELECT COALESCE(SUM("paidKobo"),0) FROM seller_sales) AS "collectedKobo",
       (SELECT AVG(rating) FROM seller_feedback WHERE rating IS NOT NULL) AS "avgRating"`)
  const s = sums[0] ?? { invoicedKobo: 0, salesKobo: 0, collectedKobo: 0, avgRating: null }

  const usersRaw = await db.query<AdminUserRow>(
    `SELECT u.id, u.email, u.name, p."businessName", p.language,
       u."createdAt", u."lastSeenAt",
       (SELECT COUNT(*) FROM seller_invoices i WHERE i."ownerId" = u.id) AS "invoiceCount",
       (SELECT COUNT(*) FROM seller_sales x WHERE x."ownerId" = u.id) AS "saleCount",
       (SELECT COUNT(*) FROM seller_expenses x WHERE x."ownerId" = u.id) AS "expenseCount",
       (SELECT COUNT(*) FROM seller_products x WHERE x."ownerId" = u.id AND x.active = 1) AS "productCount",
       (SELECT COUNT(*) FROM seller_customers x WHERE x."ownerId" = u.id) AS "customerCount",
       (SELECT COUNT(*) FROM seller_feedback x WHERE x."ownerId" = u.id) AS "feedbackCount",
       (SELECT COALESCE(SUM("totalKobo"),0) FROM seller_invoices i WHERE i."ownerId" = u.id AND i."voidedAt" IS NULL) AS "invoicedKobo",
       (SELECT COALESCE(SUM("totalKobo"),0) FROM seller_sales x WHERE x."ownerId" = u.id) AS "salesKobo",
       (SELECT MAX(t) FROM (
          SELECT MAX("createdAt") AS t FROM seller_invoices WHERE "ownerId" = u.id
          UNION ALL SELECT MAX("createdAt") FROM seller_sales WHERE "ownerId" = u.id
          UNION ALL SELECT MAX("createdAt") FROM seller_expenses WHERE "ownerId" = u.id
          UNION ALL SELECT MAX("createdAt") FROM seller_products WHERE "ownerId" = u.id
          UNION ALL SELECT MAX("createdAt") FROM seller_day_closes WHERE "ownerId" = u.id
          UNION ALL SELECT MAX("createdAt") FROM seller_feedback WHERE "ownerId" = u.id
        ) m) AS "lastActivityAt"
     FROM seller_users u
     LEFT JOIN seller_profiles p ON p."ownerId" = u.id
     ORDER BY u."createdAt" DESC LIMIT 200`)
  const users: AdminUserRow[] = usersRaw.map((u) => ({
    ...u,
    invoiceCount: Number(u.invoiceCount), saleCount: Number(u.saleCount),
    expenseCount: Number(u.expenseCount), productCount: Number(u.productCount),
    customerCount: Number(u.customerCount), feedbackCount: Number(u.feedbackCount),
    invoicedKobo: Number(u.invoicedKobo), salesKobo: Number(u.salesKobo),
    lastActivityAt: u.lastActivityAt ?? u.lastSeenAt ?? u.createdAt,
  }))

  // CAST every NULL in this UNION: Postgres resolves an untyped NULL to
  // text, which then conflicts with the integer amountKobo branches
  // ("UNION types text and integer cannot be matched"). SQLite tolerates it.
  const activity = await db.query<AdminActivityRow>(
    `SELECT type, label, email, "businessName", "amountKobo", "createdAt" FROM (
       SELECT 'signup' AS type, 'Signed up' AS label, u.email,
         p."businessName", CAST(NULL AS INTEGER) AS "amountKobo", u."createdAt"
         FROM seller_users u LEFT JOIN seller_profiles p ON p."ownerId" = u.id
       UNION ALL
       SELECT 'business', 'Set up business profile', u.email, p."businessName", CAST(NULL AS INTEGER), p."createdAt"
         FROM seller_profiles p JOIN seller_users u ON u.id = p."ownerId"
       UNION ALL
       SELECT 'invoice', 'Created invoice ' || i.number, u.email, p."businessName",
         i."totalKobo", i."createdAt"
         FROM seller_invoices i JOIN seller_users u ON u.id = i."ownerId"
         LEFT JOIN seller_profiles p ON p."ownerId" = u.id
       UNION ALL
       SELECT 'sale', 'Recorded a sale', u.email, p."businessName", x."totalKobo", x."createdAt"
         FROM seller_sales x JOIN seller_users u ON u.id = x."ownerId"
         LEFT JOIN seller_profiles p ON p."ownerId" = u.id
         WHERE x.source = 'manual'
       UNION ALL
       SELECT 'expense', 'Recorded an expense', u.email, p."businessName", x."amountKobo", x."createdAt"
         FROM seller_expenses x JOIN seller_users u ON u.id = x."ownerId"
         LEFT JOIN seller_profiles p ON p."ownerId" = u.id
       UNION ALL
       SELECT 'feedback', 'Sent feedback (' || f.category || ')', f.email, CAST(NULL AS TEXT), CAST(NULL AS INTEGER), f."createdAt"
         FROM seller_feedback f
       UNION ALL
       SELECT 'proof', 'Created a proof pack', u.email, p."businessName", CAST(NULL AS INTEGER), x."createdAt"
         FROM seller_proof_packs x JOIN seller_users u ON u.id = x."ownerId"
         LEFT JOIN seller_profiles p ON p."ownerId" = u.id
     ) a ORDER BY "createdAt" DESC LIMIT 30`)

  return {
    generatedAt: now(),
    totals: {
      users: userCount, businesses: businessCount, signups7d, signups30d,
      activeUsers7d: active7d,
      invoices: invoiceCount, invoicedKobo: Number(s.invoicedKobo),
      sales: saleCount, salesKobo: Number(s.salesKobo),
      collectedKobo: Number(s.collectedKobo),
      booksEntries: saleCount + expenseCount + dayCloseCount,
      expenses: expenseCount, products: productCount, customers: customerCount,
      dayCloses: dayCloseCount, proofPacks: proofPackCount,
      feedback: feedbackCount,
      averageRating: s.avgRating == null ? null : Math.round(Number(s.avgRating) * 10) / 10,
    },
    users,
    activity: activity.map((a) => ({
      ...a, amountKobo: a.amountKobo == null ? null : Number(a.amountKobo),
    })),
  }
}

// ---- Admin roles (DB-backed; one seeded super-admin) ----
// seller_admins is seeded in db.ts with biznaajih@gmail.com as the only
// super_admin. Only the super-admin may grant/revoke 'admin'; the
// super-admin row itself can never be revoked through the API. Every
// grant/revoke is written to seller_admin_audit.

export const SUPER_ADMIN_EMAIL = 'biznaajih@gmail.com'
export type AdminRole = 'super_admin' | 'admin'

export interface AdminRow {
  email: string; role: AdminRole; grantedBy: string | null
  createdAt: string; updatedAt: string
}
export interface AdminAuditRow {
  id: string; actorEmail: string; targetEmail: string
  action: 'grant' | 'revoke'; createdAt: string
}

export const normaliseEmail = (email: string) => email.trim().toLowerCase()

export async function getAdminRole(db: SqlDb, email: string): Promise<AdminRole | null> {
  const rows = await db.query<{ role: AdminRole }>(
    'SELECT role FROM seller_admins WHERE email = ?', [normaliseEmail(email)])
  return rows[0]?.role ?? null
}

export async function listAdmins(db: SqlDb): Promise<AdminRow[]> {
  return db.query<AdminRow>(
    `SELECT email, role, "grantedBy", "createdAt", "updatedAt" FROM seller_admins
     ORDER BY CASE role WHEN 'super_admin' THEN 0 ELSE 1 END, email ASC`)
}

export async function listAdminAudit(db: SqlDb, limit = 50): Promise<AdminAuditRow[]> {
  return db.query<AdminAuditRow>(
    `SELECT id, "actorEmail", "targetEmail", action, "createdAt"
     FROM seller_admin_audit ORDER BY "createdAt" DESC LIMIT ?`, [limit])
}

async function logAdminAudit(db: SqlDb, actorEmail: string, targetEmail: string,
  action: 'grant' | 'revoke') {
  await db.query(
    `INSERT INTO seller_admin_audit (id, "actorEmail", "targetEmail", action, "createdAt")
     VALUES (?,?,?,?,?)`,
    [randomUUID(), normaliseEmail(actorEmail), normaliseEmail(targetEmail), action, now()])
}

/** Grant 'admin'. Returns the row, or 'already' if the email already holds
 *  a role (no duplicate audit entry). Caller enforces super-admin-only. */
export async function grantAdmin(db: SqlDb, actorEmail: string, targetEmail: string)
  : Promise<{ admin: AdminRow; already: boolean }> {
  const email = normaliseEmail(targetEmail)
  const existing = await db.query<AdminRow>(
    `SELECT email, role, "grantedBy", "createdAt", "updatedAt"
     FROM seller_admins WHERE email = ?`, [email])
  if (existing[0]) return { admin: existing[0], already: true }
  const row: AdminRow = {
    email, role: 'admin', grantedBy: normaliseEmail(actorEmail),
    createdAt: now(), updatedAt: now(),
  }
  await db.query(
    `INSERT INTO seller_admins (email, role, "grantedBy", "createdAt", "updatedAt")
     VALUES (?,?,?,?,?)`,
    [row.email, row.role, row.grantedBy, row.createdAt, row.updatedAt])
  await logAdminAudit(db, actorEmail, email, 'grant')
  return { admin: row, already: false }
}

/** Revoke 'admin'. Refuses the super-admin; false when no such admin. */
export async function revokeAdmin(db: SqlDb, actorEmail: string, targetEmail: string)
  : Promise<boolean> {
  const email = normaliseEmail(targetEmail)
  const role = await getAdminRole(db, email)
  if (!role || role === 'super_admin') return false
  await db.query('DELETE FROM seller_admins WHERE email = ?', [email])
  await logAdminAudit(db, actorEmail, email, 'revoke')
  return true
}

// ---- P0 trust pass: audit log, invoice void / discount edit, export, delete ----

export async function logAudit(db: SqlDb, ownerId: string | null, action: string,
  entity: string | null, entityId: string | null, detail: Record<string, unknown> = {}) {
  await db.query(
    'INSERT INTO seller_audit_log (id,"ownerId",action,entity,"entityId",detail,"createdAt") VALUES (?,?,?,?,?,?,?)',
    [randomUUID(), ownerId, action, entity, entityId, JSON.stringify(detail), now()],
  ).catch(() => {}) // audit must never break the seller action
}

/** Void (cancel) an unpaid invoice: balance becomes ₦0, public page shows
 *  cancelled, linked books sale is removed and stock restored. Invoices
 *  with payments cannot be voided (money already moved — refund first,
 *  outside Biyani, since Biyani never holds funds). */
export async function voidInvoice(db: SqlDb, ownerId: string, id: string, reason: string) {
  const inv = await getInvoiceForOwner(db, ownerId, id)
  if (!inv) return { error: 'not_found' as const }
  if (inv.voidedAt) return { error: 'already_void' as const }
  if (inv.payments.length > 0 || inv.math.paidKobo > 0) return { error: 'has_payments' as const }
  await db.query(
    'UPDATE seller_invoices SET "voidedAt" = ?, "voidReason" = ?, "updatedAt" = ? WHERE id = ? AND "ownerId" = ?',
    [now(), reason, now(), id, ownerId])
  // Reverse the books entry created with the invoice + restore stock.
  const sales = await db.query<{ id: string }>(
    'SELECT id FROM seller_sales WHERE "invoiceId" = ? AND "ownerId" = ?', [id, ownerId])
  for (const sale of sales) {
    const items = await db.query<{ productId: string | null; quantity: number }>(
      'SELECT "productId", quantity FROM seller_sale_items WHERE "saleId" = ?', [sale.id])
    for (const item of items) {
      if (item.productId)
        await adjustStock(db, ownerId, item.productId, Number(item.quantity), 'void_invoice', sale.id)
          .catch(() => {})
    }
    await db.query('DELETE FROM seller_sale_items WHERE "saleId" = ?', [sale.id])
    await db.query('DELETE FROM seller_sales WHERE id = ? AND "ownerId" = ?', [sale.id, ownerId])
  }
  await logAudit(db, ownerId, 'invoice.void', 'invoice', id, { number: inv.number, reason })
  return { invoice: await getInvoiceForOwner(db, ownerId, id) }
}

/** Edit the discount after creation. New payable total must stay above ₦0
 *  and may not drop below what the customer already paid. Books sale total
 *  is kept in step. */
export async function updateInvoiceDiscount(db: SqlDb, ownerId: string, id: string,
  discountKobo: number) {
  const inv = await getInvoiceForOwner(db, ownerId, id)
  if (!inv) return { error: 'not_found' as const }
  if (inv.voidedAt) return { error: 'void' as const }
  const subtotalKobo = inv.math.subtotalKobo
  const totalKobo = subtotalKobo - discountKobo
  if (discountKobo < 0 || totalKobo <= 0) return { error: 'invalid' as const }
  if (totalKobo < inv.math.paidKobo) return { error: 'below_paid' as const }
  await db.query(
    'UPDATE seller_invoices SET "discountKobo" = ?, "totalKobo" = ?, "updatedAt" = ? WHERE id = ? AND "ownerId" = ?',
    [discountKobo, totalKobo, now(), id, ownerId])
  await db.query(
    'UPDATE seller_sales SET "totalKobo" = ? WHERE "invoiceId" = ? AND "ownerId" = ?',
    [totalKobo, id, ownerId]).catch(() => {})
  await logAudit(db, ownerId, 'invoice.discount_edit', 'invoice', id,
    { number: inv.number, fromKobo: inv.math.discountKobo, toKobo: discountKobo })
  return { invoice: await getInvoiceForOwner(db, ownerId, id) }
}

/** Full export of the seller's own data (NDPA portability). Public share
 *  tokens and receipt-photo image data are excluded on purpose. */
export async function exportAccountData(db: SqlDb, ownerId: string, email: string) {
  const [profile, customers, invoices, products, sales, expenses, closes, photos, packs, feedback] =
    await Promise.all([
      getProfile(db, ownerId), listCustomers(db, ownerId), listInvoices(db, ownerId),
      listProducts(db, ownerId), listSales(db, ownerId, 100000),
      listExpenses(db, ownerId, 100000), listDayCloses(db, ownerId, 10000),
      listReceiptPhotos(db, ownerId, 10000), listProofPacks(db, ownerId),
      db.query('SELECT category, rating, message, status, "createdAt" FROM seller_feedback WHERE "ownerId" = ? ORDER BY "createdAt" DESC', [ownerId]),
    ])
  const saleItems = await db.query(
    `SELECT i.* FROM seller_sale_items i JOIN seller_sales s ON s.id = i."saleId"
     WHERE s."ownerId" = ?`, [ownerId])
  await logAudit(db, ownerId, 'account.export', 'account', ownerId, {})
  const verification = await getVerification(db, ownerId).catch(() => null)
  return {
    exportedAt: now(), app: 'biyani', accountEmail: email,
    note: 'Money in kobo (₦1 = 100 kobo). Receipt photo images, verification document images and public share tokens are not included.',
    profile, customers, products, sales, saleItems, expenses,
    // KYB status metadata only — document images stay admin-private.
    verification: verification ? verificationView(verification) : verificationView(null),
    dayCloses: closes, receiptPhotoMetadata: photos,
    proofPacks: packs.map(({ token: _t, ...rest }) => rest),
    feedback,
    invoices: invoices.map((inv) => {
      const { publicToken: _p, receiptToken: _r, ...rest } = inv
      return rest
    }),
  }
}

/** Delete the seller account and all their business data. FK cascades
 *  remove profile/customers/invoices/payments/books/photos/proof packs;
 *  stock moves + own feedback have no cascade, so clear them first.
 *  Caller blocks admin accounts and verifies the confirmation email. */
export async function deleteAccount(db: SqlDb, ownerId: string) {
  await db.query('DELETE FROM seller_stock_moves WHERE "ownerId" = ?', [ownerId]).catch(() => {})
  await db.query('DELETE FROM seller_feedback WHERE "ownerId" = ?', [ownerId]).catch(() => {})
  await db.query('DELETE FROM seller_users WHERE id = ?', [ownerId])
  await logAudit(db, null, 'account.delete', 'account', null, {})
}

// ---- KYB verification gate (admin-verified trust badge) ----
// Model: signup + private books/stock/draft invoices stay open. Public
// money-facing sharing (public invoice/receipt/proof links, payment
// details, reminders carrying links) requires status 'verified'.
// Documents live DB-private and are only ever returned to admins.

export type VerificationStatus =
  | 'unverified' | 'pending' | 'verified' | 'rejected' | 'frozen'

export interface VerificationRow {
  id: string; ownerId: string; status: VerificationStatus
  previousStatus: string | null
  ownerFullName: string | null; phone: string | null
  businessName: string | null; address: string | null; category: string | null
  bankAccountName: string | null; evidenceType: string | null
  reviewNote: string | null; reviewedBy: string | null
  submittedAt: string | null; reviewedAt: string | null
  consentAt: string | null; consentVersion: string | null
  decidedAt: string | null; documentsDeletedAt: string | null
  documentKinds: string | null
  legalHoldAt: string | null; legalHoldReason: string | null
  frozenAt: string | null; frozenReason: string | null
  createdAt: string; updatedAt: string
}

export interface VerificationDocumentMeta {
  id: string; kind: string; fileName: string; mimeType: string
  sizeBytes: number; createdAt: string
}

/** Seller-safe view: status + what to do next, never document data. */
export function verificationView(row: VerificationRow | null) {
  const status: VerificationStatus = row?.status ?? 'unverified'
  return {
    status,
    verified: status === 'verified',
    canSharePublicly: status === 'verified',
    ownerFullName: row?.ownerFullName ?? null,
    phone: row?.phone ?? null,
    businessName: row?.businessName ?? null,
    address: row?.address ?? null,
    category: row?.category ?? null,
    bankAccountName: row?.bankAccountName ?? null,
    evidenceType: row?.evidenceType ?? null,
    reviewNote: row?.reviewNote ?? null,
    submittedAt: row?.submittedAt ?? null,
    reviewedAt: row?.reviewedAt ?? null,
    consentAt: row?.consentAt ?? null,
    consentVersion: row?.consentVersion ?? null,
    decidedAt: row?.decidedAt ?? null,
    documentsDeletedAt: row?.documentsDeletedAt ?? null,
    documentKinds: row?.documentKinds
      ? row.documentKinds.split(',').filter(Boolean) : [],
    documentsRetainedUntil: documentsRetainedUntil(row),
    legalHold: Boolean(row?.legalHoldAt),
    frozenReason: status === 'frozen' ? row?.frozenReason ?? null : null,
  }
}

export const KYB_CONSENT_VERSION = 'kyb-consent-2026-12-24-v1'
export const KYB_DOCUMENT_RETENTION_DAYS = 30

/** Date document images become purge-eligible: final decision + 30 days.
 *  Null while pending / awaiting clearer documents / no final decision. */
export function documentsRetainedUntil(row: VerificationRow | null): string | null {
  if (!row?.decidedAt || row.documentsDeletedAt) return null
  if (row.status !== 'verified' && row.status !== 'rejected') return null
  const d = new Date(row.decidedAt)
  if (Number.isNaN(d.getTime())) return null
  return new Date(d.getTime() + KYB_DOCUMENT_RETENTION_DAYS * 86400_000).toISOString()
}

export async function getVerification(db: SqlDb, ownerId: string)
  : Promise<VerificationRow | null> {
  const rows = await db.query<VerificationRow>(
    'SELECT * FROM seller_verifications WHERE "ownerId" = ?', [ownerId])
  return rows[0] ?? null
}

export async function verificationStatus(db: SqlDb, ownerId: string)
  : Promise<VerificationStatus> {
  return (await getVerification(db, ownerId))?.status ?? 'unverified'
}

export async function isVerifiedSeller(db: SqlDb, ownerId: string): Promise<boolean> {
  return (await verificationStatus(db, ownerId)) === 'verified'
}

export interface VerificationApplicationInput {
  ownerFullName: string; phone: string; businessName: string
  address: string; category: string; bankAccountName: string
  evidenceType: 'cac' | 'alternative'
  consent: true
  documents: { kind: string; fileName: string; mimeType: string;
    sizeBytes: number; dataUrl: string }[]
}

/** Submit / resubmit. Blocked while verified or frozen (router enforces);
 *  replaces previous documents so stale ID copies are not kept. */
export async function submitVerification(db: SqlDb, ownerId: string,
  input: VerificationApplicationInput): Promise<VerificationRow> {
  const existing = await getVerification(db, ownerId)
  const ts = now()
  let id = existing?.id
  if (existing) {
    await db.query(
      `UPDATE seller_verifications SET status = 'pending', "previousStatus" = NULL,
       "ownerFullName" = ?, phone = ?, "businessName" = ?, address = ?,
       category = ?, "bankAccountName" = ?, "evidenceType" = ?,
       "reviewNote" = NULL, "reviewedBy" = NULL, "submittedAt" = ?,
       "reviewedAt" = NULL, "consentAt" = ?, "consentVersion" = ?,
       "decidedAt" = NULL, "documentsDeletedAt" = NULL, "documentKinds" = ?,
       "updatedAt" = ? WHERE id = ?`,
      [input.ownerFullName, input.phone, input.businessName, input.address,
       input.category, input.bankAccountName, input.evidenceType, ts, ts,
       KYB_CONSENT_VERSION, input.documents.map((d) => d.kind).join(','), ts, id])
    await db.query(
      'DELETE FROM seller_verification_documents WHERE "verificationId" = ?', [id])
  } else {
    id = randomUUID()
    await db.query(
      `INSERT INTO seller_verifications (id, "ownerId", status,
       "ownerFullName", phone, "businessName", address, category,
       "bankAccountName", "evidenceType", "submittedAt", "consentAt",
       "consentVersion", "documentKinds", "createdAt", "updatedAt")
       VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, ownerId, input.ownerFullName, input.phone, input.businessName,
       input.address, input.category, input.bankAccountName,
       input.evidenceType, ts, ts, KYB_CONSENT_VERSION,
       input.documents.map((d) => d.kind).join(','), ts, ts])
  }
  const verificationId = id as string
  for (const doc of input.documents) {
    await db.query(
      `INSERT INTO seller_verification_documents
       (id, "verificationId", "ownerId", kind, "fileName", "mimeType",
        "sizeBytes", "dataUrl", "createdAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), verificationId, ownerId, doc.kind, doc.fileName, doc.mimeType,
       doc.sizeBytes, doc.dataUrl, ts])
  }
  await logAudit(db, ownerId, 'kyb.submit', 'verification', verificationId,
    { evidenceType: input.evidenceType, documents: input.documents.map((d) => d.kind),
      consentVersion: KYB_CONSENT_VERSION })
  return (await getVerification(db, ownerId))!
}

export async function listVerificationDocuments(db: SqlDb, ownerId: string)
  : Promise<VerificationDocumentMeta[]> {
  const rows = await db.query<VerificationDocumentMeta>(
    `SELECT id, kind, "fileName", "mimeType", "sizeBytes", "createdAt"
     FROM seller_verification_documents WHERE "ownerId" = ?
     ORDER BY "createdAt" ASC`, [ownerId])
  return rows.map((r) => ({ ...r, sizeBytes: Number(r.sizeBytes) }))
}

/** Document bytes — ADMIN ONLY. Router must check admin role first. */
export async function getVerificationDocumentAdmin(db: SqlDb, documentId: string) {
  const rows = await db.query<VerificationDocumentMeta & {
    dataUrl: string; ownerId: string
  }>(
    `SELECT id, "ownerId", kind, "fileName", "mimeType", "sizeBytes",
     "dataUrl", "createdAt" FROM seller_verification_documents WHERE id = ?`,
    [documentId])
  return rows[0] ? { ...rows[0], sizeBytes: Number(rows[0].sizeBytes) } : null
}

export interface AdminVerificationRow extends VerificationRow {
  email: string; profileBusinessName: string | null
  documents: VerificationDocumentMeta[]; reportCount: number
}

/** Admin queue: pending first, then frozen/rejected/verified/unverified. */
export async function listVerificationsAdmin(db: SqlDb): Promise<AdminVerificationRow[]> {
  const rows = await db.query<VerificationRow & {
    email: string; profileBusinessName: string | null
  }>(
    `SELECT v.*, u.email AS email, p."businessName" AS "profileBusinessName"
     FROM seller_verifications v
     JOIN seller_users u ON u.id = v."ownerId"
     LEFT JOIN seller_profiles p ON p."ownerId" = v."ownerId"
     ORDER BY CASE v.status WHEN 'pending' THEN 0 WHEN 'frozen' THEN 1
       WHEN 'rejected' THEN 2 WHEN 'verified' THEN 3 ELSE 4 END,
       v."submittedAt" ASC, v."updatedAt" DESC
     LIMIT 200`)
  const out: AdminVerificationRow[] = []
  for (const r of rows) {
    const [documents, reports] = await Promise.all([
      listVerificationDocuments(db, r.ownerId),
      db.query<{ n: number }>(
        'SELECT COUNT(*) AS n FROM seller_business_reports WHERE "ownerId" = ?',
        [r.ownerId]),
    ])
    out.push({ ...r, documents, reportCount: Number(reports[0]?.n ?? 0) })
  }
  return out
}

export async function reviewVerification(db: SqlDb, actorEmail: string,
  ownerId: string, decision: 'approve' | 'reject' | 'request_documents',
  note: string | null): Promise<VerificationRow | null> {
  const row = await getVerification(db, ownerId)
  if (!row || row.status === 'frozen') return null
  const status: VerificationStatus = decision === 'approve' ? 'verified' : 'rejected'
  const ts = now()
  // Only approve/reject are final decisions starting the 30-day document
  // retention clock. request_documents keeps documents until the seller
  // resubmits or a final decision is made.
  const decidedAt = decision === 'request_documents' ? null : ts
  await db.query(
    `UPDATE seller_verifications SET status = ?, "reviewNote" = ?,
     "reviewedBy" = ?, "reviewedAt" = ?, "decidedAt" = ?,
     "documentsDeletedAt" = NULL, "updatedAt" = ? WHERE id = ?`,
    [status, note, normaliseEmail(actorEmail), ts, decidedAt, ts, row.id])
  await logAudit(db, ownerId, `kyb.${decision}`, 'verification', row.id,
    { actorEmail: normaliseEmail(actorEmail), note })
  return getVerification(db, ownerId)
}

/** Freeze any seller (even one who never applied — e.g. from a report).
 *  Public links stop exposing payment details immediately. */
export async function freezeSeller(db: SqlDb, actorEmail: string,
  ownerId: string, reason: string): Promise<VerificationRow | null> {
  const user = await db.query<{ id: string }>(
    'SELECT id FROM seller_users WHERE id = ?', [ownerId])
  if (!user[0]) return null
  const existing = await getVerification(db, ownerId)
  const ts = now()
  if (existing) {
    if (existing.status !== 'frozen') {
      await db.query(
        `UPDATE seller_verifications SET "previousStatus" = status,
         status = 'frozen', "frozenAt" = ?, "frozenReason" = ?,
         "legalHoldAt" = ?, "legalHoldReason" = ?,
         "updatedAt" = ? WHERE id = ?`,
        [ts, reason, ts, `Frozen: ${reason}`, ts, existing.id])
    }
  } else {
    await db.query(
      `INSERT INTO seller_verifications (id, "ownerId", status,
       "previousStatus", "frozenAt", "frozenReason", "legalHoldAt",
       "legalHoldReason", "createdAt", "updatedAt")
       VALUES (?, ?, 'frozen', 'unverified', ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), ownerId, ts, reason, ts, `Frozen: ${reason}`, ts, ts])
  }
  await logAudit(db, ownerId, 'kyb.freeze', 'verification', existing?.id ?? null,
    { actorEmail: normaliseEmail(actorEmail), reason })
  return getVerification(db, ownerId)
}

export async function unfreezeSeller(db: SqlDb, actorEmail: string,
  ownerId: string): Promise<VerificationRow | null> {
  const row = await getVerification(db, ownerId)
  if (!row || row.status !== 'frozen') return null
  const restore = (row.previousStatus ?? 'unverified') as VerificationStatus
  const ts = now()
  // Retention clock restarts at unfreeze for final states, so documents
  // are kept through investigation + 30 days after resolution.
  const decidedAt = (restore === 'verified' || restore === 'rejected') && row.decidedAt
    ? ts : row.decidedAt
  await db.query(
    `UPDATE seller_verifications SET status = ?, "previousStatus" = NULL,
     "frozenAt" = NULL, "frozenReason" = NULL, "legalHoldAt" = NULL,
     "legalHoldReason" = NULL, "decidedAt" = ?, "updatedAt" = ? WHERE id = ?`,
    [restore, decidedAt, ts, row.id])
  await logAudit(db, ownerId, 'kyb.unfreeze', 'verification', row.id,
    { actorEmail: normaliseEmail(actorEmail), restoredTo: restore })
  return getVerification(db, ownerId)
}

// ---- Public "Report this business" ----

export interface BusinessReportRow {
  id: string; ownerId: string; invoiceId: string | null; source: string
  category: string; message: string; reporterContact: string | null
  status: string; createdAt: string
  email?: string; businessName?: string | null; verificationStatus?: string
}

export async function createBusinessReport(db: SqlDb, input: {
  ownerId: string; invoiceId: string | null; source: string
  category: string; message: string; reporterContact: string | null
  ipHash: string | null
}): Promise<BusinessReportRow> {
  const row: BusinessReportRow = {
    id: randomUUID(), ownerId: input.ownerId, invoiceId: input.invoiceId,
    source: input.source, category: input.category, message: input.message,
    reporterContact: input.reporterContact, status: 'new', createdAt: now(),
  }
  await db.query(
    `INSERT INTO seller_business_reports (id, "ownerId", "invoiceId", source,
     category, message, "reporterContact", status, "ipHash", "createdAt")
     VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
    [row.id, row.ownerId, row.invoiceId, row.source, row.category,
     row.message, row.reporterContact, input.ipHash, row.createdAt])
  await logAudit(db, input.ownerId, 'kyb.report', 'business_report', row.id,
    { source: input.source, category: input.category })
  return row
}

export async function businessReportSpamCounts(db: SqlDb,
  ipHash: string | null, ownerId: string) {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const byIp = ipHash
    ? await db.query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM seller_business_reports
         WHERE "ipHash" = ? AND "createdAt" >= ?`, [ipHash, since])
    : [{ n: 0 }]
  const bySeller = ipHash
    ? await db.query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM seller_business_reports
         WHERE "ipHash" = ? AND "ownerId" = ? AND "createdAt" >= ?`,
        [ipHash, ownerId, since])
    : [{ n: 0 }]
  return { byIp: Number(byIp[0]?.n ?? 0), bySeller: Number(bySeller[0]?.n ?? 0) }
}

/** Admin-only: reporter contact is visible here, never publicly. */
export async function listBusinessReportsAdmin(db: SqlDb, limit = 100)
  : Promise<BusinessReportRow[]> {
  return db.query<BusinessReportRow>(
    `SELECT r.id, r."ownerId", r."invoiceId", r.source, r.category, r.message,
     r."reporterContact", r.status, r."createdAt", u.email AS email,
     p."businessName" AS "businessName",
     COALESCE(v.status, 'unverified') AS "verificationStatus"
     FROM seller_business_reports r
     JOIN seller_users u ON u.id = r."ownerId"
     LEFT JOIN seller_profiles p ON p."ownerId" = r."ownerId"
     LEFT JOIN seller_verifications v ON v."ownerId" = r."ownerId"
     ORDER BY r."createdAt" DESC LIMIT ?`, [limit])
}

export async function reviewBusinessReport(db: SqlDb, actorEmail: string,
  reportId: string): Promise<boolean> {
  const rows = await db.query<{ id: string; ownerId: string }>(
    'SELECT id, "ownerId" FROM seller_business_reports WHERE id = ?', [reportId])
  if (!rows[0]) return false
  const ts = now()
  await db.query(
    `UPDATE seller_business_reports SET status = 'reviewed',
     "reviewedBy" = ?, "reviewedAt" = ? WHERE id = ?`,
    [normaliseEmail(actorEmail), ts, reportId])
  // If that was the last open report and seller is not frozen, restart
  // the 30-day retention clock from resolution.
  const open = await db.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM seller_business_reports
     WHERE "ownerId" = ? AND status = 'new'`, [rows[0].ownerId])
  if (Number(open[0]?.n ?? 0) === 0) {
    await db.query(
      `UPDATE seller_verifications SET "decidedAt" = ?, "updatedAt" = ?
       WHERE "ownerId" = ? AND status IN ('verified', 'rejected')
         AND "decidedAt" IS NOT NULL AND "documentsDeletedAt" IS NULL`,
      [ts, ts, rows[0].ownerId])
  }
  await logAudit(db, rows[0].ownerId, 'kyb.report_reviewed', 'business_report',
    reportId, { actorEmail: normaliseEmail(actorEmail) })
  return true
}

export async function listKybAudit(db: SqlDb, limit = 50) {
  return db.query<{ id: string; ownerId: string | null; action: string;
    detail: string | null; createdAt: string }>(
    `SELECT id, "ownerId", action, detail, "createdAt" FROM seller_audit_log
     WHERE action LIKE 'kyb.%' ORDER BY "createdAt" DESC LIMIT ?`, [limit])
}

/**
 * Auto-delete KYB document images 30 days after a FINAL decision
 * (approve/reject). Metadata is kept: status, dates, reviewer, document
 * kinds, consent record, reason and audit log. Never purges pending /
 * request-clearer-documents (decidedAt NULL), frozen/legal-hold sellers,
 * or sellers with an open ('new') business report. Idempotent.
 * Called opportunistically on admin/seller KYB API access and via
 * scripts/purge-kyb-documents.ts (scheduled-friendly, same API function).
 */
export async function purgeExpiredVerificationDocuments(
  db: SqlDb, at: Date = new Date(),
): Promise<{ verifications: number; documents: number }> {
  const cutoff = new Date(
    at.getTime() - KYB_DOCUMENT_RETENTION_DAYS * 86400_000).toISOString()
  const candidates = await db.query<VerificationRow>(
    `SELECT * FROM seller_verifications
     WHERE status IN ('verified', 'rejected')
       AND "decidedAt" IS NOT NULL AND "decidedAt" <= ?
       AND "documentsDeletedAt" IS NULL AND "legalHoldAt" IS NULL
     ORDER BY "decidedAt" ASC LIMIT 200`, [cutoff])
  let verifications = 0
  let documents = 0
  for (const row of candidates) {
    const open = await db.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM seller_business_reports
       WHERE "ownerId" = ? AND status = 'new'`, [row.ownerId])
    if (Number(open[0]?.n ?? 0) > 0) continue // investigation hold
    const docs = await listVerificationDocuments(db, row.ownerId)
    if (docs.length === 0) {
      await db.query(
        `UPDATE seller_verifications SET "documentsDeletedAt" = ?,
         "updatedAt" = ? WHERE id = ? AND "documentsDeletedAt" IS NULL`,
        [at.toISOString(), at.toISOString(), row.id])
      continue
    }
    const kinds = docs.map((d) => d.kind).join(',')
    await db.query(
      'DELETE FROM seller_verification_documents WHERE "verificationId" = ?',
      [row.id])
    await db.query(
      `UPDATE seller_verifications SET "documentsDeletedAt" = ?,
       "documentKinds" = ?, "updatedAt" = ? WHERE id = ?`,
      [at.toISOString(), kinds, at.toISOString(), row.id])
    await logAudit(db, row.ownerId, 'kyb.documents_purged', 'verification',
      row.id, { documents: docs.length, kinds: docs.map((d) => d.kind),
        decidedAt: row.decidedAt, retentionDays: KYB_DOCUMENT_RETENTION_DAYS })
    verifications += 1
    documents += docs.length
  }
  return { verifications, documents }
}

/** Verified sellers who change business name or where customers pay must
 *  be re-reviewed before public sharing resumes (stops badge-then-swap). */
export async function requireReverification(db: SqlDb, ownerId: string,
  reason: string): Promise<boolean> {
  const row = await getVerification(db, ownerId)
  if (!row || row.status !== 'verified') return false
  await db.query(
    `UPDATE seller_verifications SET status = 'pending',
     "reviewNote" = ?, "submittedAt" = ?, "decidedAt" = NULL,
     "updatedAt" = ? WHERE id = ?`,
    [reason, now(), now(), row.id])
  await logAudit(db, ownerId, 'kyb.reverification_required', 'verification',
    row.id, { reason })
  return true
}
