/**
 * Money — integer kobo everywhere (₦1 = 100 kobo). No floats near money:
 * amounts enter as naira strings/numbers at the API edge and are converted
 * once, here. Totals, balances and statuses are always derived, never stored
 * redundantly (invoice total is stored as a snapshot of its items).
 */

export interface InvoiceItemInput {
  description: string
  quantity: number
  unitPriceKobo: number
}

export function nairaToKobo(naira: number): number {
  if (!Number.isFinite(naira)) throw new Error('Amount must be a number')
  return Math.round(naira * 100)
}

export function formatNaira(kobo: number): string {
  const sign = kobo < 0 ? '-' : ''
  const abs = Math.abs(kobo)
  const naira = Math.floor(abs / 100)
  const rem = abs % 100
  const grouped = naira.toLocaleString('en-NG')
  return rem === 0 ? `${sign}₦${grouped}` : `${sign}₦${grouped}.${String(rem).padStart(2, '0')}`
}

export function lineTotalKobo(item: InvoiceItemInput): number {
  return Math.round(item.quantity * item.unitPriceKobo)
}

export function invoiceTotalKobo(items: InvoiceItemInput[]): number {
  return items.reduce((sum, item) => sum + lineTotalKobo(item), 0)
}

/**
 * Discount deducted from the invoice subtotal — either a fixed naira amount
 * or a percentage of the subtotal, never both. The payable total must stay
 * above ₦0, so a discount may not swallow the whole subtotal.
 */
export function discountKoboFor(
  subtotalKobo: number,
  input: { discountNaira?: number | null; discountPercent?: number | null },
): { discountKobo: number; error: string | null } {
  const amount = input.discountNaira ?? 0
  const percent = input.discountPercent ?? 0
  if (amount > 0 && percent > 0)
    return { discountKobo: 0, error: 'Choose either a discount amount or a discount %, not both' }
  if (percent < 0 || percent > 100)
    return { discountKobo: 0, error: 'Discount % must be between 0 and 100' }
  const discountKobo = percent > 0
    ? Math.round((subtotalKobo * percent) / 100)
    : nairaToKobo(amount)
  if (discountKobo < 0) return { discountKobo: 0, error: 'Discount cannot be below ₦0' }
  if (discountKobo >= subtotalKobo && subtotalKobo > 0)
    return { discountKobo: 0, error: 'Discount must be less than the subtotal' }
  return { discountKobo, error: null }
}

export type InvoiceStatus = 'unpaid' | 'part_paid' | 'paid' | 'overdue' | 'void'

export interface InvoiceMath {
  subtotalKobo: number
  discountKobo: number
  totalKobo: number
  paidKobo: number
  balanceKobo: number
  status: InvoiceStatus
  isOverdue: boolean
}

export function invoiceMath(
  totalKobo: number,
  paymentsKobo: number[],
  dueDate: string | null,
  today: string,
  discountKobo = 0,
  voided = false,
): InvoiceMath {
  const paidKobo = paymentsKobo.reduce((a, b) => a + b, 0)
  // A voided (cancelled) invoice owes nothing and is never overdue/paid.
  const balanceKobo = voided ? 0 : Math.max(0, totalKobo - paidKobo)
  const isOverdue = !voided && balanceKobo > 0 && !!dueDate && dueDate < today
  const status: InvoiceStatus = voided
    ? 'void'
    : balanceKobo === 0 ? 'paid' : isOverdue ? 'overdue' : paidKobo > 0 ? 'part_paid' : 'unpaid'
  return { subtotalKobo: totalKobo + discountKobo, discountKobo, totalKobo, paidKobo, balanceKobo, status, isOverdue }
}

/** A payment may not exceed the outstanding balance (no silent overpayment). */
export function validatePayment(balanceKobo: number, amountKobo: number): string | null {
  if (!Number.isInteger(amountKobo) || amountKobo <= 0) return 'Payment amount must be above ₦0'
  if (balanceKobo <= 0) return 'This invoice is already fully paid'
  if (amountKobo > balanceKobo)
    return `Payment is more than the balance of ${formatNaira(balanceKobo)}`
  return null
}

/** Normalise a Nigerian WhatsApp number to wa.me international format. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, '')
  if (/^234[789]\d{9}$/.test(digits)) return digits
  if (/^0[789]\d{9}$/.test(digits)) return `234${digits.slice(1)}`
  if (/^[789]\d{9}$/.test(digits)) return `234${digits}`
  return null
}

export function waLink(phoneIntl: string, message: string): string {
  return `https://wa.me/${phoneIntl}?text=${encodeURIComponent(message)}`
}
