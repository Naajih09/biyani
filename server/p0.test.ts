import { beforeAll, describe, expect, it } from 'vitest'
import { handleApiRequest } from './router.js'
import { verifySellerForTests } from './test-helpers.js'
import { resetDbForTests } from './db.js'
import { rateLimit, resetRateLimitsForTests } from './rate-limit.js'

const headers = { host: 'biyani.test', 'x-forwarded-for': '203.0.113.9' }
type Inv = {
  id: string; publicLink: string; voidedAt: string | null
  math: { subtotalKobo: number; discountKobo: number; totalKobo: number; paidKobo: number; balanceKobo: number; status: string }
}
const invoiceOf = (res: { body: unknown }) => (res.body as { invoice: Inv }).invoice

describe('rate limiter', () => {
  it('allows up to the limit then blocks', () => {
    resetRateLimitsForTests()
    expect(rateLimit('k', 2)).toBe(true)
    expect(rateLimit('k', 2)).toBe(true)
    expect(rateLimit('k', 2)).toBe(false)
    expect(rateLimit('other', 2)).toBe(true)
    resetRateLimitsForTests()
  })
})

describe('P0 trust pass (SQLite, dev auth)', () => {
  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'p0@test.local'
    resetRateLimitsForTests()
    await resetDbForTests(':memory:')
    const saved = await handleApiRequest('PUT', '/api/profile', {
      businessName: 'P0 Shop', whatsapp: '08031234567', bankName: 'GTBank',
      accountNumber: '0123456789', accountName: 'P0 Shop', language: 'en',
    }, headers)
    expect(saved.status).toBe(200)
    await verifySellerForTests('p0@test.local')
  })

  it('health reports version and db latency', async () => {
    const res = await handleApiRequest('GET', '/api/health', undefined, headers)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ok: true, app: 'biyani' })
    expect((res.body as { version: string }).version).toBeTruthy()
  })

  it('edit discount after creation, capped below paid', async () => {
    const created = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Bello', customerWhatsapp: '09051234567',
      items: [{ description: 'Ankara', quantity: 1, unitPriceNaira: 40000 }],
    }, headers)
    const inv = invoiceOf(created)
    const edited = await handleApiRequest('PATCH', `/api/invoices/${inv.id}/discount`,
      { discountPercent: 10 }, headers)
    expect(invoiceOf(edited).math).toMatchObject({
      discountKobo: 400_000, totalKobo: 3_600_000, balanceKobo: 3_600_000 })
    // Books sale follows the new total.
    const books = await handleApiRequest('GET', '/api/books', undefined, headers)
    const sales = (books.body as { sales: { invoiceId: string; totalKobo: number }[] }).sales
    expect(sales.find((s) => s.invoiceId === inv.id)?.totalKobo).toBe(3_600_000)
    // Pay 30k, then a discount taking total below 30k is rejected.
    await handleApiRequest('POST', `/api/invoices/${inv.id}/payments`,
      { amountNaira: 30000, method: 'transfer' }, headers)
    const tooMuch = await handleApiRequest('PATCH', `/api/invoices/${inv.id}/discount`,
      { discountNaira: 15000 }, headers)
    expect(tooMuch.status).toBe(400)
    // Removing the discount reopens the full balance.
    const removed = await handleApiRequest('PATCH', `/api/invoices/${inv.id}/discount`,
      { discountNaira: 0 }, headers)
    expect(invoiceOf(removed).math).toMatchObject({ totalKobo: 4_000_000, balanceKobo: 1_000_000 })
  })

  it('void unpaid invoice: balance 0, public cancelled, books reversed, no payments/reminders', async () => {
    const product = await handleApiRequest('POST', '/api/products', {
      name: 'Rice bag', unit: 'bag', costNaira: 70000, sellNaira: 85000, stockQty: 10,
    }, headers)
    expect(product.status).toBe(201)
    const created = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Aisha', customerWhatsapp: '08121234567',
      items: [{ description: 'Rice bag', quantity: 2, unitPriceNaira: 85000 }],
    }, headers)
    const inv = invoiceOf(created)
    let books = await handleApiRequest('GET', '/api/books', undefined, headers)
    let products = (books.body as { products: { name: string; stockQty: number }[] }).products
    expect(products.find((p) => p.name === 'Rice bag')?.stockQty).toBe(8)

    const voided = await handleApiRequest('POST', `/api/invoices/${inv.id}/void`,
      { reason: 'Created by mistake' }, headers)
    expect(voided.status).toBe(200)
    expect(invoiceOf(voided).math).toMatchObject({ balanceKobo: 0, status: 'void' })
    expect(invoiceOf(voided).voidedAt).toBeTruthy()

    const token = inv.publicLink.split('/i/')[1]
    const pub = await handleApiRequest('GET', `/api/public/invoices/${token}`, undefined, headers)
    expect(pub.body).toMatchObject({ status: 'void', voided: true, balanceKobo: 0, payTo: null })

    books = await handleApiRequest('GET', '/api/books', undefined, headers)
    products = (books.body as { products: { name: string; stockQty: number }[] }).products
    expect(products.find((p) => p.name === 'Rice bag')?.stockQty).toBe(10) // stock restored
    const sales = (books.body as { sales: { invoiceId: string }[] }).sales
    expect(sales.some((s) => s.invoiceId === inv.id)).toBe(false) // books reversed

    expect((await handleApiRequest('POST', `/api/invoices/${inv.id}/payments`,
      { amountNaira: 1000, method: 'cash' }, headers)).status).toBe(409)
    expect((await handleApiRequest('POST', `/api/invoices/${inv.id}/remind`,
      { language: 'en' }, headers)).status).toBe(409)
    expect((await handleApiRequest('POST', `/api/invoices/${inv.id}/void`,
      { reason: 'again please' }, headers)).status).toBe(409)
  })

  it('invoice with payments cannot be voided', async () => {
    const created = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Yusuf', customerWhatsapp: '08131234567',
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 20000 }],
    }, headers)
    const inv = invoiceOf(created)
    await handleApiRequest('POST', `/api/invoices/${inv.id}/payments`,
      { amountNaira: 5000, method: 'cash' }, headers)
    const res = await handleApiRequest('POST', `/api/invoices/${inv.id}/void`,
      { reason: 'mistake' }, headers)
    expect(res.status).toBe(409)
  })

  it('export contains own data without share tokens', async () => {
    const res = await handleApiRequest('GET', '/api/account/export', undefined, headers)
    expect(res.status).toBe(200)
    const data = res.body as { accountEmail: string; invoices: Record<string, unknown>[]; profile: unknown }
    expect(data.accountEmail).toBe('p0@test.local')
    expect(data.profile).toBeTruthy()
    expect(data.invoices.length).toBeGreaterThan(0)
    expect(JSON.stringify(data)).not.toContain('publicToken')
    expect(JSON.stringify(data)).not.toContain('receiptToken')
  })

  it('delete requires exact email, then data is gone', async () => {
    const wrong = await handleApiRequest('DELETE', '/api/account',
      { confirmEmail: 'other@test.local' }, headers)
    expect(wrong.status).toBe(400)
    const res = await handleApiRequest('DELETE', '/api/account',
      { confirmEmail: 'p0@test.local' }, headers)
    expect(res.status).toBe(200)
    // Dev auth re-creates an empty user on next request: no profile, no invoices.
    const me = await handleApiRequest('GET', '/api/me', undefined, headers)
    expect((me.body as { profile: unknown }).profile).toBeNull()
    const exported = await handleApiRequest('GET', '/api/account/export', undefined, headers)
    expect((exported.body as { invoices: unknown[] }).invoices).toHaveLength(0)
  })
})
