import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'
import { verifySellerForTests } from './test-helpers.js'

const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }
const baseProfile = {
  businessName: 'Two Banks Shop',
  whatsapp: '08031234567',
  bankName: 'GTBank',
  accountNumber: '0123456789',
  accountName: 'Two Banks',
  language: 'en',
}

describe('optional second bank account', () => {
  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'two-banks@test.local'
    await resetDbForTests(':memory:')
  })

  it('saves both accounts and shows both on the public invoice + WhatsApp message', async () => {
    const saved = await handleApiRequest('PUT', '/api/profile', {
      ...baseProfile,
      bankName2: 'OPay',
      accountNumber2: '9876 543210',
      accountName2: 'Two Banks Second',
    }, headers)
    expect(saved.status).toBe(200)
    const profile = (saved.body as { profile: Record<string, unknown> }).profile
    expect(profile).toMatchObject({
      bankName: 'GTBank', accountNumber: '0123456789',
      bankName2: 'OPay', accountNumber2: '9876543210',
      accountName2: 'Two Banks Second',
    })

    await verifySellerForTests('two-banks@test.local')
    const created = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Bello',
      customerWhatsapp: '09051234567',
      items: [{ description: 'Ankara', quantity: 1, unitPriceNaira: 10000 }],
    }, headers)
    expect(created.status).toBe(201)
    const inv = (created.body as {
      invoice: { publicLink: string; messages: { invoice: string } }
    }).invoice
    expect(inv.messages.invoice).toContain('GTBank — 0123456789 (Two Banks)')
    expect(inv.messages.invoice).toContain('OPay — 9876543210 (Two Banks Second)')
    expect(inv.messages.invoice).toContain('either account')

    const token = inv.publicLink.split('/i/')[1]
    const pub = await handleApiRequest('GET', `/api/public/invoices/${token}`, undefined, headers)
    expect(pub.status).toBe(200)
    const payTo = (pub.body as { payTo: Record<string, unknown> }).payTo
    expect(payTo).toMatchObject({
      bankName: 'GTBank', accountNumber: '0123456789', accountName: 'Two Banks',
      bankName2: 'OPay', accountNumber2: '9876543210', accountName2: 'Two Banks Second',
    })
    expect(payTo.accounts).toEqual([
      { bankName: 'GTBank', accountNumber: '0123456789', accountName: 'Two Banks' },
      { bankName: 'OPay', accountNumber: '9876543210', accountName: 'Two Banks Second' },
    ])
  })

  it('rejects a second account number that is not 10 digits', async () => {
    const res = await handleApiRequest('PUT', '/api/profile', {
      ...baseProfile,
      bankName2: 'OPay', accountNumber2: '12345', accountName2: 'Two Banks Second',
    }, headers)
    expect(res.status).toBe(400)
    expect((res.body as { error: string }).error).toMatch(/Second bank account number/)
  })

  it('rejects a half-filled second account', async () => {
    const res = await handleApiRequest('PUT', '/api/profile', {
      ...baseProfile, bankName2: 'OPay',
    }, headers)
    expect(res.status).toBe(400)
    expect((res.body as { error: string }).error).toMatch(/Complete the second bank account/)
  })

  it('stays backwards compatible: one account only, second fields null', async () => {
    const saved = await handleApiRequest('PUT', '/api/profile', baseProfile, headers)
    expect(saved.status).toBe(200)
    const profile = (saved.body as { profile: Record<string, unknown> }).profile
    expect(profile.bankName2).toBeNull()
    expect(profile.accountNumber2).toBeNull()
    expect(profile.accountName2).toBeNull()
  })
})
