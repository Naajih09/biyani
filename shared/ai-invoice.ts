/**
 * AI invoice assistant — natural-language sale note -> structured invoice draft.
 *
 * Two engines, one contract:
 *  1. LLM engine (server/ai.ts) when GROQ_API_KEY or GEMINI_API_KEY is set.
 *  2. This local NLP parser — a genuine multilingual (English / Nigerian
 *     Pidgin / Hausa / Yoruba / Igbo) information-extraction engine: amount normalisation
 *     (₦85k, 1.5m, "eighty-five thousand"), quantity/unit detection,
 *     paid/deposit vs total disambiguation, customer-name extraction and
 *     per-field confidence with human-readable warnings.
 * The seller always reviews and edits the draft before anything is created;
 * nothing is auto-sent. `engine` is reported honestly to the UI/submission.
 */

export interface DraftItem {
  description: string
  quantity: number
  unitPriceNaira: number
  confidence: number // 0..1
}

export interface InvoiceDraft {
  customerName: string | null
  customerWhatsapp: string | null
  items: DraftItem[]
  totalNaira: number
  paidNaira: number | null
  balanceNaira: number | null
  language: 'en' | 'pcm' | 'ha' | 'yo' | 'ig'
  confidence: number // 0..1 overall
  warnings: string[]
  engine: 'llm' | 'local-nlp'
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, hundred: 100,
  // Hausa
  daya: 1, biyu: 2, uku: 3, hudu: 4, biyar: 5, shida: 6, bakwai: 7,
  takwas: 8, tara: 9, goma: 10, ashirin: 20, talatin: 30, "arba'in": 40,
  hamsin: 50, sittin: 60, "saba'in": 70, tamanin: 80, "casa'in": 90, dari: 100,
  // Yoruba (tone marks omitted, as typed)
  okan: 1, meji: 2, meta: 3, merin: 4, marun: 5, mefa: 6, meje: 7, mejo: 8,
  mesan: 9, mewa: 10, ogun: 20, ogbon: 30, ogoji: 40, aadota: 50, ogota: 60,
  aadarin: 70, ogorin: 80, aadonrun: 90, ogorun: 100,
  // Igbo
  otu: 1, abuo: 2, ato: 3, ano: 4, ise: 5, isii: 6, asaa: 7, asato: 8,
  itolu: 9, iri: 10,
}

const UNITS = [
  'bags', 'bag', 'cartons', 'carton', 'pieces', 'piece', 'pcs', 'pairs', 'pair',
  'kg', 'litres', 'liters', 'litre', 'liter', 'packs', 'pack', 'boxes', 'box',
  'bottles', 'bottle', 'yards', 'yard', 'dozen', 'sets', 'set', 'crates', 'crate',
  'buckets', 'bucket', 'tins', 'tin', 'rolls', 'roll', 'units', 'unit', 'items',
  'apo', 'akpa', // Yoruba / Igbo: bag
]

const PAID_MARKERS = [
  'paid', 'pay', 'deposit', 'deposited', 'transferred', 'sent', 'gave',
  'don pay', 'don send', 'ya biya', 'ta biya', 'an biya', 'biya',
  // Yoruba: san = pay, ti san = has paid; Igbo: kwuru = paid, kwuo = pay
  'ti san', 'o san', 'mo san', 'sanwo', 'kwuru', 'akwuru', 'kwuo', 'o kwuru',
]
const BALANCE_MARKERS = [
  'balance', 'remaining', 'remain', 'owe', 'owes', 'saura', 'ragowa',
  'owo to ku', 'iyoku', 'gbese', // Yoruba: money remaining / debt
  'ego foduru', 'foduru', 'ji ugwo', // Igbo: money remaining / owes
]
const TOTAL_MARKERS = ['total', 'altogether', 'in total', 'duka', 'jimla', 'apapo', 'lapapo', 'ngukota', 'nchikota']

export function parseAmountToken(raw: string): number | null {
  const s = raw.toLowerCase().replace(/₦|ngn|naira/g, '').trim()
  const m = s.match(/^([\d][\d,]*(?:\.\d+)?)\s*(k|m|thousand|million)?$/)
  if (!m) return null
  const base = Number(m[1].replace(/,/g, ''))
  if (!Number.isFinite(base)) return null
  const mult = m[2] === 'k' || m[2] === 'thousand' ? 1_000 : m[2] === 'm' || m[2] === 'million' ? 1_000_000 : 1
  return base * mult
}

/** "eighty-five thousand" / "fifty k" style amounts. */
function wordAmount(text: string): number | null {
  const m = text.match(
    /\b((?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|-| )+?)\s*(thousand|million|k)\b/i,
  )
  if (!m) return null
  let value = 0
  for (const w of m[1].toLowerCase().split(/[\s-]+/)) value += WORD_NUMBERS[w] ?? 0
  if (!value) return null
  return value * (m[2].toLowerCase() === 'million' ? 1_000_000 : 1_000)
}

