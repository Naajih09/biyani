/**
 * Phase 3: proof pack, credit-readiness indicator, pricing advisor.
 * Pure + deterministic, integer kobo. Everything is computed from the
 * seller's own Biyani records — no invented scores, no external data.
 * The credit-readiness indicator is a transparent record-keeping gauge,
 * explicitly NOT a lender decision or a bureau credit score.
 */
import { formatNaira } from './money.js'
import { stockValueKobo } from './ledger.js'

export interface ProofSale { totalKobo: number; costKobo: number; paidKobo: number; soldAt: string }
export interface ProofExpense { amountKobo: number; spentAt: string }
export interface ProofProduct {
  id?: string; name: string; unit: string; costKobo: number; sellKobo: number
  stockQty: number; lowStockThreshold: number
}
export interface ProofInvoice {
  totalKobo: number; paidKobo: number; balanceKobo: number; status: string; createdAt: string
}
export interface ProofData {
  businessName: string
  sales: ProofSale[]
  expenses: ProofExpense[]
  products: ProofProduct[]
  invoices: ProofInvoice[]
  dayCloses: { closeDate: string; status: string }[]
}

export interface MonthRow {
  month: string // YYYY-MM
  salesKobo: number; collectedKobo: number; expensesKobo: number
  netProfitKobo: number; saleCount: number
}

export interface CreditFactor {
  key: 'months_active' | 'consistency' | 'collection' | 'completeness'
  label: string
  points: number
  maxPoints: number
  explanation: string
}

export interface CreditReadiness {
  score: number // 0-100
  band: 'not_enough_records' | 'building' | 'growing' | 'strong'
  bandLabel: string
  factors: CreditFactor[]
  disclaimer: string
}

export const CREDIT_DISCLAIMER =
  'This is a record-keeping indicator from your own Biyani books only. ' +
  'It is not a lender decision, not a credit bureau score, and does not guarantee any loan.'

const monthOf = (iso: string) => iso.slice(0, 7)
const dateOf = (iso: string) => iso.slice(0, 10)

/** Whole calendar months from first record month to generated month, inclusive. */
export function monthsActive(firstDate: string | null, generatedAt: string): number {
  if (!firstDate) return 0
  const [fy, fm] = monthOf(firstDate).split('-').map(Number)
  const [gy, gm] = monthOf(generatedAt).split('-').map(Number)
  return Math.max(1, (gy - fy) * 12 + (gm - fm) + 1)
}

export function monthlyHistory(data: ProofData, generatedAt: string, months = 6): MonthRow[] {
  const rows: MonthRow[] = []
  const [gy, gm] = monthOf(generatedAt).split('-').map(Number)
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(gy, gm - 1 - i, 1))
    const month = d.toISOString().slice(0, 7)
    const sales = data.sales.filter((s) => monthOf(s.soldAt) === month)
    const expensesKobo = data.expenses
      .filter((e) => monthOf(e.spentAt) === month)
      .reduce((a, e) => a + Number(e.amountKobo), 0)
    const salesKobo = sales.reduce((a, s) => a + Number(s.totalKobo), 0)
    const costKobo = sales.reduce((a, s) => a + Number(s.costKobo), 0)
    rows.push({
      month,
      salesKobo,
      collectedKobo: sales.reduce((a, s) => a + Number(s.paidKobo), 0),
      expensesKobo,
      netProfitKobo: salesKobo - costKobo - expensesKobo,
      saleCount: sales.length,
    })
  }
  return rows
}

