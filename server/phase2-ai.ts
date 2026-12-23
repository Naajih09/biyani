/**
 * Phase 2 optional AI helpers — honest engines.
 * - Ask-your-books: LLM may ONLY classify an unrecognised question into an
 *   intent; numbers always come from deterministic record queries.
 * - Receipt photo: Gemini vision extracts a draft when GEMINI_API_KEY is
 *   configured; otherwise engine='manual' and the seller fills the guided
 *   form. No fake OCR claims.
 */
import { classifyQuestion, type AskIntent } from '../shared/ask-books.js'

const INTENTS: AskIntent[] = [
  'sales', 'profit', 'expenses', 'debtors', 'top_products',
  'low_stock', 'stock_value', 'collected', 'unknown',
]

async function llmJson(prompt: string, user: string): Promise<unknown | null> {
  const groqKey = process.env.GROQ_API_KEY
  const geminiKey = process.env.GEMINI_API_KEY
  if (!groqKey && !geminiKey) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 10_000)
  try {
    if (groqKey) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile',
          temperature: 0, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: prompt }, { role: 'user', content: user }],
        }),
      })
      if (!res.ok) return null
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
      const content = json.choices?.[0]?.message?.content
      return content ? JSON.parse(content) : null
    }
    const model = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash'
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey! },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ parts: [{ text: user }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      },
    )
    if (!res.ok) return null
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const content = json.candidates?.[0]?.content?.parts?.[0]?.text
    return content ? JSON.parse(content) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Returns forced intent only when deterministic classifier failed and LLM helped. */
export async function classifyWithLlmFallback(question: string): Promise<AskIntent | undefined> {
  if (classifyQuestion(question) !== 'unknown') return undefined
  const out = (await llmJson(
    `Classify a Nigerian seller's question about their own books into ONE intent. ` +
      `Reply ONLY JSON {"intent": one of ${INTENTS.join('|')}}. ` +
      `sales=how much sold, profit=earnings, expenses=spending, debtors=who owes, ` +
      `top_products=best sellers, low_stock=running low, stock_value=inventory worth, ` +
      `collected=money received, unknown=anything else.`,
    question,
  )) as { intent?: string } | null
  const intent = out?.intent as AskIntent | undefined
  return intent && INTENTS.includes(intent) && intent !== 'unknown' ? intent : undefined
}

export interface ReceiptDraft {
  engine: 'gemini-vision' | 'manual'
  description: string | null
  amountNaira: number | null
  category: string | null
  date: string | null
  note: string
}

const CATEGORIES = ['stock', 'transport', 'rent', 'fuel', 'data', 'staff', 'packaging', 'fees', 'other']

export async function extractReceipt(dataUrl: string): Promise<ReceiptDraft> {
  const manual: ReceiptDraft = {
    engine: 'manual', description: null, amountNaira: null, category: null, date: null,
    note: 'No OCR service is configured, so nothing was read automatically. Fill the form from the photo — the image is saved with the record.',
  }
  const geminiKey = process.env.GEMINI_API_KEY
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/)
  if (!geminiKey || !match) return manual
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15_000)
  try {
    const model = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash'
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: 'Read this Nigerian business receipt/invoice photo. Reply ONLY JSON {"description":string|null,"amountNaira":number|null,"category":one of ' +
                CATEGORIES.join('|') + ',"date":"YYYY-MM-DD"|null}. amountNaira is the grand total paid. Never invent values not visible.' },
              { inlineData: { mimeType: match[1], data: match[2] } },
            ],
          }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      },
    )
    if (!res.ok) return manual
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const content = json.candidates?.[0]?.content?.parts?.[0]?.text
    if (!content) return manual
    const parsed = JSON.parse(content) as Partial<ReceiptDraft>
    return {
      engine: 'gemini-vision',
      description: typeof parsed.description === 'string' ? parsed.description.slice(0, 200) : null,
      amountNaira: typeof parsed.amountNaira === 'number' && parsed.amountNaira > 0 ? parsed.amountNaira : null,
      category: parsed.category && CATEGORIES.includes(parsed.category) ? parsed.category : null,
      date: typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : null,
      note: 'Read by Gemini vision — check every field against the photo before saving.',
    }
  } catch {
    return manual
  } finally {
    clearTimeout(timer)
  }
}