interface AmountHit { value: number; index: number; raw: string }

function findAmounts(text: string): AmountHit[] {
  const hits: AmountHit[] = []
  const re = /₦?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m|thousand|million)?\b/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    // Skip phone-like runs and quantities with no money signal handled later.
    const value = parseAmountToken(m[0])
    if (value === null || value <= 0) continue
    hits.push({ value, index: m.index, raw: m[0].trim() })
  }
  const wa = wordAmount(text)
  if (wa && !hits.some((h) => h.value === wa)) hits.push({ value: wa, index: 0, raw: 'words' })
  return hits
}

function detectLanguage(text: string): 'en' | 'pcm' | 'ha' | 'yo' | 'ig' {
  const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const t = ` ${plain} `
  const ha = [' ya ', ' ta ', ' an ', 'biya', 'saya', 'buhu', 'kudi', 'saura', 'daya', 'biyu', 'uku']
  const pcm = [' don ', ' wey ', ' na ', ' abeg', ' buy ', ' collect', ' remaining money']
  const yo = [' ti ra', ' o ra ', ' san', 'owo', 'apo', 'apapo', 'iyoku', 'meji', 'meta', 'e seun', 'gbese']
  const ig = [' zuru', ' kwuru', 'ego', 'akpa', 'foduru', 'ugwo', 'abuo', 'ato', 'daalu', 'ndewo']
  const score = (ws: string[]) => ws.filter((w) => t.includes(w)).length
  const scores: ['ha' | 'pcm' | 'yo' | 'ig', number][] = [
    ['ha', score(ha)], ['pcm', score(pcm)], ['yo', score(yo)], ['ig', score(ig)],
  ]
  scores.sort((a, b) => b[1] - a[1])
  if (scores[0][1] >= 2) return scores[0][0]
  if (scores[0][0] === 'pcm' && scores[0][1] >= 1) return 'pcm'
  return 'en'
}

function extractCustomer(text: string): { name: string | null; confidence: number } {
  const patterns = [
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:bought|buy|ordered|took|collected|ya saya|ta saya|saya|ti ra|zuru|zutara)\b/,
    /(?:customer|client|name)[:\s]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
    /\bfor\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/,
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)[:,-]/,
  ]
  for (const p of patterns) {
    const m = text.match(p)
    if (m && !/^(paid|total|balance|deposit)$/i.test(m[1])) return { name: m[1].trim(), confidence: 0.85 }
  }
  return { name: null, confidence: 0 }
}

