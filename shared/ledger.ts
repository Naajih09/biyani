/** Phase 1 books: sales ledger, expenses, inventory, profit. Integer kobo. */
export interface LedgerSale { totalKobo: number; costKobo: number; paidKobo: number; soldAt: string }
export interface LedgerExpense { amountKobo: number; spentAt: string }
export interface PeriodSummary {
  salesKobo: number; costKobo: number; grossProfitKobo: number
  expensesKobo: number; netProfitKobo: number; marginPercent: number | null
  collectedKobo: number; saleCount: number
}
export function summarisePeriod(sales: LedgerSale[], expenses: LedgerExpense[], fromDate: string, toDate: string): PeriodSummary {
  const inRange = (iso: string) => { const d = iso.slice(0, 10); return d >= fromDate && d <= toDate }
  const s = sales.filter((x) => inRange(x.soldAt))
  const e = expenses.filter((x) => inRange(x.spentAt))
  const salesKobo = s.reduce((a, x) => a + Number(x.totalKobo), 0)
  const costKobo = s.reduce((a, x) => a + Number(x.costKobo), 0)
  const expensesKobo = e.reduce((a, x) => a + Number(x.amountKobo), 0)
  const grossProfitKobo = salesKobo - costKobo
  return {
    salesKobo, costKobo, grossProfitKobo, expensesKobo,
    netProfitKobo: grossProfitKobo - expensesKobo,
    marginPercent: salesKobo > 0 ? Math.round((grossProfitKobo / salesKobo) * 1000) / 10 : null,
    collectedKobo: s.reduce((a, x) => a + Number(x.paidKobo), 0),
    saleCount: s.length,
  }
}
export function isLowStock(stockQty: number, threshold: number): boolean {
  return Number(stockQty) <= Number(threshold)
}
export function stockValueKobo(products: { stockQty: number; costKobo: number }[]): number {
  return products.reduce((a, p) => a + Math.round(Number(p.stockQty) * Number(p.costKobo)), 0)
}
/** Monday-start week containing dateStr (YYYY-MM-DD, UTC-safe). */
export function weekRange(dateStr: string): { from: string; to: string } {
  const d = new Date(`${dateStr}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7
  const from = new Date(d); from.setUTCDate(d.getUTCDate() - dow)
  const to = new Date(from); to.setUTCDate(from.getUTCDate() + 6)
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}
export const EXPENSE_CATEGORIES = ['stock','transport','rent','fuel','data','staff','packaging','fees','other'] as const
