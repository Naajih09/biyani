import { formatNaira } from './money.js'

/**
 * Customer-facing WhatsApp messages in English, Nigerian Pidgin and Hausa —
 * Biyani's wedge. Polite, short, one clear ask, always with the link.
 * Hausa/Pidgin wording is plain market language; native-speaker review is on
 * the roadmap before paid launch (see README).
 */

export type Lang = 'en' | 'pcm' | 'ha'

export const LANG_LABELS: Record<Lang, string> = {
  en: 'English',
  pcm: 'Pidgin',
  ha: 'Hausa',
}

export interface MessageContext {
  businessName: string
  customerName: string
  invoiceNumber: string
  totalKobo: number
  balanceKobo: number
  dueDate: string | null
  link: string
}

function due(ctx: MessageContext, lang: Lang): string {
  if (!ctx.dueDate) return ''
  if (lang === 'ha') return ` Ranar biya: ${ctx.dueDate}.`
  if (lang === 'pcm') return ` Make you pay before ${ctx.dueDate}.`
  return ` Due ${ctx.dueDate}.`
}

export function invoiceMessage(ctx: MessageContext, lang: Lang): string {
  const total = formatNaira(ctx.totalKobo)
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, ga rasitin sayayyarka daga ${ctx.businessName}: ${ctx.invoiceNumber}, jimilla ${total}.${due(ctx, lang)} Duba ka biya a nan: ${ctx.link} Na gode!`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, na your bill from ${ctx.businessName} be this: ${ctx.invoiceNumber}, total na ${total}.${due(ctx, lang)} See am and pay here: ${ctx.link} Thank you!`
  return `Hello ${ctx.customerName}, here is your invoice from ${ctx.businessName}: ${ctx.invoiceNumber}, total ${total}.${due(ctx, lang)} View and pay here: ${ctx.link} Thank you!`
}

export function reminderMessage(ctx: MessageContext, lang: Lang): string {
  const balance = formatNaira(ctx.balanceKobo)
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, tunatarwa ce daga ${ctx.businessName}: sauran kudin ${ctx.invoiceNumber} shi ne ${balance}.${due(ctx, lang)} Za ka iya biya a nan: ${ctx.link} Idan ka riga ka biya, ka yi watsi da wannan. Na gode!`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, small reminder from ${ctx.businessName}: balance for ${ctx.invoiceNumber} na ${balance}.${due(ctx, lang)} You fit pay here: ${ctx.link} If you don pay already, no vex, ignore this message. Thank you!`
  return `Hello ${ctx.customerName}, a gentle reminder from ${ctx.businessName}: the balance on ${ctx.invoiceNumber} is ${balance}.${due(ctx, lang)} You can pay here: ${ctx.link} If you have already paid, please ignore this. Thank you!`
}

export function receiptMessage(ctx: MessageContext, lang: Lang): string {
  const total = formatNaira(ctx.totalKobo)
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, mun karbi cikakken kudin ${ctx.invoiceNumber} (${total}). Ga rasitinka: ${ctx.link} Na gode da sayayya a ${ctx.businessName}!`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, we don receive full payment for ${ctx.invoiceNumber} (${total}). Your receipt dey here: ${ctx.link} Thank you for buying from ${ctx.businessName}!`
  return `Hello ${ctx.customerName}, we have received full payment for ${ctx.invoiceNumber} (${total}). Your receipt: ${ctx.link} Thank you for buying from ${ctx.businessName}!`
}
