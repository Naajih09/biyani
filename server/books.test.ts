import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'
import { summarisePeriod, weekRange, isLowStock } from '../shared/ledger.js'

describe('ledger math', () => {
  it('profit = sales - cost - expenses, margin from gross', () => {
    const s = summarisePeriod(
      [{ totalKobo: 100000, costKobo: 60000, paidKobo: 80000, soldAt: '2026-12-23T10:00:00Z' }],
      [{ amountKobo: 5000, spentAt: '2026-12-23T11:00:00Z' }],
      '2026-12-23', '2026-12-23')
    expect(s).toMatchObject({ salesKobo: 100000, grossProfitKobo: 40000, netProfitKobo: 35000, marginPercent: 40 })
  })
  it('week range is Monday-start', () => {
    expect(weekRange('2026-12-23')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
  })
  it('low stock at threshold', () => { expect(isLowStock(5, 5)).toBe(true); expect(isLowStock(6, 5)).toBe(false) })
})

describe('books API (SQLite, dev auth)', () => {
  const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }
  let productId = ''
  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'books@test.local'
    await resetDbForTests(':memory:')
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Books Shop', whatsapp: '08031234567', bankName: 'GTBank',
      accountNumber: '0123456789', accountName: 'Books', language: 'en',
    }, headers)
  })

  it('product + sale decrements stock and warns low', async () => {
    const created = await handleApiRequest('POST', '/api/products', {
      name: 'Rice bag', unit: 'bag', costNaira: 60000, sellNaira: 85000, stockQty: 3, lowStockThreshold: 2,
    }, headers)
    expect(created.status).toBe(201)
    productId = (created.body as { product: { id: string } }).product.id

    const sale = await handleApiRequest('POST', '/api/sales', {
      customerName: 'Aisha',
      items: [{ productId, description: 'Rice bag', quantity: 2, unitPriceNaira: 85000 }],
      paidNaira: 100000, method: 'transfer',
    }, headers)
    expect(sale.status).toBe(201)
    const body = sale.body as { sale: { totalKobo: number; costKobo: number; paidKobo: number }; lowStock: unknown[] }
    expect(body.sale).toMatchObject({ totalKobo: 17000000, costKobo: 12000000, paidKobo: 10000000 })
    expect(body.lowStock.length).toBe(1) // 1 left <= threshold 2

    const books = await handleApiRequest('GET', '/api/books', undefined, headers)
    const b = books.body as { products: { stockQty: number }[]; summary: { today: { salesKobo: number; netProfitKobo: number } } }
    expect(b.products[0].stockQty).toBe(1)
    expect(b.summary.today.salesKobo).toBe(17000000)
    expect(b.summary.today.netProfitKobo).toBe(5000000)
  })

  it('expense reduces profit; delete restores; ownership enforced', async () => {
    const exp = await handleApiRequest('POST', '/api/expenses', {
      category: 'transport', description: 'To market', amountNaira: 5000,
    }, headers)
    expect(exp.status).toBe(201)
    const expId = (exp.body as { expense: { id: string } }).expense.id
    let books = await handleApiRequest('GET', '/api/books', undefined, headers)
    expect((books.body as { summary: { today: { netProfitKobo: number } } }).summary.today.netProfitKobo).toBe(4500000)

    process.env.DEV_USER_EMAIL = 'intruder@test.local'
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Intruder', whatsapp: '08099998888', bankName: 'OPay',
      accountNumber: '9876543210', accountName: 'X', language: 'en',
    }, headers)
    const del = await handleApiRequest('DELETE', `/api/expenses/${expId}`, undefined, headers)
    expect(del.status).toBe(404)
    const stock = await handleApiRequest('POST', `/api/products/${productId}/stock`, { delta: 10 }, headers)
    expect(stock.status).toBe(404)
    process.env.DEV_USER_EMAIL = 'books@test.local'

    const ok = await handleApiRequest('DELETE', `/api/expenses/${expId}`, undefined, headers)
    expect(ok.status).toBe(200)
    books = await handleApiRequest('GET', '/api/books', undefined, headers)
    expect((books.body as { summary: { today: { netProfitKobo: number } } }).summary.today.netProfitKobo).toBe(5000000)
  })

  it('invoice records ledger sale, decrements by name, payment updates collected', async () => {
    const inv = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Bello', customerWhatsapp: '09051234567',
      items: [{ description: 'Rice bag', quantity: 1, unitPriceNaira: 85000 }],
    }, headers)
    expect(inv.status).toBe(201)
    const invId = (inv.body as { invoice: { id: string } }).invoice.id
    let books = await handleApiRequest('GET', '/api/books', undefined, headers)
    let b = books.body as { products: { stockQty: number }[]; sales: { source: string; paidKobo: number }[] }
    expect(b.products[0].stockQty).toBe(0)
    expect(b.sales[0]).toMatchObject({ source: 'invoice', paidKobo: 0 })

    await handleApiRequest('POST', `/api/invoices/${invId}/payments`, { amountNaira: 85000, method: 'transfer' }, headers)
    books = await handleApiRequest('GET', '/api/books', undefined, headers)
    b = books.body as typeof b
    expect(b.sales[0].paidKobo).toBe(8500000)

    const dash = await handleApiRequest('GET', '/api/dashboard', undefined, headers)
    const d = dash.body as { books: { today: { salesKobo: number } }; debtorsKobo: number }
    expect(d.books.today.salesKobo).toBe(25500000)
    expect(d.debtorsKobo).toBe(0)
  })

  it('restock works', async () => {
    const res = await handleApiRequest('POST', `/api/products/${productId}/stock`, { delta: 20, reason: 'restock' }, headers)
    expect((res.body as { product: { stockQty: number } }).product.stockQty).toBe(20)
  })
})
