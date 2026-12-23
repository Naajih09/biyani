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
