import { beforeAll, describe, expect, it } from 'vitest'
import { reorderSuggestions } from '../shared/reorder.js'
import { getDb, resetDbForTests } from './db.js'
import * as repo from './repository.js'

describe('reorder reminders', () => {
  it('flags out/low/soon with velocity-based quantity and cost', () => {
    const s = reorderSuggestions([
      { id: 'a', name: 'Rice', unit: 'bag', costKobo: 5000000, stockQty: 0, lowStockThreshold: 5 },
      { id: 'b', name: 'Oil', unit: 'litre', costKobo: 200000, stockQty: 20, lowStockThreshold: 5 },
      { id: 'c', name: 'Soap', unit: 'piece', costKobo: 50000, stockQty: 100, lowStockThreshold: 5 },
    ], { a: 28, b: 70, c: 14 })
    expect(s.map((x) => x.productId)).toEqual(['a', 'b'])
    expect(s[0].urgency).toBe('out')
    expect(s[0].suggestedQty).toBe(28) // 2/day x 14 days
    expect(s[0].estimatedCostKobo).toBe(28 * 5000000)
    expect(s[1].daysCover).toBe(4)
    expect(s[1].message).toContain('reorder')
  })
  it('low stock with no sales still reminds from threshold', () => {
    const s = reorderSuggestions(
      [{ id: 'x', name: 'Sugar', unit: 'kg', costKobo: 100000, stockQty: 2, lowStockThreshold: 5 }], {})
    expect(s[0].suggestedQty).toBe(8)
    expect(s[0].daysCover).toBeNull()
  })
})

describe('receipt approval queue', () => {
  let ownerId = ''
  beforeAll(async () => {
    await resetDbForTests(':memory:')
    const db = await getDb()
    const user = await repo.upsertSellerUser(db, {
      email: `queue-${Date.now()}@example.com`, authProvider: 'dev',
      authSubject: `local-dev:queue-${Date.now()}`,
    })
    ownerId = user.id
  })
  const photo = (desc: string, kobo: number) => ({
    kind: 'expense', refId: null, fileName: 'r.jpg', mimeType: 'image/jpeg',
    sizeBytes: 24, dataUrl: 'data:image/jpeg;base64,' + Buffer.from('x').toString('base64'),
    ocrEngine: 'manual', status: 'pending', draftCategory: 'stock',
    draftDescription: desc, draftAmountKobo: kobo, draftMethod: 'cash',
  })
  it('approve creates expense once, idempotent, reject blocks books', async () => {
    const db = await getDb()
    const p1 = await repo.addReceiptPhoto(db, ownerId, photo('Delivery expense', 48500000))
    expect((await repo.listReceiptQueue(db, ownerId)).length).toBe(1)
    const before = (await repo.listExpenses(db, ownerId)).length
    const r1 = await repo.approveReceipt(db, ownerId, p1.id)
    expect(r1?.alreadyApproved).toBe(false)
    const r2 = await repo.approveReceipt(db, ownerId, p1.id)
    expect(r2?.alreadyApproved).toBe(true)
    expect((await repo.listExpenses(db, ownerId)).length).toBe(before + 1)
    expect((await repo.listReceiptQueue(db, ownerId)).length).toBe(0)

    const p2 = await repo.addReceiptPhoto(db, ownerId, photo('Delivery expense', 48500000))
    const q = await repo.listReceiptQueue(db, ownerId)
    expect(q[0].duplicateWarning).toBe(true)
    await repo.rejectReceipt(db, ownerId, p2.id)
    await expect(repo.approveReceipt(db, ownerId, p2.id)).rejects.toThrow(/rejected/)
    expect((await repo.listExpenses(db, ownerId)).length).toBe(before + 1)
  })
  it('books summary carries reorder + pending count', async () => {
    const db = await getDb()
    const prod = await repo.createProduct(db, ownerId, {
      name: 'Queue Rice', unit: 'bag', costKobo: 100000, sellKobo: 150000,
      stockQty: 1, lowStockThreshold: 5,
    })
    const summary = await repo.booksSummary(db, ownerId)
    expect(summary.reorder.some((r) => r.productId === prod.id)).toBe(true)
    expect(typeof summary.pendingReceipts).toBe('number')
  })
})
