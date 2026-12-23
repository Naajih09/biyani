import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'
import { answerQuestion, classifyQuestion, reconcileDay, type AskData } from '../shared/ask-books.js'

const data: AskData = {
  sales: [
    { customerName: 'Aisha', totalKobo: 17000000, costKobo: 12000000, paidKobo: 10000000, soldAt: '2026-12-23T10:00:00Z' },
    { customerName: null, totalKobo: 500000, costKobo: 300000, paidKobo: 500000, soldAt: '2026-12-22T10:00:00Z' },
  ],
  expenses: [{ category: 'transport', description: 'To market', amountKobo: 500000, spentAt: '2026-12-23T11:00:00Z' }],
  products: [
    { name: 'Rice bag', unit: 'bag', costKobo: 6000000, sellKobo: 8500000, stockQty: 1, lowStockThreshold: 2 },
    { name: 'Oil', unit: 'litre', costKobo: 200000, sellKobo: 300000, stockQty: 20, lowStockThreshold: 5 },
  ],
  items: [
    { description: 'Rice bag', quantity: 2, lineTotalKobo: 17000000, soldAt: '2026-12-23T10:00:00Z' },
    { description: 'Oil', quantity: 2, lineTotalKobo: 500000, soldAt: '2026-12-22T10:00:00Z' },
  ],
  debtors: [{ customerName: 'Aisha', balanceKobo: 7000000 }],
}

describe('ask-your-books (deterministic, multilingual)', () => {
  it('classifies EN/Pidgin/Hausa questions', () => {
    expect(classifyQuestion('How much did I sell this week?')).toBe('sales')
    expect(classifyQuestion('Who dey owe me?')).toBe('debtors')
    expect(classifyQuestion('Wetin sell pass?')).toBe('top_products')
    expect(classifyQuestion('Nawa riba ta yau?')).toBe('profit')
    expect(classifyQuestion('What is running low?')).toBe('low_stock')
    expect(classifyQuestion('Tell me a joke')).toBe('unknown')
  })
  it('answers from records only, in the asker language', () => {
    const week = answerQuestion('How much did I sell this week?', data, '2026-12-23')
    expect(week.facts).toMatchObject({ salesKobo: 17500000, saleCount: 2 })
    expect(week.engine).toBe('records')
    const owe = answerQuestion('Who dey owe me?', data, '2026-12-23')
    expect(owe.language).toBe('pcm')
    expect(owe.answer).toContain('Aisha')
    expect(owe.facts.debtorsKobo).toBe(7000000)
    const top = answerQuestion('Wetin sell pass?', data, '2026-12-23')
    expect(top.facts.topProduct).toBe('Rice bag')
    const profit = answerQuestion('Nawa riba ta yau?', data, '2026-12-23')
    expect(profit.language).toBe('ha')
    expect(profit.facts.netProfitKobo).toBe(4500000)
    const unknown = answerQuestion('Tell me a joke', data, '2026-12-23')
    expect(unknown.intent).toBe('unknown')
    expect(unknown.answer).toContain('own records')
  })
})

describe('day-close reconciliation', () => {
  it('balanced / extra / short with integer kobo', () => {
    const base = { recordedSalesKobo: 17000000, recordedCollectedKobo: 10000000, expensesKobo: 500000 }
    expect(reconcileDay({ cashKobo: 4000000, transferKobo: 6000000, posKobo: 0, ...base }))
      .toMatchObject({ countedKobo: 10000000, gapKobo: 0, status: 'balanced' })
    const extra = reconcileDay({ cashKobo: 12000000, transferKobo: 0, posKobo: 0, ...base })
    expect(extra).toMatchObject({ gapKobo: 2000000, status: 'extra_money' })
    expect(extra.message).toContain('forgot to record')
    expect(reconcileDay({ cashKobo: 9000000, transferKobo: 0, posKobo: 0, ...base }).status).toBe('short')
  })
})

