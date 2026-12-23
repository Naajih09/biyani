import { formatNaira } from './money.js'

/**
 * Customer-facing WhatsApp messages in English, Nigerian Pidgin, Hausa,
 * Yoruba and Igbo — Biyani's wedge. Polite, short, one clear ask, always
 * with the link. Wording is plain market language (tone marks omitted, as
 * sellers type); native-speaker review of ALL non-English strings is
 * required before paid launch (see README).
 */

export type Lang = 'en' | 'pcm' | 'ha' | 'yo' | 'ig'

export const LANG_LABELS: Record<Lang, string> = {
  en: 'English',
  pcm: 'Pidgin',
  ha: 'Hausa',
  yo: 'Yoruba',
  ig: 'Igbo',
}

export interface MessageContext {
  businessName: string
  customerName: string
  invoiceNumber: string
  totalKobo: number
  discountKobo?: number
  balanceKobo: number
  dueDate: string | null
  link: string
}

function due(ctx: MessageContext, lang: Lang): string {
  if (!ctx.dueDate) return ''
  if (lang === 'yo') return ` Ojo isanwo: ${ctx.dueDate}.`
  if (lang === 'ig') return ` Ubochi ugwo: ${ctx.dueDate}.`
  if (lang === 'ha') return ` Ranar biya: ${ctx.dueDate}.`
  if (lang === 'pcm') return ` Make you pay before ${ctx.dueDate}.`
  return ` Due ${ctx.dueDate}.`
}

function discountNote(ctx: MessageContext, lang: Lang): string {
  if (!ctx.discountKobo) return ''
  const d = formatNaira(ctx.discountKobo)
  if (lang === 'yo') return ` (idinku ${d} ti wa ninu re)`
  if (lang === 'ig') return ` (mbelata ${d} di na ya)`
  if (lang === 'ha') return ` (an rage ${d})`
  if (lang === 'pcm') return ` (we don remove discount ${d})`
  return ` (discount of ${d} already deducted)`
}

export function invoiceMessage(ctx: MessageContext, lang: Lang): string {
  const total = formatNaira(ctx.totalKobo) + discountNote(ctx, lang)
  if (lang === 'yo')
    return `E ku ojo ${ctx.customerName}, eyi ni iwe owo yin lati ${ctx.businessName}: ${ctx.invoiceNumber}, apapo ${total}.${due(ctx, lang)} E wo ki e san nibi: ${ctx.link} E seun!`
  if (lang === 'ig')
    return `Ndewo ${ctx.customerName}, nke a bu akwukwo ugwo gi site na ${ctx.businessName}: ${ctx.invoiceNumber}, ngukota ${total}.${due(ctx, lang)} Lee ma kwuo ebe a: ${ctx.link} Daalu!`
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, ga rasitin sayayyarka daga ${ctx.businessName}: ${ctx.invoiceNumber}, jimilla ${total}.${due(ctx, lang)} Duba ka biya a nan: ${ctx.link} Na gode!`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, na your bill from ${ctx.businessName} be this: ${ctx.invoiceNumber}, total na ${total}.${due(ctx, lang)} See am and pay here: ${ctx.link} Thank you!`
  return `Hello ${ctx.customerName}, here is your invoice from ${ctx.businessName}: ${ctx.invoiceNumber}, total ${total}.${due(ctx, lang)} View and pay here: ${ctx.link} Thank you!`
}

export function reminderMessage(ctx: MessageContext, lang: Lang): string {
  const balance = formatNaira(ctx.balanceKobo)
  if (lang === 'yo')
    return `E ku ojo ${ctx.customerName}, iranleti kekere lati ${ctx.businessName}: owo to ku lori ${ctx.invoiceNumber} je ${balance}.${due(ctx, lang)} E le san nibi: ${ctx.link} Ti e ba ti san tele, e foju fo eyi. E seun!`
  if (lang === 'ig')
    return `Ndewo ${ctx.customerName}, obere ncheta site na ${ctx.businessName}: ego foduru na ${ctx.invoiceNumber} bu ${balance}.${due(ctx, lang)} I nwere ike ikwu ebe a: ${ctx.link} O buru na i kwuru ugwo na mbu, leghara nke a anya. Daalu!`
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, tunatarwa ce daga ${ctx.businessName}: sauran kudin ${ctx.invoiceNumber} shi ne ${balance}.${due(ctx, lang)} Za ka iya biya a nan: ${ctx.link} Idan ka riga ka biya, ka yi watsi da wannan. Na gode!`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, small reminder from ${ctx.businessName}: balance for ${ctx.invoiceNumber} na ${balance}.${due(ctx, lang)} You fit pay here: ${ctx.link} If you don pay already, no vex, ignore this message. Thank you!`
  return `Hello ${ctx.customerName}, a gentle reminder from ${ctx.businessName}: the balance on ${ctx.invoiceNumber} is ${balance}.${due(ctx, lang)} You can pay here: ${ctx.link} If you have already paid, please ignore this. Thank you!`
}

export function receiptMessage(ctx: MessageContext, lang: Lang): string {
  const total = formatNaira(ctx.totalKobo)
  if (lang === 'yo')
    return `E ku ojo ${ctx.customerName}, a ti gba isanwo pipe fun ${ctx.invoiceNumber} (${total}). Risiti yin niyi: ${ctx.link} E seun fun rira lati ${ctx.businessName}!`
  if (lang === 'ig')
    return `Ndewo ${ctx.customerName}, anyi anatala ugwo zuru ezu maka ${ctx.invoiceNumber} (${total}). Risiti gi bu nke a: ${ctx.link} Daalu maka izuta ahia na ${ctx.businessName}!`
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, mun karbi cikakken kudin ${ctx.invoiceNumber} (${total}). Ga rasitinka: ${ctx.link} Na gode da sayayya a ${ctx.businessName}!`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, we don receive full payment for ${ctx.invoiceNumber} (${total}). Your receipt dey here: ${ctx.link} Thank you for buying from ${ctx.businessName}!`
  return `Hello ${ctx.customerName}, we have received full payment for ${ctx.invoiceNumber} (${total}). Your receipt: ${ctx.link} Thank you for buying from ${ctx.businessName}!`
}
