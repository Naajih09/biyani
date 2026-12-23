/**
 * Phase 2 ask-your-books + day-close reconciliation.
 * Deterministic: every number is computed from the seller's own records.
 * An LLM (when configured) may only classify an unrecognised question into
 * an intent — it never produces numbers. Answers say so.
 */
import { formatNaira } from './money.js'
import { summarisePeriod, weekRange, isLowStock, stockValueKobo } from './ledger.js'

export type AskLang = 'en' | 'pcm' | 'ha' | 'yo' | 'ig'
export type AskIntent =
  | 'sales' | 'profit' | 'expenses' | 'debtors' | 'top_products'
  | 'low_stock' | 'stock_value' | 'collected' | 'unknown'
export type AskPeriod = 'today' | 'yesterday' | 'week' | 'month' | 'all'

export interface AskSale {
  customerName: string | null; totalKobo: number; costKobo: number
  paidKobo: number; soldAt: string
}
export interface AskExpense { category: string; description: string; amountKobo: number; spentAt: string }
export interface AskProduct { name: string; unit: string; costKobo: number; sellKobo: number; stockQty: number; lowStockThreshold: number }
export interface AskItem { description: string; quantity: number; lineTotalKobo: number; soldAt: string }
export interface AskDebtor { customerName: string; balanceKobo: number }
export interface AskData {
  sales: AskSale[]; expenses: AskExpense[]; products: AskProduct[]
  items: AskItem[]; debtors: AskDebtor[]
}
export interface AskAnswer {
  intent: AskIntent; period: AskPeriod; language: AskLang
  answer: string; facts: Record<string, number | string | null>
  engine: 'records' | 'records+llm-classifier'
  suggestions: string[]
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()

export function detectLanguage(q: string): AskLang {
  const t = ` ${norm(q)} `
  const ha = ['nawa', 'sayu', 'sayarwa', 'riba', 'bashi', 'kudi', 'yau', 'jiya', 'mako', 'wata', 'wane', 'kaya', 'kashe', 'karba']
  const pcm = ['wetin', 'dey', 'owe', 'sell pass', 'how much i', 'don', 'wey', 'na who', 'abi', 'chop']
  const yo = ['elo', 'tita', 'ere', 'gbese', 'owo', 'oni', 'ana', 'ose', 'osu', 'inawo', 'o n ta', 'ta ju']
  const ig = ['ego ole', 'ahia', 'uru', 'ugwo', 'taa', 'unyaah', 'izu', 'onwa', 'mmefu', 'recha', 'ji m']
  if (yo.filter((w) => t.includes(w)).length >= 2) return 'yo'
  if (ig.filter((w) => t.includes(w)).length >= 2) return 'ig'
  if (ha.some((w) => t.includes(` ${w}`))) return 'ha'
  if (pcm.some((w) => t.includes(w))) return 'pcm'
  return 'en'
}

export function detectPeriod(q: string): AskPeriod {
  const t = norm(q)
  if (/\b(yesterday|jiya|ana|unyaah)\b/.test(t)) return 'yesterday'
  if (/\b(week|mako|ose|izu|7 days|seven days)\b/.test(t)) return 'week'
  if (/\b(month|wata|osu|onwa|30 days)\b/.test(t)) return 'month'
  if (/\b(all|ever|total|duk)\b/.test(t)) return 'all'
  return 'today'
}

export function classifyQuestion(q: string): AskIntent {
  const t = norm(q)
  if (/(owe|debt|bashi|gbese|ji ugwo|ji m|balance.*customer|customer.*balance|who.*pay.*remain|ta ni o je|onye ji)/.test(t)) return 'debtors'
  if (/(sell pass|best sell|top|most sold|wetin.*sell|wane.*saye|popular|ta ju|recha nke oma|ahia.*ga)/.test(t)) return 'top_products'
  if (/(low stock|running low|finish|kare|restock|stock.*low|kaya.*rage|oja.*din|ngwa.*ebelata)/.test(t)) return 'low_stock'
  if (/(stock value|value.*stock|inventory worth|kaya.*nawa)/.test(t)) return 'stock_value'
  if (/(profit|riba|gain|make.*money|net|\bere\b|\buru\b)/.test(t)) return 'profit'
  if (/(expense|spent|spend|kashe|kudin da ya fita|cost.*run|inawo|mmefu)/.test(t)) return 'expenses'
  if (/(collect|received|karba|cash.*in|paid me|money.*enter|gba owo|natara ego)/.test(t)) return 'collected'
  if (/(sell|sold|sales|sayarwa|sayu|revenue|how much.*make|tita|ire ahia|ahia m|elo.*\bta\b|ego ole.*rere|mo ta)/.test(t)) return 'sales'
  return 'unknown'
}

export function periodRange(period: AskPeriod, todayStr: string): { from: string; to: string } {
  if (period === 'today') return { from: todayStr, to: todayStr }
  if (period === 'yesterday') {
    const d = new Date(`${todayStr}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1)
    const y = d.toISOString().slice(0, 10); return { from: y, to: y }
  }
  if (period === 'week') return weekRange(todayStr)
  if (period === 'month') return { from: `${todayStr.slice(0, 7)}-01`, to: `${todayStr.slice(0, 7)}-31` }
  return { from: '0000-01-01', to: '9999-12-31' }
}

const PERIOD_LABEL: Record<AskLang, Record<AskPeriod, string>> = {
  en: { today: 'today', yesterday: 'yesterday', week: 'this week', month: 'this month', all: 'in total' },
  pcm: { today: 'today', yesterday: 'yesterday', week: 'this week', month: 'this month', all: 'for total' },
  ha: { today: 'yau', yesterday: 'jiya', week: 'wannan mako', month: 'wannan wata', all: 'gaba daya' },
  yo: { today: 'oni', yesterday: 'ana', week: 'ose yii', month: 'osu yii', all: 'lapapo' },
  ig: { today: 'taa', yesterday: 'unyaah', week: 'izu a', month: 'onwa a', all: 'ngukota' },
}

export const ASK_SUGGESTIONS = [
  'How much did I sell this week?',
  'Who dey owe me?',
  'Wetin sell pass?',
  'Nawa riba ta yau?',
  'What is running low?',
  'Elo ni mo ta ni ose yii?',
  'Ego ole ka m rere n\'izu a?',
]

export function answerQuestion(
  question: string, data: AskData, todayStr: string,
  forcedIntent?: AskIntent,
): AskAnswer {
  const language = detectLanguage(question)
  const period = detectPeriod(question)
  const intent = forcedIntent ?? classifyQuestion(question)
  const { from, to } = periodRange(period, todayStr)
  const label = PERIOD_LABEL[language][period]
  const sum = summarisePeriod(data.sales, data.expenses, from, to)
  const base = {
    intent, period, language, suggestions: ASK_SUGGESTIONS,
    engine: (forcedIntent ? 'records+llm-classifier' : 'records') as AskAnswer['engine'],
  }
  const empty = sum.saleCount === 0 && data.sales.length === 0

  switch (intent) {
    case 'sales': {
      const answer = language === 'yo'
        ? `Tita yin ${label}: ${formatNaira(sum.salesKobo)} lati tita ${sum.saleCount}. E ti gba ${formatNaira(sum.collectedKobo)}.`
        : language === 'ig'
          ? `Ire ahia gi ${label}: ${formatNaira(sum.salesKobo)} site na ire ahia ${sum.saleCount}. I natara ${formatNaira(sum.collectedKobo)}.`
          : language === 'ha'
        ? `Sayarwarka ${label}: ${formatNaira(sum.salesKobo)} daga sayarwa ${sum.saleCount}. Ka karba ${formatNaira(sum.collectedKobo)}.`
        : language === 'pcm'
          ? `You sell ${formatNaira(sum.salesKobo)} ${label} (${sum.saleCount} sales). Money wey don enter: ${formatNaira(sum.collectedKobo)}.`
          : `You sold ${formatNaira(sum.salesKobo)} ${label} across ${sum.saleCount} sale${sum.saleCount === 1 ? '' : 's'}. Collected so far: ${formatNaira(sum.collectedKobo)}.`
      return { ...base, answer: empty ? `${answer} No sales recorded yet — record one in Books and ask again.` : answer,
        facts: { salesKobo: sum.salesKobo, collectedKobo: sum.collectedKobo, saleCount: sum.saleCount } }
    }
    case 'profit': {
      const margin = sum.marginPercent !== null ? ` (margin ${sum.marginPercent}%)` : ''
      const answer = language === 'yo'
        ? `Ere yin ${label}: ${formatNaira(sum.netProfitKobo)}${margin}. Tita ${formatNaira(sum.salesKobo)}, owo oja ${formatNaira(sum.costKobo)}, inawo ${formatNaira(sum.expensesKobo)}.`
        : language === 'ig'
          ? `Uru gi ${label}: ${formatNaira(sum.netProfitKobo)}${margin}. Ire ahia ${formatNaira(sum.salesKobo)}, ego ngwa ${formatNaira(sum.costKobo)}, mmefu ${formatNaira(sum.expensesKobo)}.`
          : language === 'ha'
        ? `Ribarka ${label}: ${formatNaira(sum.netProfitKobo)}${margin}. Sayarwa ${formatNaira(sum.salesKobo)}, kudin kaya ${formatNaira(sum.costKobo)}, kashe ${formatNaira(sum.expensesKobo)}.`
        : language === 'pcm'
          ? `Your profit ${label} na ${formatNaira(sum.netProfitKobo)}${margin}. Sales ${formatNaira(sum.salesKobo)}, cost ${formatNaira(sum.costKobo)}, expenses ${formatNaira(sum.expensesKobo)}.`
          : `Your profit ${label} is ${formatNaira(sum.netProfitKobo)}${margin}. Sales ${formatNaira(sum.salesKobo)}, goods cost ${formatNaira(sum.costKobo)}, expenses ${formatNaira(sum.expensesKobo)}.`
      return { ...base, answer, facts: { netProfitKobo: sum.netProfitKobo, grossProfitKobo: sum.grossProfitKobo, marginPercent: sum.marginPercent, salesKobo: sum.salesKobo, expensesKobo: sum.expensesKobo } }
    }
    case 'expenses': {
      const byCat = new Map<string, number>()
      for (const e of data.expenses) {
        const d = e.spentAt.slice(0, 10)
        if (d >= from && d <= to) byCat.set(e.category, (byCat.get(e.category) ?? 0) + Number(e.amountKobo))
      }
      const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([c, v]) => `${c} ${formatNaira(v)}`).join(', ')
      const answer = language === 'yo'
        ? `E na ${formatNaira(sum.expensesKobo)} ${label}${top ? `: ${top}` : ''}.`
        : language === 'ig'
          ? `I mefuru ${formatNaira(sum.expensesKobo)} ${label}${top ? `: ${top}` : ''}.`
          : language === 'ha'
        ? `Ka kashe ${formatNaira(sum.expensesKobo)} ${label}${top ? `: ${top}` : ''}.`
        : language === 'pcm'
          ? `You spend ${formatNaira(sum.expensesKobo)} ${label}${top ? `: ${top}` : ''}.`
          : `You spent ${formatNaira(sum.expensesKobo)} ${label}${top ? `: ${top}` : ''}.`
      return { ...base, answer, facts: { expensesKobo: sum.expensesKobo } }
    }
    case 'collected': {
      const owed = sum.salesKobo - sum.collectedKobo
      const answer = language === 'yo'
        ? `Owo ti e gba ${label}: ${formatNaira(sum.collectedKobo)}. Owo to ku: ${formatNaira(owed)}.`
        : language === 'ig'
          ? `Ego i natara ${label}: ${formatNaira(sum.collectedKobo)}. Ego foduru: ${formatNaira(owed)}.`
          : language === 'pcm'
        ? `Money wey enter ${label}: ${formatNaira(sum.collectedKobo)}. Balance wey remain for those sales: ${formatNaira(owed)}.`
        : language === 'ha'
          ? `Kudin da ka karba ${label}: ${formatNaira(sum.collectedKobo)}. Sauran: ${formatNaira(owed)}.`
          : `You collected ${formatNaira(sum.collectedKobo)} ${label}. Still outstanding on those sales: ${formatNaira(owed)}.`
      return { ...base, answer, facts: { collectedKobo: sum.collectedKobo, outstandingKobo: owed } }
    }
    case 'debtors': {
      const total = data.debtors.reduce((a, d) => a + d.balanceKobo, 0)
      const list = [...data.debtors].sort((a, b) => b.balanceKobo - a.balanceKobo).slice(0, 5)
        .map((d) => `${d.customerName} ${formatNaira(d.balanceKobo)}`).join(', ')
      const answer = data.debtors.length === 0
        ? (language === 'pcm' ? 'Nobody dey owe you. All invoices don clear.' : language === 'ha' ? 'Babu mai binka bashi. Duk an biya.' : language === 'yo' ? 'Ko si eni ti o je yin lowo. Gbogbo iwe owo ti san.' : language === 'ig' ? 'Onweghi onye ji gi ugwo. Akwukwo ugwo niile akwuchala.' : 'Nobody owes you — all invoices are cleared.')
        : language === 'yo'
          ? `Eniyan ${data.debtors.length} je yin ni ${formatNaira(total)} lapapo: ${list}.`
          : language === 'ig'
            ? `Mmadu ${data.debtors.length} ji gi ${formatNaira(total)} ngukota: ${list}.`
            : language === 'pcm'
          ? `${data.debtors.length} people dey owe you ${formatNaira(total)} total: ${list}.`
          : language === 'ha'
            ? `Mutane ${data.debtors.length} na binka ${formatNaira(total)}: ${list}.`
            : `${data.debtors.length} customer${data.debtors.length === 1 ? '' : 's'} owe you ${formatNaira(total)} in total: ${list}.`
      return { ...base, answer, facts: { debtorsKobo: total, debtorCount: data.debtors.length } }
    }
    case 'top_products': {
      const agg = new Map<string, { qty: number; kobo: number }>()
      for (const i of data.items) {
        const d = i.soldAt.slice(0, 10)
        if (d < from || d > to) continue
        const cur = agg.get(i.description) ?? { qty: 0, kobo: 0 }
        cur.qty += Number(i.quantity); cur.kobo += Number(i.lineTotalKobo)
        agg.set(i.description, cur)
      }
      const ranked = [...agg.entries()].sort((a, b) => b[1].kobo - a[1].kobo).slice(0, 3)
      const answer = ranked.length === 0
        ? 'No item sales recorded for that period yet.'
        : language === 'pcm'
          ? `Wetin sell pass ${label}: ${ranked.map(([n, v]) => `${n} (${v.qty}, ${formatNaira(v.kobo)})`).join(', ')}.`
          : `Best sellers ${label}: ${ranked.map(([n, v]) => `${n} (${v.qty} sold, ${formatNaira(v.kobo)})`).join(', ')}.`
      return { ...base, answer, facts: { topProduct: ranked[0]?.[0] ?? null, topProductKobo: ranked[0]?.[1].kobo ?? 0 } }
    }
    case 'low_stock': {
      const low = data.products.filter((p) => isLowStock(p.stockQty, p.lowStockThreshold))
      const answer = low.length === 0
        ? (language === 'pcm' ? 'Nothing dey run low. Stock dey okay.' : 'Nothing is running low — stock levels look fine.')
        : `${language === 'pcm' ? 'These ones dey run low' : 'Running low'}: ${low.map((p) => `${p.name} (${p.stockQty} ${p.unit} left)`).join(', ')}.`
      return { ...base, answer, facts: { lowStockCount: low.length } }
    }
    case 'stock_value': {
      const value = stockValueKobo(data.products)
      return { ...base,
        answer: `Your stock is worth ${formatNaira(value)} at cost across ${data.products.length} product${data.products.length === 1 ? '' : 's'}.`,
        facts: { stockValueKobo: value, productCount: data.products.length } }
    }
    default:
      return { ...base,
        answer: language === 'pcm'
          ? 'I no understand that one yet. Try: "How much I sell this week?", "Who dey owe me?" or "Wetin sell pass?" — I answer from your own records only.'
          : 'I could not match that to your books yet. Try "How much did I sell this week?", "Who owes me?" or "What sold best?" — I answer only from your own records.',
        facts: {} }
  }
}

/** Day-close reconciliation. Counted = cash + transfer (+ POS) seller counted. */
export interface DayCloseInput {
  cashKobo: number; transferKobo: number; posKobo: number
  recordedSalesKobo: number; recordedCollectedKobo: number; expensesKobo: number
}
export interface DayCloseResult extends DayCloseInput {
  countedKobo: number; gapKobo: number
  status: 'balanced' | 'extra_money' | 'short'
  message: string
}
export function reconcileDay(input: DayCloseInput): DayCloseResult {
  const countedKobo = input.cashKobo + input.transferKobo + input.posKobo
  const gapKobo = countedKobo - input.recordedCollectedKobo
  const status = gapKobo === 0 ? 'balanced' : gapKobo > 0 ? 'extra_money' : 'short'
  const message =
    status === 'balanced'
      ? `Balanced. Counted ${formatNaira(countedKobo)} matches recorded collections.`
      : status === 'extra_money'
        ? `${formatNaira(gapKobo)} extra counted vs recorded collections — likely sale(s) you forgot to record. Add them in Books so profit and stock stay right.`
        : `${formatNaira(-gapKobo)} short vs recorded collections — check for expenses paid from the till, part-payments recorded early, or counting error.`
  return { ...input, countedKobo, gapKobo, status, message }
}