describe('phase 2 API (SQLite, dev auth)', () => {
  const headers = { host: 'biyani.test', 'x-forwarded-proto': 'https' }
  const today = new Date().toISOString().slice(0, 10)
  // 1x1 transparent PNG
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII='
  let photoId = ''

  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'phase2@test.local'
    delete process.env.GEMINI_API_KEY
    delete process.env.GROQ_API_KEY
    await resetDbForTests(':memory:')
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Phase2 Shop', whatsapp: '08031234567', bankName: 'GTBank',
      accountNumber: '0123456789', accountName: 'P2', language: 'en',
    }, headers)
    await handleApiRequest('POST', '/api/sales', {
      customerName: 'Aisha',
      items: [{ description: 'Rice bag', quantity: 2, unitPriceNaira: 85000, unitCostNaira: 60000 }],
      paidNaira: 100000, method: 'transfer',
    }, headers)
  })

  it('day-close compares counted vs recorded and upserts per date', async () => {
    const preview = await handleApiRequest('GET', `/api/day-close/${today}`, undefined, headers)
    expect(preview.status).toBe(200)
    expect((preview.body as { totals: { recordedCollectedKobo: number } }).totals.recordedCollectedKobo)
      .toBe(10000000)

    const close = await handleApiRequest('POST', '/api/day-close', {
      closeDate: today, cashNaira: 20000, transferNaira: 100000,
    }, headers)
    expect(close.status).toBe(201)
    const c = (close.body as { close: { gapKobo: number; status: string; message: string } }).close
    expect(c).toMatchObject({ gapKobo: 2000000, status: 'extra_money' })
    expect(c.message).toContain('forgot to record')

    const again = await handleApiRequest('POST', '/api/day-close', {
      closeDate: today, cashNaira: 0, transferNaira: 100000,
    }, headers)
    expect((again.body as { close: { status: string } }).close.status).toBe('balanced')
    const list = await handleApiRequest('GET', '/api/day-closes', undefined, headers)
    expect((list.body as { closes: unknown[] }).closes.length).toBe(1)

    const future = await handleApiRequest('POST', '/api/day-close', {
      closeDate: '2999-01-01', cashNaira: 1,
    }, headers)
    expect(future.status).toBe(400)
  })

  it('ask endpoint answers debtors/top from own data', async () => {
    const ask = await handleApiRequest('POST', '/api/books/ask', { question: 'Wetin sell pass?' }, headers)
    expect(ask.status).toBe(200)
    const a = (ask.body as { answer: { facts: { topProduct: string }; engine: string } }).answer
    expect(a.facts.topProduct).toBe('Rice bag')
    expect(a.engine).toBe('records')
  })

  it('receipt photo: honest manual OCR, save/list/view/delete, ownership', async () => {
    const extract = await handleApiRequest('POST', '/api/receipts/extract',
      { dataUrl: png, fileName: 'r.png' }, headers)
    expect(extract.status).toBe(200)
    const draft = (extract.body as { draft: { engine: string; amountNaira: number | null; note: string } }).draft
    expect(draft.engine).toBe('manual')
    expect(draft.amountNaira).toBeNull()
    expect(draft.note).toContain('nothing was read automatically')

    const exp = await handleApiRequest('POST', '/api/expenses', {
      category: 'transport', description: 'Receipt expense', amountNaira: 3000,
    }, headers)
    const expId = (exp.body as { expense: { id: string } }).expense.id
    const saved = await handleApiRequest('POST', '/api/receipts', {
      dataUrl: png, fileName: 'r.png', kind: 'expense', refId: expId, ocrEngine: 'manual',
    }, headers)
    expect(saved.status).toBe(201)
    photoId = (saved.body as { photo: { id: string } }).photo.id
    expect((saved.body as { photo: Record<string, unknown> }).photo.dataUrl).toBeUndefined()

    const bad = await handleApiRequest('POST', '/api/receipts', {
      dataUrl: 'data:text/html;base64,PGI+', fileName: 'x.html',
    }, headers)
    expect(bad.status).toBe(400)

    process.env.DEV_USER_EMAIL = 'intruder2@test.local'
    await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Intruder', whatsapp: '08099998888', bankName: 'OPay',
      accountNumber: '9876543210', accountName: 'X', language: 'en',
    }, headers)
    expect((await handleApiRequest('GET', `/api/receipts/${photoId}`, undefined, headers)).status).toBe(404)
    expect((await handleApiRequest('DELETE', `/api/receipts/${photoId}`, undefined, headers)).status).toBe(404)
    process.env.DEV_USER_EMAIL = 'phase2@test.local'

    const view = await handleApiRequest('GET', `/api/receipts/${photoId}`, undefined, headers)
    expect((view.body as { photo: { dataUrl: string } }).photo.dataUrl).toBe(png)
    const books = await handleApiRequest('GET', '/api/books', undefined, headers)
    expect((books.body as { photos: unknown[]; closes: unknown[] }).photos.length).toBe(1)
    expect((books.body as { closes: unknown[] }).closes.length).toBe(1)
    expect((await handleApiRequest('DELETE', `/api/receipts/${photoId}`, undefined, headers)).status).toBe(200)
  })
})
