import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'

const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.7' }
const post = (body: unknown, h = headers) => handleApiRequest('POST', '/api/feedback', body, h)

describe('feedback API (SQLite)', () => {
  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com' // seeded super-admin
    await resetDbForTests(':memory:')
  })

  it('public submission stores name/rating/category/message', async () => {
    const res = await post({
      name: 'Amina', rating: 5, category: 'feature',
      message: 'Please add voice-note invoices in Hausa',
      website: '', startedAt: Date.now() - 5000,
    })
    expect(res.status).toBe(201)
  })

  it('anonymous, unrated submission works', async () => {
    const res = await post({ message: 'The books tab is very clear', website: '' })
    expect(res.status).toBe(201)
  })

  it('honeypot bots get fake success and store nothing', async () => {
    const res = await post({ message: 'buy followers now', website: 'spam.example' })
    expect(res.status).toBe(201)
    const list = await handleApiRequest('GET', '/api/admin/feedback', null, headers)
    const body = list.body as { feedback: { message: string }[] }
    expect(body.feedback.some((f) => f.message.includes('followers'))).toBe(false)
  })

  it('spam guards: too fast, link flood, duplicate, invalid rating/category', async () => {
    expect((await post({ message: 'fast one', website: '', startedAt: Date.now() })).status).toBe(400)
    expect((await post({
      message: 'see https://a.example https://b.example https://c.example', website: '',
    })).status).toBe(400)
    expect((await post({ message: 'The books tab is very clear', website: '' })).status).toBe(409)
    expect((await post({ message: 'ok message here', rating: 9, website: '' })).status).toBe(400)
    expect((await post({ message: 'ok message here', category: 'nope', website: '' })).status).toBe(400)
    expect((await post({ message: 'hi', website: '' })).status).toBe(400)
  })

  it('per-IP hourly cap kicks in', async () => {
    const h = { ...headers, 'x-forwarded-for': '198.51.100.9' }
    for (let i = 0; i < 5; i++)
      expect((await post({ message: `cap test message ${i}`, website: '' }, h)).status).toBe(201)
    expect((await post({ message: 'one too many', website: '' }, h)).status).toBe(429)
  })

  it('admin inbox: allowlisted email sees list + summary', async () => {
    const res = await handleApiRequest('GET', '/api/admin/feedback', null, headers)
    expect(res.status).toBe(200)
    const body = res.body as {
      feedback: { message: string; rating: number | null }[]
      summary: { total: number; averageRating: number | null }
    }
    expect(body.summary.total).toBeGreaterThanOrEqual(7)
    expect(body.summary.averageRating).toBe(5)
    expect(body.feedback[0].message).toBeTruthy()
  })

  it('admin inbox: non-admin seller is forbidden', async () => {
    process.env.DEV_USER_EMAIL = 'seller@example.com'
    const res = await handleApiRequest('GET', '/api/admin/feedback', null, headers)
    expect(res.status).toBe(403)
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
  })

  it('only the seeded super-admin has admin by default (no env allowlist)', async () => {
    process.env.BIYANI_ADMIN_EMAILS = 'ops@example.com' // must be ignored now
    process.env.DEV_USER_EMAIL = 'ops@example.com'
    expect((await handleApiRequest('GET', '/api/admin/feedback', null, headers)).status).toBe(403)
    process.env.DEV_USER_EMAIL = 'naajihibnsiraj@gmail.com'
    expect((await handleApiRequest('GET', '/api/admin/feedback', null, headers)).status).toBe(403)
    delete process.env.BIYANI_ADMIN_EMAILS
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    expect((await handleApiRequest('GET', '/api/admin/feedback', null, headers)).status).toBe(200)
  })
})
