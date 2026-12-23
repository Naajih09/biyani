import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'

describe('invoice customer name snapshot', () => {
  const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }
  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'names@test.local'
    await resetDbForTests(':memory:')
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Test Shop', whatsapp: '08031234567',
      bankName: 'GTBank', accountNumber: '0123456789', accountName: 'Test',
      language: 'en',
    }, headers)
  })

  it('two invoices on same WhatsApp number keep their own names', async () => {
    const a = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Aliyu', customerWhatsapp: '09070001111',
      items: [{ description: 'Rice', quantity: 1, unitPriceNaira: 1000 }],
    }, headers)
    expect(a.status).toBe(201)
    const b = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Yusuf', customerWhatsapp: '09070001111',
      items: [{ description: 'Beans', quantity: 1, unitPriceNaira: 2000 }],
    }, headers)
    expect(b.status).toBe(201)

    const list = await handleApiRequest('GET', '/api/invoices', undefined, headers)
    const invoices = (list.body as { invoices: { customer: { name: string } }[] }).invoices
    expect(invoices.map((i) => i.customer.name).sort()).toEqual(['Aliyu', 'Yusuf'])
  })
})
