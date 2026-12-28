import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests, getDb } from './db.js'
import { handleApiRequest } from './router.js'
import * as repo from './repository.js'

const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }

interface Overview {
  totals: Record<string, number | null>
  users: {
    email: string; businessName: string | null; createdAt: string
    lastSeenAt: string | null; lastActivityAt: string | null
    invoiceCount: number; saleCount: number; expenseCount: number
    invoicedKobo: number; salesKobo: number
  }[]
  activity: { type: string; label: string; email: string | null; amountKobo: number | null }[]
}

describe('admin dashboard API (SQLite)', () => {
  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com' // seeded super-admin
    const db = await resetDbForTests(':memory:')

    // A real seller with a profile, an invoice and books entries.
    const seller = await repo.upsertSellerUser(db, {
      email: 'amina@example.com', name: 'Amina',
      authProvider: 'supabase', authSubject: 'sub-amina',
    })
    await repo.upsertProfile(db, seller.id, {
      businessName: 'Amina Fabrics', whatsapp: '+2348012345678',
      bankName: 'GTBank', accountNumber: '0123456789', accountName: 'Amina',
      paymentLink: null, language: 'ha',
    })
    const customer = await repo.upsertCustomer(db, seller.id, 'Yusuf', '+2348099999999')
    await repo.createInvoice(db, seller.id, {
      customerId: customer.id, customerName: 'Yusuf',
      items: [{ description: 'Ankara', quantity: 2, unitPriceKobo: 1500000, lineTotalKobo: 3000000 }],
      totalKobo: 3000000, dueDate: null, note: null,
    })
    await repo.recordSale(db, seller.id, {
      customerName: 'Walk-in', paidKobo: 500000, method: 'cash', source: 'manual',
      items: [{ description: 'Lace', quantity: 1, unitPriceKobo: 500000 }],
    })
    await repo.addExpense(db, seller.id, {
      category: 'transport', description: 'Keke to market', amountKobo: 200000, method: 'cash',
    })
    await repo.createFeedback(db, {
      ownerId: seller.id, name: 'Amina', email: 'amina@example.com', rating: 5,
      category: 'general', message: 'Books tab is clear', ipHash: null, messageHash: 'h1',
    })
    // A second signup who never set up a business.
    await repo.upsertSellerUser(db, {
      email: 'newbie@example.com', authProvider: 'supabase', authSubject: 'sub-newbie',
    })
  })

  it('admin sees totals, users with usage, and recent activity', async () => {
    const res = await handleApiRequest('GET', '/api/admin/overview', null, headers)
    expect(res.status).toBe(200)
    const body = res.body as Overview
    expect(body.totals.users).toBeGreaterThanOrEqual(3) // admin + amina + newbie
    expect(body.totals.businesses).toBe(1)
    expect(body.totals.invoices).toBe(1)
    expect(body.totals.invoicedKobo).toBe(3000000)
    expect(body.totals.salesKobo).toBe(500000)
    expect(body.totals.booksEntries).toBe(2) // 1 sale + 1 expense
    expect(body.totals.feedback).toBe(1)
    expect(body.totals.averageRating).toBe(5)
    expect(body.totals.signups7d).toBe(body.totals.users)

    const amina = body.users.find((u) => u.email === 'amina@example.com')!
    expect(amina.businessName).toBe('Amina Fabrics')
    expect(amina.invoiceCount).toBe(1)
    expect(amina.saleCount).toBe(1)
    expect(amina.expenseCount).toBe(1)
    expect(amina.lastSeenAt).toBeTruthy()
    expect(amina.lastActivityAt).toBeTruthy()

    const newbie = body.users.find((u) => u.email === 'newbie@example.com')!
    expect(newbie.businessName).toBeNull()
    expect(newbie.invoiceCount).toBe(0)

    const types = body.activity.map((a) => a.type)
    expect(types).toContain('signup')
    expect(types).toContain('invoice')
    expect(types).toContain('sale')
    expect(types).toContain('feedback')
  })

  it('never leaks bank details, tokens, or customer numbers', async () => {
    const res = await handleApiRequest('GET', '/api/admin/overview', null, headers)
    const raw = JSON.stringify(res.body)
    expect(raw).not.toContain('0123456789')
    expect(raw).not.toContain('GTBank')
    expect(raw).not.toContain('2348099999999')
    expect(raw).not.toContain('publicToken')
    expect(raw).not.toContain('receiptToken')
    expect(raw.toLowerCase()).not.toContain('password')
  })

  it('non-admin seller is forbidden, even with a profile', async () => {
    process.env.DEV_USER_EMAIL = 'amina@example.com'
    const res = await handleApiRequest('GET', '/api/admin/overview', null, headers)
    expect(res.status).toBe(403)
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
  })

  it('lastSeenAt is recorded on sign-in and throttled', async () => {
    const db = await getDb()
    const first = await repo.upsertSellerUser(db, {
      email: 'amina@example.com', authProvider: 'supabase', authSubject: 'sub-amina',
    })
    expect(first.lastSeenAt).toBeTruthy()
    // Backdate beyond the throttle window, sign in again: it refreshes.
    const old = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    await db.query('UPDATE seller_users SET "lastSeenAt" = ? WHERE id = ?', [old, first.id])
    const again = await repo.upsertSellerUser(db, {
      email: 'amina@example.com', authProvider: 'supabase', authSubject: 'sub-amina',
    })
    expect(Date.parse(again.lastSeenAt!)).toBeGreaterThan(Date.parse(old))
  })

  it('seeded super-admin is the only initial admin; personal email denied', async () => {
    const res = await handleApiRequest('GET', '/api/admin/admins', null, headers)
    expect(res.status).toBe(200)
    const body = res.body as { me: { email: string; role: string }
      admins: { email: string; role: string }[]; audit: unknown[] }
    expect(body.me).toEqual({ email: 'biznaajih@gmail.com', role: 'super_admin' })
    expect(body.admins).toEqual([
      expect.objectContaining({ email: 'biznaajih@gmail.com', role: 'super_admin' })])
    process.env.DEV_USER_EMAIL = 'naajihibnsiraj@gmail.com'
    expect((await handleApiRequest('GET', '/api/admin/overview', null, headers)).status).toBe(403)
    expect((await handleApiRequest('GET', '/api/admin/feedback', null, headers)).status).toBe(403)
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
  })

  it('super-admin grants/revokes admin by email, with audit log', async () => {
    const grant = await handleApiRequest('POST', '/api/admin/admins',
      { email: 'Amina@Example.com' }, headers)
    expect(grant.status).toBe(201)
    expect((grant.body as { admin: { email: string; role: string } }).admin)
      .toMatchObject({ email: 'amina@example.com', role: 'admin' })
    // Idempotent re-grant: no duplicate, no second audit entry.
    const again = await handleApiRequest('POST', '/api/admin/admins',
      { email: 'amina@example.com' }, headers)
    expect(again.status).toBe(200)
    expect((again.body as { already: boolean }).already).toBe(true)

    // Granted admin can view the dashboard + feedback…
    process.env.DEV_USER_EMAIL = 'amina@example.com'
    expect((await handleApiRequest('GET', '/api/admin/overview', null, headers)).status).toBe(200)
    expect((await handleApiRequest('GET', '/api/admin/feedback', null, headers)).status).toBe(200)
    // …but cannot assign or revoke roles, and cannot remove the super-admin.
    expect((await handleApiRequest('POST', '/api/admin/admins',
      { email: 'newbie@example.com' }, headers)).status).toBe(403)
    expect((await handleApiRequest('DELETE',
      '/api/admin/admins/biznaajih%40gmail.com', null, headers)).status).toBe(403)
    expect((await handleApiRequest('DELETE',
      '/api/admin/admins/amina%40example.com', null, headers)).status).toBe(403)

    // Super-admin cannot be revoked even by the super-admin.
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    expect((await handleApiRequest('DELETE',
      '/api/admin/admins/biznaajih%40gmail.com', null, headers)).status).toBe(403)
    // Revoking a non-admin is a 404; revoking the admin works and locks her out.
    expect((await handleApiRequest('DELETE',
      '/api/admin/admins/newbie%40example.com', null, headers)).status).toBe(404)
    expect((await handleApiRequest('DELETE',
      '/api/admin/admins/amina%40example.com', null, headers)).status).toBe(200)
    process.env.DEV_USER_EMAIL = 'amina@example.com'
    expect((await handleApiRequest('GET', '/api/admin/overview', null, headers)).status).toBe(403)

    // Audit log records exactly one grant + one revoke, actor + target.
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    const res = await handleApiRequest('GET', '/api/admin/admins', null, headers)
    const body = res.body as { admins: { email: string }[]
      audit: { actorEmail: string; targetEmail: string; action: string }[] }
    expect(body.admins.map((a) => a.email)).toEqual(['biznaajih@gmail.com'])
    expect(body.audit).toHaveLength(2)
    expect(body.audit.map((a) => [a.action, a.actorEmail, a.targetEmail]))
      .toEqual(expect.arrayContaining([
        ['revoke', 'biznaajih@gmail.com', 'amina@example.com'],
        ['grant', 'biznaajih@gmail.com', 'amina@example.com'],
      ]))
  })

  it('/api/me exposes adminRole only to admins (drives the Admin button)', async () => {
    // Super-admin sees their role…
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    const me = await handleApiRequest('GET', '/api/me', null, headers)
    expect(me.status).toBe(200)
    expect((me.body as { adminRole: string | null }).adminRole).toBe('super_admin')
    // …a regular seller gets null, so no button renders for them.
    process.env.DEV_USER_EMAIL = 'amina@example.com'
    const sellerMe = await handleApiRequest('GET', '/api/me', null, headers)
    expect((sellerMe.body as { adminRole: string | null }).adminRole).toBeNull()
    // Someone newly made admin sees 'admin' straight away, even with no
    // business profile yet; revoking returns them to null.
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    await handleApiRequest('POST', '/api/admin/admins',
      { email: 'newbie@example.com' }, headers)
    process.env.DEV_USER_EMAIL = 'newbie@example.com'
    const adminMe = await handleApiRequest('GET', '/api/me', null, headers)
    expect((adminMe.body as { adminRole: string | null }).adminRole).toBe('admin')
    expect((adminMe.body as { profile: unknown }).profile).toBeNull()
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    await handleApiRequest('DELETE',
      '/api/admin/admins/newbie%40example.com', null, headers)
    process.env.DEV_USER_EMAIL = 'newbie@example.com'
    const revokedMe = await handleApiRequest('GET', '/api/me', null, headers)
    expect((revokedMe.body as { adminRole: string | null }).adminRole).toBeNull()
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
  })

  it('grant validates the email', async () => {
    const res = await handleApiRequest('POST', '/api/admin/admins',
      { email: 'not-an-email' }, headers)
    expect(res.status).toBe(400)
  })
})
