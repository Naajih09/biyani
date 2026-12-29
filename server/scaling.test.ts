import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests, type SqlDb } from './db.js'
import * as repo from './repository.js'

describe('scaling hot spots', () => {
  let db: SqlDb
  let ownerId = ''
  beforeAll(async () => {
    db = await resetDbForTests(':memory:')
    const user = await repo.upsertSellerUser(db, {
      email: 'scaling@test.local', authProvider: 'dev', authSubject: 'local-dev:scaling@test.local',
    })
    ownerId = user.id
    const customer = await repo.upsertCustomer(db, ownerId, 'Aisha', '08031234567')
    for (let i = 0; i < 25; i++) {
      await repo.createInvoice(db, ownerId, {
        customerId: customer.id, customerName: 'Aisha',
        items: [{ description: 'Rice', quantity: 1, unitPriceKobo: 1000, lineTotalKobo: 1000 }],
        totalKobo: 1000, dueDate: null, note: null,
      })
    }
    // 1,005 sales today: past the old 1,000-row JS aggregation cap.
    const today = repo.today()
    for (let i = 0; i < 1005; i++) {
      await db.query(
        `INSERT INTO seller_sales (id,"ownerId","totalKobo","costKobo","paidKobo",method,source,"soldAt","createdAt")
         VALUES (?,?,100,40,100,'cash','manual',?,?)`,
        [`sale-${i}`, ownerId, `${today}T10:00:00.000Z`, `${today}T10:00:00.000Z`])
    }
  })

  it('listInvoices is batched (4 queries, not 1 + 3 per invoice)', async () => {
    let queries = 0
    const counting: SqlDb = {
      dialect: db.dialect,
      query: async (sql, params) => { queries++; return db.query(sql, params) },
      close: () => db.close(),
    }
    const invoices = await repo.listInvoices(counting, ownerId)
    expect(invoices).toHaveLength(25)
    expect(invoices[0].items).toHaveLength(1)
    expect(queries).toBeLessThanOrEqual(4)
  })

  it('listInvoices pagination is opt-in and bounded', async () => {
    const page = await repo.listInvoices(db, ownerId, 10, 10)
    expect(page).toHaveLength(10)
  })

  it('books aggregation is exact past 1,000 rows', async () => {
    const summary = await repo.booksSummary(db, ownerId)
    expect(summary.today.saleCount).toBe(1005)
    expect(summary.today.salesKobo).toBe(100500)
    expect(summary.today.netProfitKobo).toBe(60300)
    const totals = await repo.dayTotals(db, ownerId, repo.today())
    expect(totals).toMatchObject({ recordedSalesKobo: 100500, saleCount: 1005 })
  })
})
