import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'
import {
  formatNaira, invoiceMath, invoiceTotalKobo, nairaToKobo, normalisePhone, validatePayment,
} from '../shared/money.js'
import { invoiceMessage, receiptMessage, reminderMessage } from '../shared/templates.js'
import { checkAlert } from '../shared/alert.js'
import { verifySellerForTests } from './test-helpers.js'

describe('money math (integer kobo)', () => {
  it('converts and formats naira', () => {
    expect(nairaToKobo(1500.5)).toBe(150050)
    expect(formatNaira(150050)).toBe('₦1,500.50')
    expect(formatNaira(4500000)).toBe('₦45,000')
  })

  it('totals items with quantities', () => {
    expect(
      invoiceTotalKobo([
        { description: 'Ankara', quantity: 3, unitPriceKobo: 850000 },
        { description: 'Delivery', quantity: 1, unitPriceKobo: 200000 },
      ]),
    ).toBe(2750000)
  })

  it('part payments reduce balance and set status', () => {
    const math = invoiceMath(1000000, [400000, 250000], '2026-12-30', '2026-12-22')
    expect(math.paidKobo).toBe(650000)
    expect(math.balanceKobo).toBe(350000)
    expect(math.status).toBe('part_paid')
  })

  it('overdue only when balance remains past due date', () => {
    expect(invoiceMath(1000, [], '2026-12-01', '2026-12-22').status).toBe('overdue')
    expect(invoiceMath(1000, [1000], '2026-12-01', '2026-12-22').status).toBe('paid')
    expect(invoiceMath(1000, [], null, '2026-12-22').status).toBe('unpaid')
  })

  it('rejects overpayment and non-positive payments', () => {
    expect(validatePayment(5000, 5001)).toMatch(/more than the balance/)
    expect(validatePayment(5000, 0)).toMatch(/above ₦0/)
    expect(validatePayment(0, 100)).toMatch(/already fully paid/)
    expect(validatePayment(5000, 5000)).toBeNull()
  })

  it('normalises Nigerian numbers for wa.me', () => {
    expect(normalisePhone('0803 123 4567')).toBe('2348031234567')
    expect(normalisePhone('+234 803 123 4567')).toBe('2348031234567')
    expect(normalisePhone('12345')).toBeNull()
  })
})

describe('reminder templates (EN/Pidgin/Hausa)', () => {
  const ctx = {
    businessName: 'Aisha Fabrics',
    customerName: 'Bello',
    invoiceNumber: 'INV-0001',
    totalKobo: 4500000,
    balanceKobo: 2000000,
    dueDate: '2026-12-29',
    link: 'https://biyani.example/i/token',
  }
  it('invoice messages carry total and link in all languages', () => {
    for (const lang of ['en', 'pcm', 'ha'] as const) {
      const msg = invoiceMessage(ctx, lang)
      expect(msg).toContain('₦45,000')
      expect(msg).toContain(ctx.link)
      expect(msg).toContain('Aisha Fabrics')
    }
  })
  it('reminders are polite and carry the balance', () => {
    expect(reminderMessage(ctx, 'en')).toContain('₦20,000')
    expect(reminderMessage(ctx, 'pcm')).toContain('no vex')
    expect(reminderMessage(ctx, 'ha')).toContain('tunatarwa')
  })
  it('receipt messages confirm full payment', () => {
    expect(receiptMessage(ctx, 'en')).toContain('full payment')
    expect(receiptMessage(ctx, 'ha')).toContain('Na gode')
  })
})

describe('fake-alert checker', () => {
  it('flags pressure + amount mismatch as high risk', () => {
    const res = checkAlert('I have paid ₦50,000 urgent release the goods now now', 4500000)
    expect(res.verdict).toBe('high_risk')
  })
  it('consistent bank-style alert with matching amount', () => {
    const res = checkAlert(
      'GTBank Credit Alert: Acct **1234 Amt: NGN45,000.00 Bal: NGN120,000 Narration: transfer',
      4500000,
    )
    expect(res.verdict).toBe('looks_consistent')
    expect(res.amountsFoundKobo).toContain(4500000)
  })
  it('always includes the confirm-in-bank-app guidance', () => {
    const res = checkAlert('hello')
    expect(res.signals.some((s) => s.text.includes('bank app'))).toBe(true)
  })
})

