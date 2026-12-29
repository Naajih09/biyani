import { describe, expect, it } from 'vitest'
import {
  debtReminderMessage, depositFirstPodMessage, partPaymentAgreementMessage, transferProofChecklist,
} from '../shared/templates.js'

const ctx = {
  businessName: 'Aisha Fabrics', customerName: 'Bello', invoiceNumber: 'INV-0001',
  totalKobo: 4500000, paidKobo: 1000000, balanceKobo: 3500000, depositKobo: 900000,
  dueDate: '2026-12-31', link: 'https://biyani.example/i/token',
}

describe('complaint fixes: debt reminders', () => {
  it('gentle/firm/final escalate and carry balance + due date', () => {
    expect(debtReminderMessage(ctx, 'en', 'gentle')).toContain('gentle reminder')
    expect(debtReminderMessage(ctx, 'en', 'firm')).toContain('reply with the date')
    expect(debtReminderMessage(ctx, 'en', 'final')).toContain('final reminder')
    for (const tone of ['gentle', 'firm', 'final'] as const) {
      expect(debtReminderMessage(ctx, 'en', tone)).toContain('₦35,000')
      expect(debtReminderMessage(ctx, 'pcm', tone)).toContain('₦35,000')
      expect(debtReminderMessage(ctx, 'ha', tone)).toContain('₦35,000')
    }
  })
})

describe('complaint fixes: agreements', () => {
  it('part-payment agreement states total/paid/balance and asks YES', () => {
    const msg = partPaymentAgreementMessage(ctx, 'en')
    expect(msg).toContain('total ₦45,000')
    expect(msg).toContain('paid so far ₦10,000')
    expect(msg).toContain('balance ₦35,000')
    expect(msg).toContain('not full payment yet')
    expect(msg).toContain('Reply YES')
    expect(partPaymentAgreementMessage(ctx, 'pcm')).toContain('No be full payment yet')
  })
  it('deposit-first POD states deposit and rider balance', () => {
    const msg = depositFirstPodMessage(ctx, 'en')
    expect(msg).toContain('deposit of ₦9,000')
    expect(msg).toContain('balance of ₦36,000')
    expect(msg).toContain('not full payment')
    expect(depositFirstPodMessage(ctx, 'ha')).toContain('₦9,000')
  })
  it('transfer proof checklist rejects screenshots', () => {
    const list = transferProofChecklist('en')
    expect(list[0]).toMatch(/Never trust a screenshot/)
    expect(list.join(' ')).toMatch(/amount matches/)
    expect(transferProofChecklist('pcm')[0]).toMatch(/No trust screenshot/)
    expect(transferProofChecklist('ha').length).toBe(5)
  })
})
