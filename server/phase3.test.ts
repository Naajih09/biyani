import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'
import { verifySellerForTests } from './test-helpers.js'
import {
  buildProofPack, creditReadiness, dailySummaryMessage, productMargins,
  proofShareMessage, suggestPrice, waShareLink, type ProofData,
} from '../shared/proof.js'

const data: ProofData = {
  businessName: 'Aisha Stores',
  sales: [
    { totalKobo: 17000000, costKobo: 12000000, paidKobo: 17000000, soldAt: '2026-08-10T10:00:00Z' },
    { totalKobo: 10000000, costKobo: 7000000, paidKobo: 5000000, soldAt: '2026-11-15T10:00:00Z' },
    { totalKobo: 8500000, costKobo: 6000000, paidKobo: 8500000, soldAt: '2026-12-22T10:00:00Z' },
    { totalKobo: 500000, costKobo: 300000, paidKobo: 500000, soldAt: '2026-12-23T10:00:00Z' },
  ],
  expenses: [{ amountKobo: 500000, spentAt: '2026-12-23T11:00:00Z' }],
  products: [
    { id: 'p1', name: 'Rice bag', unit: 'bag', costKobo: 6000000, sellKobo: 8500000, stockQty: 10, lowStockThreshold: 2 },
    { id: 'p2', name: 'Oil', unit: 'litre', costKobo: 290000, sellKobo: 300000, stockQty: 1, lowStockThreshold: 5 },
    { id: 'p3', name: 'Sugar', unit: 'kg', costKobo: 200000, sellKobo: 150000, stockQty: 5, lowStockThreshold: 2 },
  ],
  invoices: [
    { totalKobo: 17000000, paidKobo: 17000000, balanceKobo: 0, status: 'paid', createdAt: '2026-08-10T10:00:00Z' },
    { totalKobo: 10000000, paidKobo: 5000000, balanceKobo: 5000000, status: 'part_paid', createdAt: '2026-11-15T10:00:00Z' },
  ],
  dayCloses: [{ closeDate: '2026-12-22', status: 'balanced' }],
}
const GEN = '2026-12-23T12:00:00Z'

describe('proof pack snapshot (own records only)', () => {
  it('totals, monthly history, debtors, stock — integer kobo', () => {
    const snap = buildProofPack(data, GEN)
    expect(snap.totals).toMatchObject({
      salesKobo: 36000000, collectedKobo: 31000000, outstandingKobo: 5000000,
      expensesKobo: 500000, netProfitKobo: 36000000 - 25300000 - 500000, saleCount: 4,
    })
    expect(snap.firstRecordDate).toBe('2026-08-10')
    expect(snap.monthsActive).toBe(5) // Aug..Dec inclusive
    expect(snap.monthly).toHaveLength(6)
    expect(snap.monthly[5]).toMatchObject({ month: '2026-12', salesKobo: 9000000, saleCount: 2 })
    expect(snap.monthly[0]).toMatchObject({ month: '2026-07', salesKobo: 0 })
    expect(snap.debtors).toMatchObject({
      invoiceCount: 2, paidInvoiceCount: 1, partPaidCount: 1,
      collectionRatePercent: 81.5,
    })
    expect(snap.stock.stockValueKobo).toBe(10 * 6000000 + 290000 + 5 * 200000)
    expect(snap.stock.lowStockCount).toBe(1)
    expect(snap.note).toContain('Verifi')
  })
})

describe('credit-readiness indicator (transparent, not a lender decision)', () => {
  it('four explained factors sum to score', () => {
    const credit = creditReadiness(data, GEN)
    expect(credit.factors).toHaveLength(4)
    expect(credit.factors.reduce((a, f) => a + f.points, 0)).toBe(credit.score)
    expect(credit.factors[0]).toMatchObject({ key: 'months_active', points: 21 }) // 5/6*25
    expect(credit.factors[2].explanation).toContain('86%') // 31m/36m collected
    expect(credit.factors[3].points).toBe(25) // all completeness checks pass
    expect(credit.disclaimer).toContain('not a lender decision')
  })
  it('empty books say not enough records, score from nothing invented', () => {
    const credit = creditReadiness(
      { businessName: 'X', sales: [], expenses: [], products: [], invoices: [], dayCloses: [] }, GEN)
    expect(credit.band).toBe('not_enough_records')
    expect(credit.score).toBe(0)
  })
})

describe('pricing advisor', () => {
  it('cost + margin + fees, rounded up to nearest ₦10', () => {
    // cost ₦60,000, margin 25%, no fees -> 60000/0.75 = ₦80,000
    const s = suggestPrice({ costKobo: 6000000, targetMarginPercent: 25 })
    expect(s.suggestedPriceKobo).toBe(8000000)
    expect(s.profitPerUnitKobo).toBe(2000000)
    expect(s.actualMarginPercent).toBe(25)
    // fees eat margin: cost ₦1,000 + ₦100 fixed, 20% margin, 5% fee
    const f = suggestPrice({ costKobo: 100000, fixedFeesKobo: 10000, targetMarginPercent: 20, feePercent: 5 })
    expect(f.exactPriceKobo).toBe(Math.ceil(110000 / 0.75))
    expect(f.suggestedPriceKobo % 1000).toBe(0)
    expect(f.actualMarginPercent).toBeGreaterThanOrEqual(20)
    expect(() => suggestPrice({ costKobo: 1000, targetMarginPercent: 90, feePercent: 10 })).toThrow()
    expect(() => suggestPrice({ costKobo: 0, targetMarginPercent: 25 })).toThrow()
  })
  it('flags low-margin / at-loss products with a suggested price', () => {
    const margins = productMargins(data.products)
    const oil = margins.find((m) => m.name === 'Oil')!
    expect(oil.flag).toBe('low_margin')
    expect(oil.suggestedPriceKobo).toBeGreaterThan(oil.sellKobo)
    const sugar = margins.find((m) => m.name === 'Sugar')!
    expect(sugar.flag).toBe('selling_at_loss')
    expect(margins.find((m) => m.name === 'Rice bag')!.flag).toBe('ok')
  })
})