describe('API end-to-end (SQLite, dev auth)', () => {
  const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }
  let invoiceId = ''
  let publicToken = ''
  let receiptToken = ''

  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'seller@test.local'
    await resetDbForTests(':memory:')
  })

  it('health answers', async () => {
    const res = await handleApiRequest('GET', '/api/health', undefined, headers)
    expect(res.status).toBe(200)
    expect((res.body as { ok: boolean }).ok).toBe(true)
  })

  it('requires profile before invoices, then onboarding works', async () => {
    const blocked = await handleApiRequest('GET', '/api/invoices', undefined, headers)
    expect(blocked.status).toBe(409)
    const saved = await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Aisha Fabrics',
      whatsapp: '08031234567',
      bankName: 'GTBank',
      accountNumber: '0123456789',
      accountName: 'Aisha Bello',
      language: 'pcm',
    }, headers)
    expect(saved.status).toBe(200)
    // KYB: public sharing requires admin verification (see kyb.test.ts).
    await verifySellerForTests('seller@test.local')
  })

  it('creates invoice with token links and WhatsApp message', async () => {
    const res = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Bello',
      customerWhatsapp: '09051234567',
      items: [
        { description: 'Ankara 6 yards', quantity: 2, unitPriceNaira: 20000 },
        { description: 'Delivery', quantity: 1, unitPriceNaira: 5000 },
      ],
      dueDate: '2026-12-29',
    }, headers)
    expect(res.status).toBe(201)
    const inv = (res.body as { invoice: Record<string, never> }).invoice as unknown as {
      id: string; number: string; publicLink: string; receiptLink: string
      math: { totalKobo: number; balanceKobo: number }
      whatsapp: { invoice: string }; messages: { invoice: string }
    }
    invoiceId = inv.id
    publicToken = inv.publicLink.split('/i/')[1]
    receiptToken = inv.receiptLink.split('/r/')[1]
    expect(inv.number).toBe('INV-0001')
    expect(inv.math.totalKobo).toBe(4500000)
    expect(inv.whatsapp.invoice).toContain('https://wa.me/2349051234567')
    expect(inv.messages.invoice).toContain('na your bill')
    expect(publicToken.length).toBeGreaterThanOrEqual(40)
  })

  it('public invoice needs the token; wrong token 404s', async () => {
    const ok = await handleApiRequest('GET', `/api/public/invoices/${publicToken}`, undefined, headers)
    expect(ok.status).toBe(200)
    const body = ok.body as { payTo: { accountNumber: string }; balanceKobo: number }
    expect(body.payTo.accountNumber).toBe('0123456789')
    expect(body.balanceKobo).toBe(4500000)
    const bad = await handleApiRequest(
      'GET', '/api/public/invoices/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', undefined, headers,
    )
    expect(bad.status).toBe(404)
    const short = await handleApiRequest('GET', '/api/public/invoices/abc', undefined, headers)
    expect(short.status).toBe(404)
  })

  it('part payment, overpayment rejection, then full payment + receipt', async () => {
    const part = await handleApiRequest('POST', `/api/invoices/${invoiceId}/payments`,
      { amountNaira: 25000, method: 'transfer' }, headers)
    expect(part.status).toBe(201)
    expect((part.body as { invoice: { math: { balanceKobo: number; status: string } } })
      .invoice.math).toMatchObject({ balanceKobo: 2000000, status: 'part_paid' })

    const over = await handleApiRequest('POST', `/api/invoices/${invoiceId}/payments`,
      { amountNaira: 20001, method: 'transfer' }, headers)
    expect(over.status).toBe(400)

    const earlyReceipt = await handleApiRequest(
      'GET', `/api/public/receipts/${receiptToken}`, undefined, headers,
    )
    expect(earlyReceipt.status).toBe(409)

    const full = await handleApiRequest('POST', `/api/invoices/${invoiceId}/payments`,
      { amountNaira: 20000, method: 'transfer' }, headers)
    expect((full.body as { invoice: { math: { status: string } } }).invoice.math.status).toBe('paid')

    const receipt = await handleApiRequest(
      'GET', `/api/public/receipts/${receiptToken}`, undefined, headers,
    )
    expect(receipt.status).toBe(200)
    expect((receipt.body as { stamped: string }).stamped).toBe('PAID IN FULL')
  })

  it('dashboard aggregates and reminder logs', async () => {
    const dash = await handleApiRequest('GET', '/api/dashboard', undefined, headers)
    const body = dash.body as { outstandingKobo: number; paidThisMonthKobo: number }
    expect(body.outstandingKobo).toBe(0)
    expect(body.paidThisMonthKobo).toBe(4500000)

    const second = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Fatima',
      customerWhatsapp: '08121234567',
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 30000 }],
    }, headers)
    const id2 = (second.body as { invoice: { id: string } }).invoice.id
    const remind = await handleApiRequest('POST', `/api/invoices/${id2}/remind`,
      { language: 'ha' }, headers)
    expect(remind.status).toBe(200)
    expect((remind.body as { message: string }).message).toContain('tunatarwa')
  })

  it('another seller cannot read the invoice (ownership)', async () => {
    process.env.DEV_USER_EMAIL = 'other@test.local'
    const res = await handleApiRequest('GET', `/api/invoices/${invoiceId}`, undefined, headers)
    // Other seller has no profile yet → 409; after onboarding → 404. Either way no data.
    expect([404, 409]).toContain(res.status)
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Other Shop', whatsapp: '08099998888',
      bankName: 'OPay', accountNumber: '9876543210', accountName: 'Other',
      language: 'en',
    }, headers)
    const res2 = await handleApiRequest('GET', `/api/invoices/${invoiceId}`, undefined, headers)
    expect(res2.status).toBe(404)
    process.env.DEV_USER_EMAIL = 'seller@test.local'
  })
})
