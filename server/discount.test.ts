import { beforeAll, describe, expect, it } from 'vitest'
import { handleApiRequest } from './router.js'
import { verifySellerForTests } from './test-helpers.js'
import { resetDbForTests } from './db.js'
import { discountKoboFor } from '../shared/money.js'

describe('discountKoboFor', () => {
  it('fixed amount, percent, and none', () => {
    expect(discountKoboFor(4_500_000, { discountNaira: 5000 }).discountKobo).toBe(500_000)
    expect(discountKoboFor(4_500_000, { discountPercent: 10 }).discountKobo).toBe(450_000)
    expect(discountKoboFor(4_500_000, {}).discountKobo).toBe(0)
  })
  it('rejects both, over-100%, and discount swallowing the subtotal', () => {
    expect(discountKoboFor(100_000, { discountNaira: 10, discountPercent: 10 }).error).toBeTruthy()
    expect(discountKoboFor(100_000, { discountPercent: 101 }).error).toBeTruthy()
    expect(discountKoboFor(100_000, { discountNaira: 1000 }).error).toBeTruthy()
    expect(discountKoboFor(100_000, { discountPercent: 100 }).error).toBeTruthy()
  })
})

describe('invoice discount end-to-end (SQLite, dev auth)', () => {
  const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }

  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'discount@test.local'
    await resetDbForTests(':memory:')
    const saved = await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Discount Shop', whatsapp: '08031234567',
      bankName: 'GTBank', accountNumber: '0123456789', accountName: 'D Shop',
      language: 'en',
    }, headers)
    await verifySellerForTests('discount@test.local')
    expect(saved.status).toBe(200)
  })

  it('fixed discount deducts from total; public page and books show it', async () => {
    const res = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Bello', customerWhatsapp: '09051234567',
      items: [
        { description: 'Ankara 6 yards', quantity: 2, unitPriceNaira: 20000 },
        { description: 'Delivery', quantity: 1, unitPriceNaira: 5000 },
      ],
      discountNaira: 5000,
    }, headers)
    expect(res.status).toBe(201)
    const inv = (res.body as { invoice: never }).invoice as unknown as {
      id: string; publicLink: string; discountKobo: number
      math: { subtotalKobo: number; discountKobo: number; totalKobo: number; balanceKobo: number }
      messages: { invoice: string }
    }
    expect(inv.math).toMatchObject({
      subtotalKobo: 4_500_000, discountKobo: 500_000,
      totalKobo: 4_000_000, balanceKobo: 4_000_000,
    })
    expect(inv.messages.invoice).toContain('discount of ₦5,000 already deducted')

    const token = inv.publicLink.split('/i/')[1]
    const pub = await handleApiRequest('GET', `/api/public/invoices/${token}`, undefined, headers)
    expect(pub.status).toBe(200)
    expect(pub.body).toMatchObject({
      subtotalKobo: 4_500_000, discountKobo: 500_000, totalKobo: 4_000_000,
    })

    // Books ledger sale is net of the discount, not the item subtotal.
    const books = await handleApiRequest('GET', '/api/books', undefined, headers)
    const sales = (books.body as { sales: { invoiceId: string; totalKobo: number }[] }).sales
    expect(sales.find((s) => s.invoiceId === inv.id)?.totalKobo).toBe(4_000_000)

    // Paying the discounted total settles it; the pre-discount total overpays.
    const over = await handleApiRequest('POST', `/api/invoices/${inv.id}/payments`,
      { amountNaira: 45000, method: 'transfer' }, headers)
    expect(over.status).toBe(400)
    const full = await handleApiRequest('POST', `/api/invoices/${inv.id}/payments`,
      { amountNaira: 40000, method: 'transfer' }, headers)
    expect((full.body as { invoice: { math: { status: string } } }).invoice.math.status).toBe('paid')
  })

  it('percent discount deducts from total', async () => {
    const res = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Fatima', customerWhatsapp: '08121234567',
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 30000 }],
      discountPercent: 10,
    }, headers)
    expect(res.status).toBe(201)
    const inv = (res.body as { invoice: { math: Record<string, number> } }).invoice
    expect(inv.math).toMatchObject({
      subtotalKobo: 3_000_000, discountKobo: 300_000, totalKobo: 2_700_000,
    })
  })

  it('rejects discount >= subtotal and both amount+percent', async () => {
    const tooBig = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'X', customerWhatsapp: '08121234567',
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 30000 }],
      discountNaira: 30000,
    }, headers)
    expect(tooBig.status).toBe(400)
    const both = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'X', customerWhatsapp: '08121234567',
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 30000 }],
      discountNaira: 1000, discountPercent: 10,
    }, headers)
    expect(both.status).toBe(400)
  })

  it('no discount stays zero (existing behaviour)', async () => {
    const res = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Y', customerWhatsapp: '08121234567',
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 30000 }],
    }, headers)
    const inv = (res.body as { invoice: { math: Record<string, number> } }).invoice
    expect(inv.math).toMatchObject({ discountKobo: 0, totalKobo: 3_000_000 })
  })
})
