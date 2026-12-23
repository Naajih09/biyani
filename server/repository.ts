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
  customerName: string | null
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
    dueDate: input.dueDate,
    note: input.note,
    publicToken: newToken(),
    receiptToken: newToken(),
    createdAt: now(),
    updatedAt: now(),
  }
  await db.query(
    `INSERT INTO seller_invoices (id, "ownerId", "customerId", "customerName", number, "totalKobo", "dueDate",
     note, "publicToken", "receiptToken", "createdAt", "updatedAt")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id, ownerId, row.customerId, row.customerName, row.number, row.totalKobo, row.dueDate, row.note,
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
  return { ...invoice, totalKobo: Number(invoice.totalKobo), customer: { ...customers[0], name: invoice.customerName ?? customers[0]?.name }, items, payments, math }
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

// ---- Phase 1 books: products, sales ledger, expenses ----
import { summarisePeriod, weekRange, isLowStock, stockValueKobo } from '../shared/ledger.js'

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
export async function booksSummary(db: SqlDb, ownerId: string) {
  const [sales, expenses, products] = await Promise.all([
    listSales(db, ownerId, 1000), listExpenses(db, ownerId, 1000), listProducts(db, ownerId),
  ])
  const t = today(); const week = weekRange(t); const month = t.slice(0, 7)
  return {
    today: summarisePeriod(sales, expenses, t, t),
    week: summarisePeriod(sales, expenses, week.from, week.to),
    month: summarisePeriod(sales, expenses, `${month}-01`, `${month}-31`),
    lowStock: products.filter((p) => isLowStock(p.stockQty, p.lowStockThreshold)),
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
    listSales(db, ownerId, 1000), listExpenses(db, ownerId, 1000),
  ])
  const daySales = sales.filter((s) => s.soldAt.slice(0, 10) === date)
  return {
    date,
    recordedSalesKobo: daySales.reduce((a, s) => a + s.totalKobo, 0),
    recordedCollectedKobo: daySales.reduce((a, s) => a + s.paidKobo, 0),
    expensesKobo: expenses.filter((e) => e.spentAt.slice(0, 10) === date)
      .reduce((a, e) => a + e.amountKobo, 0),
    saleCount: daySales.length,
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
}
export async function addReceiptPhoto(db: SqlDb, ownerId: string, input: {
  kind: string; refId: string | null; fileName: string; mimeType: string
  sizeBytes: number; dataUrl: string; ocrEngine: string
}): Promise<Omit<ReceiptPhotoRow, 'dataUrl'>> {
  const row: ReceiptPhotoRow = { id: randomUUID(), ownerId, ...input, createdAt: now() }
  await db.query(
    `INSERT INTO seller_receipt_photos (id,"ownerId",kind,"refId","fileName","mimeType","sizeBytes","dataUrl","ocrEngine","createdAt")
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [row.id, ownerId, row.kind, row.refId, row.fileName, row.mimeType, row.sizeBytes,
     row.dataUrl, row.ocrEngine, row.createdAt])
  const { dataUrl: _omit, ...meta } = row
  return meta
}
export async function listReceiptPhotos(db: SqlDb, ownerId: string, limit = 30) {
  const rows = await db.query<Omit<ReceiptPhotoRow, 'dataUrl'>>(
    `SELECT id,"ownerId",kind,"refId","fileName","mimeType","sizeBytes","ocrEngine","createdAt"
     FROM seller_receipt_photos WHERE "ownerId" = ? ORDER BY "createdAt" DESC LIMIT ?`,
    [ownerId, limit])
  return rows.map((r) => ({ ...r, sizeBytes: Number(r.sizeBytes) }))
}
export async function getReceiptPhoto(db: SqlDb, ownerId: string, id: string) {
  const rows = await db.query<ReceiptPhotoRow>(
    'SELECT * FROM seller_receipt_photos WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  return rows[0] ? { ...rows[0], sizeBytes: Number(rows[0].sizeBytes) } : null
}
export async function deleteReceiptPhoto(db: SqlDb, ownerId: string, id: string): Promise<boolean> {
  if (!(await getReceiptPhoto(db, ownerId, id))) return false
  await db.query('DELETE FROM seller_receipt_photos WHERE id = ? AND "ownerId" = ?', [id, ownerId])
  return true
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
    invoices: invoices.map((i) => ({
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