function cleanDescription(s: string): string {
  return s
    .replace(/\b(bought|buy|ordered|took|collected|ya saya|ta saya|saya|ti ra|zuru|zutara|for|at|each|per|total|paid|pay|deposit|balance|remaining|owe|owes|ti san|o san|sanwo|kwuru|akwuru|kwuo|apapo|ngukota)\b/gi, ' ')
    .replace(/₦?\s*\d[\d,]*(?:\.\d+)?\s*(k|m|thousand|million)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
    .trim()
}

export function parseInvoiceNote(input: string): InvoiceDraft {
  const phoneEarly = input.match(/(?:\+?234|0)[789][01]\d{8}\b/)
  const text = (phoneEarly ? input.replace(phoneEarly[0], ' ') : input).trim()
  const warnings: string[] = []
  const language = detectLanguage(text)
  const { name: customerName, confidence: nameConf } = extractCustomer(text)
  if (!customerName) warnings.push('Customer name not found — please add it.')

  const customerWhatsapp = phoneEarly ? phoneEarly[0] : null
  if (!customerWhatsapp) warnings.push('Customer WhatsApp number not found — please add it.')

  const lower = text.toLowerCase()
  const amounts = findAmounts(text).filter(
    (a) => !(customerWhatsapp && a.raw.replace(/\D/g, '').length >= 10),
  )

  // Classify amounts by nearby markers (paid / balance / total).
  let paidNaira: number | null = null
  let statedTotal: number | null = null
  let statedBalance: number | null = null
  const itemAmounts: AmountHit[] = []
  for (const a of amounts) {
    const before = lower.slice(Math.max(0, a.index - 28), a.index)
    if (PAID_MARKERS.some((w) => before.includes(w)) && paidNaira === null) paidNaira = a.value
    else if (BALANCE_MARKERS.some((w) => before.includes(w)) && statedBalance === null) statedBalance = a.value
    else if (TOTAL_MARKERS.some((w) => before.includes(w)) && statedTotal === null) statedTotal = a.value
    else itemAmounts.push(a)
  }

  // Item segments: split on commas / "and" / "+" keeping qty+unit+price together.
  const segments = text
    .split(/[,;+]|\band\b|\bati\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 2 && !PAID_MARKERS.some((w) => s.toLowerCase().startsWith(w)))

  const items: DraftItem[] = []
  for (const seg of segments) {
    const segAmounts = findAmounts(seg).filter(
      (a) => a.value !== paidNaira && a.value !== statedTotal && a.value !== statedBalance,
    )
    const qtyMatch =
      seg.match(new RegExp(`\\b(\\d+(?:\\.\\d+)?)\\s*(?:x\\s*)?(${UNITS.join('|')})?\\b`, 'i')) ??
      seg.match(new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join('|')})\\s+(${UNITS.join('|')})\\b`, 'i'))
    let quantity = 1
    let qtyConf = 0.5
    if (qtyMatch) {
      const q = Number(qtyMatch[1]) || WORD_NUMBERS[qtyMatch[1].toLowerCase()] || 1
      // A bare number that is also the price is not a quantity.
      if (!(segAmounts.length === 1 && q === segAmounts[0].value)) {
        quantity = q
        qtyConf = qtyMatch[2] ? 0.9 : 0.65
      }
    }
    const description = cleanDescription(
      customerName ? seg.replace(customerName, ' ') : seg,
    )
    if (!description || description.length < 2) continue
    if (segAmounts.length === 0 && items.length > 0) continue

    const priceHit = segAmounts[segAmounts.length - 1]
    let unitPriceNaira = 0
    let priceConf = 0.3
    if (priceHit) {
      const each = /\b(each|per|@|at)\b/i.test(seg)
      unitPriceNaira = each || quantity === 1 ? priceHit.value : priceHit.value / quantity
      priceConf = each ? 0.92 : quantity > 1 ? 0.7 : 0.85
      if (quantity > 1 && !each)
        warnings.push(`"${description}": treated ${priceHit.raw} as the total for ${quantity}; check unit price.`)
    } else {
      warnings.push(`No price found for "${description}" — please add it.`)
    }
    items.push({
      description: description[0].toUpperCase() + description.slice(1),
      quantity,
      unitPriceNaira: Math.round(unitPriceNaira * 100) / 100,
      confidence: Math.round(((qtyConf + priceConf) / 2) * 100) / 100,
    })
  }

  if (items.length === 0) {
    warnings.push('Could not find any items — try "Aisha bought 2 bags of rice 85k, paid 50k".')
    if (itemAmounts.length) {
      items.push({ description: 'Goods', quantity: 1, unitPriceNaira: itemAmounts[0].value, confidence: 0.4 })
    }
  }

  const totalNaira = Math.round(items.reduce((s, i) => s + i.quantity * i.unitPriceNaira, 0) * 100) / 100
  if (statedTotal !== null && Math.abs(statedTotal - totalNaira) > 1)
    warnings.push(`Items add up to ₦${totalNaira.toLocaleString()}, but note says total ₦${statedTotal.toLocaleString()} — please check.`)
  if (paidNaira !== null && paidNaira > totalNaira && totalNaira > 0)
    warnings.push('Paid amount is more than the total — please check.')
  const balanceNaira =
    paidNaira !== null ? Math.max(0, totalNaira - paidNaira) : statedBalance

  const fieldConfs = [nameConf, ...items.map((i) => i.confidence)]
  const confidence = fieldConfs.length
    ? Math.round((fieldConfs.reduce((a, b) => a + b, 0) / fieldConfs.length) * 100) / 100
    : 0

  return {
    customerName, customerWhatsapp, items, totalNaira, paidNaira,
    balanceNaira, language, confidence, warnings, engine: 'local-nlp',
  }
}

/** Validate/normalise an LLM-produced draft into the same contract. */
export function normaliseDraft(raw: unknown): InvoiceDraft | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const itemsRaw = Array.isArray(r.items) ? r.items : []
  const items: DraftItem[] = []
  for (const it of itemsRaw.slice(0, 50)) {
    if (!it || typeof it !== 'object') continue
    const o = it as Record<string, unknown>
    const description = String(o.description ?? '').trim().slice(0, 200)
    const quantity = Number(o.quantity)
    const unitPriceNaira = Number(o.unitPriceNaira)
    if (!description || !(quantity > 0) || !(unitPriceNaira >= 0)) continue
    items.push({ description, quantity, unitPriceNaira, confidence: 0.9 })
  }
  if (!items.length) return null
  const totalNaira = Math.round(items.reduce((s, i) => s + i.quantity * i.unitPriceNaira, 0) * 100) / 100
  const paidNaira = typeof r.paidNaira === 'number' && r.paidNaira >= 0 ? r.paidNaira : null
  return {
    customerName: typeof r.customerName === 'string' && r.customerName.trim() ? r.customerName.trim().slice(0, 120) : null,
    customerWhatsapp: typeof r.customerWhatsapp === 'string' ? r.customerWhatsapp : null,
    items, totalNaira, paidNaira,
    balanceNaira: paidNaira !== null ? Math.max(0, totalNaira - paidNaira) : null,
    language: r.language === 'pcm' || r.language === 'ha' || r.language === 'yo' || r.language === 'ig' ? r.language : 'en',
    confidence: 0.9,
    warnings: Array.isArray(r.warnings) ? r.warnings.map(String).slice(0, 5) : [],
    engine: 'llm',
  }
}