export function creditReadiness(data: ProofData, generatedAt: string): CreditReadiness {
  const saleDates = data.sales.map((s) => dateOf(s.soldAt)).sort()
  const firstDate = saleDates[0] ?? null
  const months = monthsActive(firstDate, generatedAt)

  // 1) Months active: full marks at 6+ months of records.
  const monthsPoints = Math.round((Math.min(months, 6) / 6) * 25)

  // 2) Consistency: share of the last 8 calendar weeks (incl. current) with ≥1 sale.
  const gen = new Date(`${dateOf(generatedAt)}T00:00:00Z`)
  let activeWeeks = 0
  for (let w = 0; w < 8; w++) {
    const end = new Date(gen); end.setUTCDate(gen.getUTCDate() - w * 7)
    const start = new Date(end); start.setUTCDate(end.getUTCDate() - 6)
    const from = start.toISOString().slice(0, 10)
    const to = end.toISOString().slice(0, 10)
    if (saleDates.some((d) => d >= from && d <= to)) activeWeeks += 1
  }
  const consistencyPoints = Math.round((activeWeeks / 8) * 25)

  // 3) Collection: collected ÷ invoiced/sold value across sales ledger.
  const totalSold = data.sales.reduce((a, s) => a + Number(s.totalKobo), 0)
  const totalCollected = data.sales.reduce((a, s) => a + Number(s.paidKobo), 0)
  const collectionRate = totalSold > 0 ? totalCollected / totalSold : 0
  const collectionPoints = Math.round(collectionRate * 25)

  // 4) Completeness: four record-keeping habits, ~6 points each.
  const salesWithCost = data.sales.filter((s) => Number(s.costKobo) > 0).length
  const checks = [
    { ok: data.products.length > 0, label: 'products/stock listed' },
    { ok: data.sales.length > 0 && salesWithCost / data.sales.length >= 0.5, label: 'cost recorded on most sales (profit is real, not guessed)' },
    { ok: data.expenses.length > 0, label: 'expenses recorded' },
    { ok: data.dayCloses.length > 0, label: 'at least one day-close done' },
  ]
  const completenessPoints = Math.round((checks.filter((c) => c.ok).length / checks.length) * 25)

  const factors: CreditFactor[] = [
    {
      key: 'months_active', label: 'Months of records', points: monthsPoints, maxPoints: 25,
      explanation: firstDate
        ? `Records since ${firstDate} — ${months} month${months === 1 ? '' : 's'} (full marks at 6).`
        : 'No sales recorded yet.',
    },
    {
      key: 'consistency', label: 'Sales consistency', points: consistencyPoints, maxPoints: 25,
      explanation: `Sales recorded in ${activeWeeks} of the last 8 weeks.`,
    },
    {
      key: 'collection', label: 'Money collected', points: collectionPoints, maxPoints: 25,
      explanation: totalSold > 0
        ? `${Math.round(collectionRate * 100)}% of sold value collected (${formatNaira(totalCollected)} of ${formatNaira(totalSold)}).`
        : 'No sales value recorded yet.',
    },
    {
      key: 'completeness', label: 'Records completeness', points: completenessPoints, maxPoints: 25,
      explanation: checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.label}`).join(' · '),
    },
  ]
  const score = factors.reduce((a, f) => a + f.points, 0)
  const band: CreditReadiness['band'] =
    data.sales.length < 3 ? 'not_enough_records'
    : score >= 75 ? 'strong'
    : score >= 50 ? 'growing'
    : 'building'
  const bandLabel = {
    not_enough_records: 'Not enough records yet',
    building: 'Building',
    growing: 'Growing',
    strong: 'Strong records',
  }[band]
  return { score, band, bandLabel, factors, disclaimer: CREDIT_DISCLAIMER }
}

export interface ProofPackSnapshot {
  version: 1
  businessName: string
  generatedAt: string
  firstRecordDate: string | null
  monthsActive: number
  totals: {
    salesKobo: number; collectedKobo: number; outstandingKobo: number
    costKobo: number; expensesKobo: number; netProfitKobo: number
    saleCount: number; expenseCount: number
  }
  monthly: MonthRow[]
  debtors: {
    invoiceCount: number; paidInvoiceCount: number; partPaidCount: number
    invoicedKobo: number; invoiceCollectedKobo: number; invoiceOutstandingKobo: number
    collectionRatePercent: number | null
  }
  stock: { productCount: number; stockValueKobo: number; lowStockCount: number }
  dayCloses: { count: number; balancedCount: number }
  credit: CreditReadiness
  note: string
}

export function buildProofPack(data: ProofData, generatedAt: string): ProofPackSnapshot {
  const saleDates = data.sales.map((s) => dateOf(s.soldAt)).sort()
  const firstRecordDate = saleDates[0] ?? null
  const salesKobo = data.sales.reduce((a, s) => a + Number(s.totalKobo), 0)
  const collectedKobo = data.sales.reduce((a, s) => a + Number(s.paidKobo), 0)
  const costKobo = data.sales.reduce((a, s) => a + Number(s.costKobo), 0)
  const expensesKobo = data.expenses.reduce((a, e) => a + Number(e.amountKobo), 0)
  const invoicedKobo = data.invoices.reduce((a, i) => a + Number(i.totalKobo), 0)
  const invoiceCollectedKobo = data.invoices.reduce((a, i) => a + Number(i.paidKobo), 0)
  return {
    version: 1,
    businessName: data.businessName,
    generatedAt,
    firstRecordDate,
    monthsActive: monthsActive(firstRecordDate, generatedAt),
    totals: {
      salesKobo, collectedKobo, outstandingKobo: Math.max(0, salesKobo - collectedKobo),
      costKobo, expensesKobo, netProfitKobo: salesKobo - costKobo - expensesKobo,
      saleCount: data.sales.length, expenseCount: data.expenses.length,
    },
    monthly: monthlyHistory(data, generatedAt),
    debtors: {
      invoiceCount: data.invoices.length,
      paidInvoiceCount: data.invoices.filter((i) => Number(i.balanceKobo) <= 0 && Number(i.totalKobo) > 0).length,
      partPaidCount: data.invoices.filter((i) => Number(i.paidKobo) > 0 && Number(i.balanceKobo) > 0).length,
      invoicedKobo, invoiceCollectedKobo,
      invoiceOutstandingKobo: data.invoices.reduce((a, i) => a + Number(i.balanceKobo), 0),
      collectionRatePercent: invoicedKobo > 0
        ? Math.round((invoiceCollectedKobo / invoicedKobo) * 1000) / 10 : null,
    },
    stock: {
      productCount: data.products.length,
      stockValueKobo: stockValueKobo(data.products),
      lowStockCount: data.products.filter((p) => Number(p.stockQty) <= Number(p.lowStockThreshold)).length,
    },
    dayCloses: {
      count: data.dayCloses.length,
      balancedCount: data.dayCloses.filter((c) => c.status === 'balanced').length,
    },
    credit: creditReadiness(data, generatedAt),
    note:
      'Dated snapshot generated by the seller from their own Biyani records. ' +
      'Figures are as recorded by the business; Biyani does not audit them. ' +
      'This pack can feed a Verifi claim or a NaajihBiz pitch as supporting evidence.',
  }
}

// ---- Pricing advisor ----

export interface PriceSuggestion {
  costKobo: number
  fixedFeesKobo: number
  targetMarginPercent: number
  feePercent: number
  exactPriceKobo: number
  suggestedPriceKobo: number // rounded up to nearest ₦10
  profitPerUnitKobo: number // at suggested price, after % fees and fixed fees
  actualMarginPercent: number
  explanation: string
}

/**
 * Price so that, after percentage fees (payment/commission) and fixed
 * per-unit fees (transport, packaging), the seller keeps targetMarginPercent
 * of the selling price as profit: price = (cost + fixed) / (1 − margin − fee).
 */
export function suggestPrice(input: {
  costKobo: number; targetMarginPercent: number
  feePercent?: number; fixedFeesKobo?: number
}): PriceSuggestion {
  const costKobo = Math.round(input.costKobo)
  const fixedFeesKobo = Math.round(input.fixedFeesKobo ?? 0)
  const margin = input.targetMarginPercent
  const fee = input.feePercent ?? 0
  if (costKobo < 0 || fixedFeesKobo < 0) throw new Error('Cost and fees cannot be negative')
  if (margin < 0 || fee < 0) throw new Error('Margin and fee percent cannot be negative')
  if (margin + fee >= 95) throw new Error('Margin + fees must be under 95% of the price')
  if (costKobo + fixedFeesKobo <= 0) throw new Error('Enter a cost above ₦0')
  const exactPriceKobo = Math.ceil((costKobo + fixedFeesKobo) / (1 - (margin + fee) / 100))
  const suggestedPriceKobo = Math.ceil(exactPriceKobo / 1000) * 1000 // nearest ₦10 up
  const feeKobo = Math.round((suggestedPriceKobo * fee) / 100)
  const profitPerUnitKobo = suggestedPriceKobo - feeKobo - costKobo - fixedFeesKobo
  const actualMarginPercent = Math.round((profitPerUnitKobo / suggestedPriceKobo) * 1000) / 10
  return {
    costKobo, fixedFeesKobo, targetMarginPercent: margin, feePercent: fee,
    exactPriceKobo, suggestedPriceKobo, profitPerUnitKobo, actualMarginPercent,
    explanation:
      `Sell at ${formatNaira(suggestedPriceKobo)}: cost ${formatNaira(costKobo)}` +
      (fixedFeesKobo ? ` + fixed fees ${formatNaira(fixedFeesKobo)}` : '') +
      (fee ? ` + ${fee}% fees (${formatNaira(feeKobo)})` : '') +
      ` leaves ${formatNaira(profitPerUnitKobo)} profit (${actualMarginPercent}% margin).`,
  }
}

export interface ProductMargin {
  productId: string | null
  name: string; unit: string
  costKobo: number; sellKobo: number
  marginPercent: number | null // (sell − cost) ÷ sell
  profitPerUnitKobo: number
  flag: 'ok' | 'low_margin' | 'selling_at_loss' | 'missing_cost' | 'missing_price'
  suggestedPriceKobo: number | null // at target margin, when flagged
}

export function productMargins(
  products: ProofProduct[], targetMarginPercent = 25, lowMarginPercent = 15,
): ProductMargin[] {
  return products.map((p) => {
    const costKobo = Number(p.costKobo); const sellKobo = Number(p.sellKobo)
    const marginPercent = sellKobo > 0
      ? Math.round(((sellKobo - costKobo) / sellKobo) * 1000) / 10 : null
    const flag: ProductMargin['flag'] =
      sellKobo <= 0 ? 'missing_price'
      : costKobo <= 0 ? 'missing_cost'
      : sellKobo <= costKobo ? 'selling_at_loss'
      : (marginPercent ?? 0) < lowMarginPercent ? 'low_margin'
      : 'ok'
    return {
      productId: p.id ?? null, name: p.name, unit: p.unit, costKobo, sellKobo,
      marginPercent, profitPerUnitKobo: sellKobo - costKobo, flag,
      suggestedPriceKobo: flag === 'low_margin' || flag === 'selling_at_loss'
        ? suggestPrice({ costKobo, targetMarginPercent }).suggestedPriceKobo : null,
    }
  }).sort((a, b) => (a.marginPercent ?? -999) - (b.marginPercent ?? -999))
}

// ---- WhatsApp-ready sharing (wa.me tap-to-send; no Business API yet) ----

/** Generic WhatsApp share link — seller picks the chat. */
export function waShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}

export function proofShareMessage(businessName: string, link: string, generatedAt: string): string {
  return (
    `Hello, this is ${businessName}. Here is our Biyani proof pack ` +
    `(sales, profit and payment record, generated ${dateOf(generatedAt)}): ${link}\n` +
    'It is a dated snapshot from our own business records.'
  )
}

export function dailySummaryMessage(input: {
  businessName: string; date: string
  salesKobo: number; collectedKobo: number; expensesKobo: number
  netProfitKobo: number; saleCount: number; outstandingKobo: number
}): string {
  return (
    `${input.businessName} — daily summary ${input.date}\n` +
    `Sales: ${formatNaira(input.salesKobo)} (${input.saleCount} sale${input.saleCount === 1 ? '' : 's'})\n` +
    `Collected: ${formatNaira(input.collectedKobo)}\n` +
    `Expenses: ${formatNaira(input.expensesKobo)}\n` +
    `Profit: ${formatNaira(input.netProfitKobo)}\n` +
    `Customers still owe: ${formatNaira(input.outstandingKobo)}\n` +
    'Recorded with Biyani.'
  )
}
