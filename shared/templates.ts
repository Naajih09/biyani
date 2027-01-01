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
  paymentAccounts?: { bankName: string; accountNumber: string; accountName: string }[]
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

function paymentAccountsNote(ctx: MessageContext): string {
  const accounts = (ctx.paymentAccounts ?? []).filter((a) => a.accountNumber)
  if (!accounts.length) return ''
  const lines = accounts.map((a, i) =>
    `${i + 1}. ${a.bankName} — ${a.accountNumber} (${a.accountName})`)
  return `\nBank transfer (pay to ${accounts.length > 1 ? 'either account' : 'this account'}):\n${lines.join('\n')}`
}

export function invoiceMessage(ctx: MessageContext, lang: Lang): string {
  const pay = paymentAccountsNote(ctx)
  const total = formatNaira(ctx.totalKobo) + discountNote(ctx, lang)
  if (lang === 'yo')
    return `E ku ojo ${ctx.customerName}, eyi ni iwe owo yin lati ${ctx.businessName}: ${ctx.invoiceNumber}, apapo ${total}.${due(ctx, lang)} E wo ki e san nibi: ${ctx.link} E seun!${pay}`
  if (lang === 'ig')
    return `Ndewo ${ctx.customerName}, nke a bu akwukwo ugwo gi site na ${ctx.businessName}: ${ctx.invoiceNumber}, ngukota ${total}.${due(ctx, lang)} Lee ma kwuo ebe a: ${ctx.link} Daalu!${pay}`
  if (lang === 'ha')
    return `Sannu ${ctx.customerName}, ga rasitin sayayyarka daga ${ctx.businessName}: ${ctx.invoiceNumber}, jimilla ${total}.${due(ctx, lang)} Duba ka biya a nan: ${ctx.link} Na gode!${pay}`
  if (lang === 'pcm')
    return `Hello ${ctx.customerName}, na your bill from ${ctx.businessName} be this: ${ctx.invoiceNumber}, total na ${total}.${due(ctx, lang)} See am and pay here: ${ctx.link} Thank you!${pay}`
  return `Hello ${ctx.customerName}, here is your invoice from ${ctx.businessName}: ${ctx.invoiceNumber}, total ${total}.${due(ctx, lang)} View and pay here: ${ctx.link} Thank you!${pay}`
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

export type ReminderTone = 'gentle' | 'firm' | 'final'

/** Escalating debt-reminder templates. Gentle = existing reminderMessage. */
export function debtReminderMessage(ctx: MessageContext, lang: Lang, tone: ReminderTone): string {
  if (tone === 'gentle') return reminderMessage(ctx, lang)
  const balance = formatNaira(ctx.balanceKobo)
  if (tone === 'firm') {
    if (lang === 'pcm') return `Hello ${ctx.customerName}, na ${ctx.businessName} again. Balance for ${ctx.invoiceNumber} na ${balance}.${due(ctx, lang)} Abeg pay or tell us when you go pay, make we fit plan. Pay here: ${ctx.link} Thank you.`
    if (lang === 'ha') return `Sannu ${ctx.customerName}, ${ctx.businessName} ne kuma. Sauran kudin ${ctx.invoiceNumber} shi ne ${balance}.${due(ctx, lang)} Don Allah ka biya ko ka gaya mana ranar da za ka biya. Biya a nan: ${ctx.link} Na gode.`
    if (lang === 'yo') return `E ku ojo ${ctx.customerName}, ${ctx.businessName} ni. Owo to ku lori ${ctx.invoiceNumber} je ${balance}.${due(ctx, lang)} E jowo e san tabi e so ojo ti e ma san. E san nibi: ${ctx.link} E seun.`
    if (lang === 'ig') return `Ndewo ${ctx.customerName}, ${ctx.businessName} ozo. Ego foduru na ${ctx.invoiceNumber} bu ${balance}.${due(ctx, lang)} Biko kwuo ma obu gwa anyi ubochi i ga-akwu. Kwuo ebe a: ${ctx.link} Daalu.`
    return `Hello ${ctx.customerName}, following up from ${ctx.businessName}: the balance on ${ctx.invoiceNumber} is ${balance}.${due(ctx, lang)} Please pay, or reply with the date you will pay so we can plan. Pay here: ${ctx.link} Thank you.`
  }
  if (lang === 'pcm') return `Hello ${ctx.customerName}, last reminder from ${ctx.businessName}: ${balance} still remain for ${ctx.invoiceNumber}.${due(ctx, lang)} Abeg settle am today or reply make we agree new date. Pay here: ${ctx.link}`
  if (lang === 'ha') return `Sannu ${ctx.customerName}, tunatarwa ta karshe daga ${ctx.businessName}: ${balance} ya rage a ${ctx.invoiceNumber}.${due(ctx, lang)} Don Allah ka biya yau ko ka amsa mu tsayar da sabuwar rana. Biya a nan: ${ctx.link}`
  if (lang === 'yo') return `E ku ojo ${ctx.customerName}, iranleti ikehin lati ${ctx.businessName}: ${balance} si ku lori ${ctx.invoiceNumber}.${due(ctx, lang)} E jowo e san loni tabi e dahun ki a jo yan ojo miran. E san nibi: ${ctx.link}`
  if (lang === 'ig') return `Ndewo ${ctx.customerName}, ncheta ikpeazu site na ${ctx.businessName}: ${balance} foduru na ${ctx.invoiceNumber}.${due(ctx, lang)} Biko kwuo taa ma obu zaa ka anyi kweta ubochi ohuru. Kwuo ebe a: ${ctx.link}`
  return `Hello ${ctx.customerName}, final reminder from ${ctx.businessName}: ${balance} is still outstanding on ${ctx.invoiceNumber}.${due(ctx, lang)} Please settle today, or reply so we can agree a new date. Pay here: ${ctx.link}`
}

export interface AgreementContext extends MessageContext { paidKobo: number }

/** Part-payment agreement both sides confirm before dispatch — no installment ambush. */
export function partPaymentAgreementMessage(ctx: AgreementContext, lang: Lang): string {
  const total = formatNaira(ctx.totalKobo), paid = formatNaira(ctx.paidKobo), balance = formatNaira(ctx.balanceKobo)
  if (lang === 'pcm') return `Hello ${ctx.customerName}, make we agree clear before dispatch — ${ctx.invoiceNumber} from ${ctx.businessName}: total ${total}, you don pay ${paid}, balance na ${balance}.${due(ctx, lang)} No be full payment yet. Reply YES if you agree, then we go dispatch. Details: ${ctx.link}`
  if (lang === 'ha') return `Sannu ${ctx.customerName}, mu tabbatar kafin aika kaya — ${ctx.invoiceNumber} daga ${ctx.businessName}: jimilla ${total}, ka biya ${paid}, sauran ${balance}.${due(ctx, lang)} Wannan ba cikakken biya ba ne tukuna. Amsa EH idan ka yarda, sannan za mu aika. Bayani: ${ctx.link}`
  if (lang === 'yo') return `E ku ojo ${ctx.customerName}, e je ki a jo fidi mule ki a to fi ranse — ${ctx.invoiceNumber} lati ${ctx.businessName}: apapo ${total}, e ti san ${paid}, owo to ku ${balance}.${due(ctx, lang)} Kii se isanwo pipe sibesibe. E dahun BEENI ti e ba gba, a o fi ranse. Alaye: ${ctx.link}`
  if (lang === 'ig') return `Ndewo ${ctx.customerName}, ka anyi kweta tupu izipu — ${ctx.invoiceNumber} site na ${ctx.businessName}: ngukota ${total}, i kwuru ${paid}, ego foduru ${balance}.${due(ctx, lang)} O bubeghi ugwo zuru ezu. Zaa EE ma i kwetara, anyi ezipu. Nkowa: ${ctx.link}`
  return `Hello ${ctx.customerName}, let's agree clearly before dispatch — ${ctx.invoiceNumber} from ${ctx.businessName}: total ${total}, paid so far ${paid}, balance ${balance}.${due(ctx, lang)} This is not full payment yet. Reply YES if you agree and we will dispatch. Details: ${ctx.link}`
}

export interface PodContext extends MessageContext { depositKobo: number }

/** Deposit-first payment-on-delivery guidance message. */
export function depositFirstPodMessage(ctx: PodContext, lang: Lang): string {
  const total = formatNaira(ctx.totalKobo), deposit = formatNaira(ctx.depositKobo)
  const rest = formatNaira(Math.max(0, ctx.totalKobo - ctx.depositKobo))
  if (lang === 'pcm') return `Hello ${ctx.customerName}, for payment on delivery from ${ctx.businessName} (${ctx.invoiceNumber}, total ${total}): first pay deposit ${deposit} to confirm order, then balance ${rest} when rider reach you. Deposit no be full payment. If that one okay, reply YES make we send payment details: ${ctx.link}`
  if (lang === 'ha') return `Sannu ${ctx.customerName}, don biya lokacin isarwa daga ${ctx.businessName} (${ctx.invoiceNumber}, jimilla ${total}): da farko ka biya ajiya ${deposit} don tabbatar da oda, sannan sauran ${rest} idan mai isarwa ya isa. Ajiya ba cikakken biya ba ce. Idan ka yarda, amsa EH: ${ctx.link}`
  if (lang === 'yo') return `E ku ojo ${ctx.customerName}, fun isanwo ni gbigbe de lati ${ctx.businessName} (${ctx.invoiceNumber}, apapo ${total}): e koko san idogo ${deposit} lati fidi oda mule, lehinna ${rest} nigba ti olugbe ba de. Idogo kii se isanwo pipe. Ti o ba dara, e dahun BEENI: ${ctx.link}`
  if (lang === 'ig') return `Ndewo ${ctx.customerName}, maka ugwo mgbe ewetara site na ${ctx.businessName} (${ctx.invoiceNumber}, ngukota ${total}): buru uzo kwuo nkwenye ${deposit} iji gosi na i choro ya, mgbe onye na-ebu rutere kwuo ${rest}. Nkwenye abughi ugwo zuru ezu. Ma o di gi mma, zaa EE: ${ctx.link}`
  return `Hello ${ctx.customerName}, for payment on delivery from ${ctx.businessName} (${ctx.invoiceNumber}, total ${total}): first pay a deposit of ${deposit} to confirm the order, then the balance of ${rest} when the rider arrives. The deposit is not full payment. If that works, reply YES and we will send payment details: ${ctx.link}`
}

/** Transfer-proof checklist — screenshot is never proof. */
export function transferProofChecklist(lang: Lang): string[] {
  if (lang === 'pcm') return [
    'No trust screenshot — open your own bank app.',
    'Check say amount match the invoice balance exactly.',
    'Check sender name and date/time — old receipt no count.',
    'Wait make money show for your balance, no be only alert.',
    'If amount no complete, no release goods — record part payment and agree balance date.',
  ]
  if (lang === 'ha') return [
    'Kada ka yarda da hoton allo — bude app din bankinka.',
    'Duba cewa adadin ya dace da sauran kudin rasiti daidai.',
    'Duba sunan mai aikawa da rana/lokaci — tsohuwar rasiti ba ta aiki.',
    'Jira kudin ya bayyana a ma\'auninka, ba alert kadai ba.',
    'Idan adadin bai cika ba, kada ka saki kaya — rubuta part payment ku tsayar da ranar sauran.',
  ]
  return [
    'Never trust a screenshot — open your own bank app.',
    'Check the amount matches the invoice balance exactly.',
    'Check sender name and date/time — an old receipt does not count.',
    'Wait until the money shows in your balance, not just an alert.',
    'If it is short, do not release goods — record a part payment and agree the balance date.',
  ]
}
