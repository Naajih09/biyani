import { describe, expect, it } from 'vitest'
import { parseInvoiceNote, normaliseDraft } from '../shared/ai-invoice.js'
import { invoiceMessage, reminderMessage, receiptMessage, LANG_LABELS } from '../shared/templates.js'
import { answerQuestion, type AskData } from '../shared/ask-books.js'

const ctx = {
  businessName: 'Aisha Fabrics', customerName: 'Bello', invoiceNumber: 'INV-0001',
  totalKobo: 4500000, balanceKobo: 2000000, dueDate: '2026-12-29',
  link: 'https://biyani.example/i/token',
}

describe('Yoruba + Igbo', () => {
  it('language labels include yo/ig', () => {
    expect(LANG_LABELS.yo).toBe('Yoruba')
    expect(LANG_LABELS.ig).toBe('Igbo')
  })

  it('templates carry amounts and link in yo/ig', () => {
    for (const lang of ['yo', 'ig'] as const) {
      expect(invoiceMessage(ctx, lang)).toContain('₦45,000')
      expect(invoiceMessage(ctx, lang)).toContain(ctx.link)
      expect(reminderMessage(ctx, lang)).toContain('₦20,000')
      expect(receiptMessage(ctx, lang)).toContain('₦45,000')
    }
    expect(reminderMessage(ctx, 'yo')).toContain('owo to ku')
    expect(reminderMessage(ctx, 'ig')).toContain('ego foduru')
  })

  it('parser handles Yoruba markers', () => {
    const d = parseInvoiceNote('Tunde ti ra apo meji iresi 85k, o ti san 50k')
    expect(d.language).toBe('yo')
    expect(d.customerName).toBe('Tunde')
    expect(d.totalNaira).toBe(85000)
    expect(d.paidNaira).toBe(50000)
    expect(d.balanceNaira).toBe(35000)
  })

  it('parser handles Igbo markers', () => {
    const d = parseInvoiceNote('Chiamaka zuru akpa abuo osikapa 85k, o kwuru 50k')
    expect(d.language).toBe('ig')
    expect(d.customerName).toBe('Chiamaka')
    expect(d.totalNaira).toBe(85000)
    expect(d.paidNaira).toBe(50000)
    expect(d.balanceNaira).toBe(35000)
  })

  it('LLM draft language yo/ig survives normalisation', () => {
    const d = normaliseDraft({
      customerName: 'Tunde', items: [{ description: 'Rice', quantity: 2, unitPriceNaira: 42500 }],
      paidNaira: 50000, language: 'yo',
    })
    expect(d?.language).toBe('yo')
  })

  it('ask-your-books answers in Yoruba and Igbo from records', () => {
    const data: AskData = {
      sales: [{ customerName: 'Bello', totalKobo: 1000000, costKobo: 600000, paidKobo: 700000, soldAt: '2026-12-23' }],
      expenses: [], products: [], items: [],
      debtors: [{ customerName: 'Bello', balanceKobo: 300000 }],
    }
    const yo = answerQuestion('Elo ni mo ta ni ose yii?', data, '2026-12-23')
    expect(yo.language).toBe('yo')
    expect(yo.answer).toContain('Tita')
    const ig = answerQuestion("Ego ole ka m rere n'izu a?", data, '2026-12-23')
    expect(ig.language).toBe('ig')
    expect(ig.answer).toContain('Ire ahia')
    const debt = answerQuestion('Ta ni o je mi lowo gbese?', data, '2026-12-23')
    expect(debt.intent).toBe('debtors')
  })
})
