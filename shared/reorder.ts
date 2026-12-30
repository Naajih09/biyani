/** Reorder reminders: velocity-aware, honest (only recorded sales). */
export interface ReorderProduct {
  id: string; name: string; unit: string; costKobo: number
  stockQty: number; lowStockThreshold: number
}
export interface ReorderSuggestion {
  productId: string; name: string; unit: string; stockQty: number
  lowStockThreshold: number; soldLast14Days: number; dailyRate: number
  daysCover: number | null; suggestedQty: number; estimatedCostKobo: number
  urgency: 'out' | 'low' | 'soon'; reason: string; message: string
}
export function reorderSuggestions(
  products: ReorderProduct[], soldByProduct: Record<string, number>, coverDays = 14,
): ReorderSuggestion[] {
  const out: ReorderSuggestion[] = []
  for (const p of products) {
    const sold = Math.max(0, soldByProduct[p.id] ?? 0)
    const dailyRate = sold / 14
    const daysCover = dailyRate > 0 ? Math.floor(p.stockQty / dailyRate) : null
    const low = p.stockQty <= p.lowStockThreshold
    const soon = daysCover !== null && daysCover <= 7
    if (!low && !soon) continue
    const target = Math.max(p.lowStockThreshold * 2, Math.ceil(dailyRate * coverDays))
    const suggestedQty = Math.max(1, Math.ceil(target - p.stockQty))
    const urgency = p.stockQty <= 0 ? 'out' : low ? 'low' : 'soon'
    const reason = urgency === 'out' ? 'Out of stock'
      : daysCover !== null ? `About ${daysCover} day${daysCover === 1 ? '' : 's'} of stock left at recent sales pace`
      : `At or below your low-stock level (${p.lowStockThreshold} ${p.unit})`
    out.push({
      productId: p.id, name: p.name, unit: p.unit, stockQty: p.stockQty,
      lowStockThreshold: p.lowStockThreshold, soldLast14Days: sold,
      dailyRate: Math.round(dailyRate * 100) / 100, daysCover, suggestedQty,
      estimatedCostKobo: Math.round(suggestedQty * p.costKobo), urgency, reason,
      message: `Hello, please I want to reorder ${suggestedQty} ${p.unit} of ${p.name}. Please confirm price and availability. Thank you.`,
    })
  }
  const rank = { out: 0, low: 1, soon: 2 }
  return out.sort((a, b) => rank[a.urgency] - rank[b.urgency]
    || (a.daysCover ?? 999) - (b.daysCover ?? 999) || a.name.localeCompare(b.name))
}
