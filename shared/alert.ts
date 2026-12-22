import { formatNaira } from './money.js'

/**
 * Fake-alert checker (lite). Rules-based guidance ONLY — it reads pasted
 * alert text and explains risk signals. It cannot confirm money landed;
 * only the seller's bank app / payment-link dashboard can. The UI says so.
 */

export interface AlertSignal {
  level: 'risk' | 'ok' | 'info'
  text: string
}

export interface AlertCheck {
  verdict: 'high_risk' | 'check_carefully' | 'looks_consistent'
  signals: AlertSignal[]
  amountsFoundKobo: number[]
}

const URGENCY = [
  'urgent', 'immediately', 'now now', 'asap', 'release the goods', 'send the goods',
  'i have paid, send', 'confirm fast', 'no time', 'driver is waiting',
]
const BANK_WORDS = [
  'credit', 'cr ', 'alert', 'balance', 'acct', 'account', 'transfer', 'narration',
  'gtb', 'gtbank', 'access', 'zenith', 'uba', 'firstbank', 'opay', 'palmpay',
  'moniepoint', 'kuda', 'fcmb', 'stanbic', 'wema', 'fidelity', 'union', 'polaris',
]

export function extractAmountsKobo(text: string): number[] {
  const amounts: number[] = []
  const re = /(?:₦|NGN|N)\s?([\d,]+(?:\.\d{1,2})?)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const naira = Number(m[1].replaceAll(',', ''))
    if (Number.isFinite(naira) && naira > 0) amounts.push(Math.round(naira * 100))
  }
  return amounts
}

export function checkAlert(text: string, expectedKobo?: number): AlertCheck {
  const lower = ` ${text.toLowerCase()} `
  const signals: AlertSignal[] = []
  const amounts = extractAmountsKobo(text)

  if (amounts.length === 0)
    signals.push({ level: 'risk', text: 'No amount found in the text. Real bank alerts always show the amount credited.' })

  if (expectedKobo !== undefined && amounts.length > 0) {
    if (amounts.includes(expectedKobo))
      signals.push({ level: 'ok', text: `An amount in the text matches the invoice balance (${formatNaira(expectedKobo)}).` })
    else
      signals.push({
        level: 'risk',
        text: `No amount matches the invoice balance of ${formatNaira(expectedKobo)} (found: ${amounts.map(formatNaira).join(', ')}).`,
      })
  }

  const urgencyHits = URGENCY.filter((w) => lower.includes(w))
  if (urgencyHits.length > 0)
    signals.push({
      level: 'risk',
      text: 'Pressure language detected ("send the goods / confirm fast" style). Scammers rush sellers so they do not check their bank app.',
    })

  const bankHits = BANK_WORDS.filter((w) => lower.includes(w))
  if (bankHits.length === 0)
    signals.push({ level: 'risk', text: 'No bank-alert wording found (credit, balance, account, bank name…). This does not read like a bank alert.' })
  else if (bankHits.length >= 3)
    signals.push({ level: 'ok', text: 'Wording resembles a bank credit alert.' })

  if (/debit|dr\s|withdrawal|you sent|sent to/.test(lower) && !/credit/.test(lower))
    signals.push({ level: 'risk', text: 'This reads like a DEBIT (money leaving an account), not a credit to you.' })

  if (/\b(pending|processing|on hold|reversed|failed)\b/.test(lower))
    signals.push({ level: 'risk', text: 'The text mentions pending/processing/reversed — that is not settled money.' })

  if (!/\d{4,}/.test(text))
    signals.push({ level: 'info', text: 'No account/reference digits found. Real alerts usually carry a reference or masked account number.' })

  signals.push({
    level: 'info',
    text: 'Guidance only: before releasing goods, confirm the credit inside your own bank app or payment-link dashboard — never trust a screenshot or forwarded text alone.',
  })

  const risks = signals.filter((s) => s.level === 'risk').length
  const verdict = risks >= 2 ? 'high_risk' : risks === 1 ? 'check_carefully' : 'looks_consistent'
  return { verdict, signals, amountsFoundKobo: amounts }
}
