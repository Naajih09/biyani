import { describe, expect, it } from 'vitest'
import { parseAmountToken, parseInvoiceNote, normaliseDraft } from '../shared/ai-invoice.js'

describe('AI invoice assistant (local NLP engine)', () => {
  it('parses the headline example', () => {
    const d = parseInvoiceNote('Aisha bought 2 bags of rice 85k paid 50k')
    expect(d.customerName).toBe('Aisha')
    expect(d.items).toHaveLength(1)
    expect(d.items[0].quantity).toBe(2)
    expect(d.items[0].description.toLowerCase()).toContain('rice')
    expect(d.totalNaira).toBe(85000)
    expect(d.paidNaira).toBe(50000)
    expect(d.balanceNaira).toBe(35000)
    expect(d.engine).toBe('local-nlp')
    expect(d.confidence).toBeGreaterThan(0.5)
  })

  it('handles each-price, commas and phone', () => {
    const d = parseInvoiceNote('Musa ordered 3 cartons of noodles at 12k each, 2 packs of sugar 4500, phone 08031234567')
    expect(d.customerName).toBe('Musa')
    expect(d.customerWhatsapp).toBe('08031234567')
    expect(d.totalNaira).toBe(36000 + 4500)
  })

  it('handles Pidgin', () => {
    const d = parseInvoiceNote('Chidi don buy 5 pairs of shoes 60k, don pay 20k')
    expect(d.language).toBe('pcm')
    expect(d.totalNaira).toBe(60000)
    expect(d.paidNaira).toBe(20000)
    expect(d.balanceNaira).toBe(40000)
  })

  it('handles Hausa markers', () => {
    const d = parseInvoiceNote('Fatima ta saya buhu 2 na shinkafa 90000, ta biya 40000')
    expect(d.language).toBe('ha')
    expect(d.paidNaira).toBe(40000)
    expect(d.totalNaira).toBe(90000)
  })

  it('warns instead of inventing missing fields', () => {
    const d = parseInvoiceNote('2 bags of rice')
    expect(d.customerName).toBeNull()
    expect(d.warnings.length).toBeGreaterThan(0)
  })

  it('amount tokens', () => {
    expect(parseAmountToken('85k')).toBe(85000)
    expect(parseAmountToken('₦1.5m')).toBe(1500000)
    expect(parseAmountToken('12,500')).toBe(12500)
    expect(parseAmountToken('abc')).toBeNull()
  })

  it('validates LLM drafts and rejects garbage', () => {
    const ok = normaliseDraft({
      customerName: 'Aisha', items: [{ description: 'Rice', quantity: 2, unitPriceNaira: 42500 }],
      paidNaira: 50000, language: 'en',
    })
    expect(ok?.engine).toBe('llm')
    expect(ok?.totalNaira).toBe(85000)
    expect(normaliseDraft({ items: [] })).toBeNull()
    expect(normaliseDraft('nope')).toBeNull()
  })
})