describe('WhatsApp sharing', () => {
  it('wa.me share links carry proof + daily summary', () => {
    const msg = proofShareMessage('Aisha Stores', 'https://biyani.vercel.app/p/abc', GEN)
    expect(msg).toContain('https://biyani.vercel.app/p/abc')
    expect(waShareLink(msg)).toMatch(/^https:\/\/wa\.me\/\?text=/)
    const daily = dailySummaryMessage({
      businessName: 'Aisha Stores', date: '2026-12-23', salesKobo: 500000,
      collectedKobo: 500000, expensesKobo: 500000, netProfitKobo: -300000,
      saleCount: 1, outstandingKobo: 5000000,
    })
    expect(daily).toContain('₦5,000')
    expect(daily).toContain('Customers still owe: ₦50,000')
  })
})

describe('phase 3 API (SQLite, dev auth)', () => {
  const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }
  let token = ''
  let packId = ''

  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'phase3@test.local'
    await resetDbForTests(':memory:')
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Phase3 Shop', whatsapp: '08031234567', bankName: 'GTBank',
      accountNumber: '0123456789', accountName: 'P3', language: 'en',
    }, headers)
    await verifySellerForTests('phase3@test.local')
    await handleApiRequest('POST', '/api/products', {
      name: 'Oil', unit: 'litre', costNaira: 2900, sellNaira: 3000, stockQty: 10, lowStockThreshold: 2,
    }, headers)
    await handleApiRequest('POST', '/api/sales', {
      customerName: 'Aisha',
      items: [{ description: 'Rice bag', quantity: 2, unitPriceNaira: 85000, unitCostNaira: 60000 }],
      paidNaira: 100000, method: 'transfer',
    }, headers)
  })

  it('preview has credit factors, margins, daily WhatsApp summary', async () => {
    const res = await handleApiRequest('GET', '/api/proof', undefined, headers)
    expect(res.status).toBe(200)
    const body = res.body as {
      credit: { factors: unknown[]; disclaimer: string }
      margins: { name: string; flag: string }[]
      dailySummary: { message: string; whatsappShare: string }
      snapshot: { totals: { salesKobo: number } }
    }
    expect(body.credit.factors).toHaveLength(4)
    expect(body.credit.disclaimer).toContain('not a lender decision')
    expect(body.margins.find((m) => m.name === 'Oil')!.flag).toBe('low_margin')
    expect(body.dailySummary.whatsappShare).toMatch(/^https:\/\/wa\.me\/\?text=/)
    expect(body.snapshot.totals.salesKobo).toBe(17000000)
  })

  it('create pack -> public token page -> revoke -> 404; ownership', async () => {
    const created = await handleApiRequest('POST', '/api/proof-packs', { title: 'For lender' }, headers)
    expect(created.status).toBe(201)
    const pack = (created.body as { pack: { id: string; token: string; link: string; whatsappShare: string } }).pack
    token = pack.token; packId = pack.id
    expect(pack.link).toBe(`https://biyani.com.ng/p/${token}`)
    expect(pack.whatsappShare).toContain('wa.me')

    const pub = await handleApiRequest('GET', `/api/public/proof/${token}`, undefined, {})
    expect(pub.status).toBe(200)
    const snap = (pub.body as { snapshot: { businessName: string; totals: { collectedKobo: number } } }).snapshot
    expect(snap.businessName).toBe('Phase3 Shop')
    expect(snap.totals.collectedKobo).toBe(10000000)

    // Another seller cannot revoke it.
    process.env.DEV_USER_EMAIL = 'intruder3@test.local'
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Intruder', whatsapp: '08099998888', bankName: 'OPay',
      accountNumber: '9876543210', accountName: 'X', language: 'en',
    }, headers)
    expect((await handleApiRequest('POST', `/api/proof-packs/${packId}/revoke`, {}, headers)).status).toBe(404)
    process.env.DEV_USER_EMAIL = 'phase3@test.local'

    expect((await handleApiRequest('POST', `/api/proof-packs/${packId}/revoke`, {}, headers)).status).toBe(200)
    expect((await handleApiRequest('GET', `/api/public/proof/${token}`, undefined, {})).status).toBe(404)
    const list = await handleApiRequest('GET', '/api/proof', undefined, headers)
    const packs = (list.body as { packs: { revokedAt: string | null; viewCount: number }[] }).packs
    expect(packs[0].revokedAt).not.toBeNull()
    expect(packs[0].viewCount).toBe(1)
  })

  it('pricing endpoint validates and suggests', async () => {
    const ok = await handleApiRequest('POST', '/api/pricing/suggest',
      { costNaira: 60000, targetMarginPercent: 25 }, headers)
    expect(ok.status).toBe(200)
    expect((ok.body as { suggestion: { suggestedPriceKobo: number } }).suggestion.suggestedPriceKobo)
      .toBe(8000000)
    const bad = await handleApiRequest('POST', '/api/pricing/suggest',
      { costNaira: 1000, targetMarginPercent: 90, feePercent: 10 }, headers)
    expect(bad.status).toBe(400)
  })
})
