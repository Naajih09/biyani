import { normaliseDraft, parseInvoiceNote, type InvoiceDraft } from '../shared/ai-invoice.js'

/**
 * AI invoice assistant engine.
 * If GROQ_API_KEY or GEMINI_API_KEY is configured, a real LLM extracts the
 * draft (JSON mode, temperature 0, validated by normaliseDraft). Otherwise
 * — or if the provider errors/times out — the local multilingual NLP parser
 * runs. The response always says which engine produced the draft.
 */

const PROMPT = `You extract invoice data from a Nigerian seller's sale note (English, Nigerian Pidgin, Hausa, Yoruba or Igbo).
Return ONLY JSON: {"customerName":string|null,"customerWhatsapp":string|null,"items":[{"description":string,"quantity":number,"unitPriceNaira":number}],"paidNaira":number|null,"language":"en"|"pcm"|"ha"|"yo"|"ig","warnings":[string]}
Rules: amounts like 85k = 85000, 1.5m = 1500000. If a price is the total for a quantity >1, divide to unit price and add a warning. paidNaira is money already paid/deposit, not the total. Never invent a name, phone or price that is not in the note.`

async function llmDraft(text: string): Promise<InvoiceDraft | null> {
  const groqKey = process.env.GROQ_API_KEY
  const geminiKey = process.env.GEMINI_API_KEY
  if (!groqKey && !geminiKey) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  try {
    let content: string | undefined
    if (groqKey) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile',
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: PROMPT },
            { role: 'user', content: text },
          ],
        }),
      })
      if (!res.ok) return null
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
      content = json.choices?.[0]?.message?.content
    } else {
      const model = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash'
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey! },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: PROMPT }] },
            contents: [{ parts: [{ text }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
          }),
        },
      )
      if (!res.ok) return null
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
      }
      content = json.candidates?.[0]?.content?.parts?.[0]?.text
    }
    if (!content) return null
    return normaliseDraft(JSON.parse(content))
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function draftInvoiceFromNote(text: string): Promise<InvoiceDraft> {
  return (await llmDraft(text)) ?? parseInvoiceNote(text)
}
