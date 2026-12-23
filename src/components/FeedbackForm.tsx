import { FormEvent, useRef, useState } from 'react'
import { api } from '../lib/api.js'

const CATEGORIES = [
  { key: 'general', label: 'General' },
  { key: 'bug', label: 'Something broke' },
  { key: 'feature', label: 'Feature idea' },
  { key: 'pricing', label: 'Pricing' },
  { key: 'support', label: 'Need help' },
] as const

export default function FeedbackForm({
  idPrefix = 'fb',
  initialCategory = 'general',
  compact = false,
}: {
  idPrefix?: string
  initialCategory?: string
  compact?: boolean
}) {
  const [name, setName] = useState('')
  const [rating, setRating] = useState(0)
  const [category, setCategory] = useState<string>(initialCategory)
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const startedAt = useRef(Date.now())
  const id = (suffix: string) => `${idPrefix}-${suffix}`

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api.submitFeedback({
        name: name.trim() || null,
        rating: rating || null,
        category,
        message: message.trim(),
        website,
        startedAt: startedAt.current,
      })
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send. Please try again.')
    } finally { setBusy(false) }
  }

  if (done)
    return (
      <div className="rounded-3xl bg-[#e7f3ed] p-6 text-center" role="status">
        <p className="font-display text-2xl font-semibold text-[#101613]">Thank you.</p>
        <p className="mt-2 text-sm leading-relaxed text-[#3d4741]">
          Your feedback is in. We read every message and use it to decide what Biyani builds next.
        </p>
        <button type="button" className="mt-4 min-h-11 rounded-full border border-[#0a7c5c] px-5 font-semibold text-[#075e45]"
          onClick={() => { setDone(false); setMessage(''); setRating(0); startedAt.current = Date.now() }}>
          Send another
        </button>
      </div>
    )

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <span className="mb-1 block text-sm font-semibold text-[#2b3530]" id={id('rating-label')}>
          How is Biyani working for you?
        </span>
        <div className="flex gap-1" role="radiogroup" aria-labelledby={id('rating-label')}>
          {[1, 2, 3, 4, 5].map((star) => (
            <button key={star} type="button" role="radio" aria-checked={rating === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              onClick={() => setRating(rating === star ? 0 : star)}
              className={`min-h-11 min-w-11 rounded-full text-2xl leading-none transition active:scale-90 ${
                star <= rating ? 'text-amber-500' : 'text-[#d8dcd6]'}`}>
              ★
            </button>
          ))}
        </div>
      </div>
      <div className={`grid gap-4 ${compact ? '' : 'sm:grid-cols-2'}`}>
        <div>
          <label htmlFor={id('name')} className="mb-1 block text-sm font-semibold text-[#2b3530]">
            Your name <span className="font-normal text-[#8a948e]">(optional)</span>
          </label>
          <input id={id('name')} className="landing-input" autoComplete="name" maxLength={80}
            placeholder="e.g. Amina, Aisha Stores" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor={id('category')} className="mb-1 block text-sm font-semibold text-[#2b3530]">Topic</label>
          <select id={id('category')} className="landing-input" value={category}
            onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={id('message')} className="mb-1 block text-sm font-semibold text-[#2b3530]">
          Your feedback
        </label>
        <textarea id={id('message')} className={`landing-input ${compact ? 'min-h-24' : 'min-h-32'}`} required minLength={3} maxLength={2000}
          placeholder="What works, what doesn't, what should we build next?"
          value={message} onChange={(e) => setMessage(e.target.value)} />
        <p className="mt-1 text-right text-xs text-[#8a948e]">{message.length}/2000</p>
      </div>
      {/* Honeypot: humans never see or fill this. */}
      <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor={id('website')}>Website</label>
        <input id={id('website')} tabIndex={-1} autoComplete="off" value={website}
          onChange={(e) => setWebsite(e.target.value)} />
      </div>
      {error && <p role="alert" className="rounded-2xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{error}</p>}
      <button type="submit" disabled={busy}
        className="min-h-12 w-full rounded-full bg-[#0a7c5c] px-6 font-semibold text-white transition hover:bg-[#075e45] active:scale-[0.99] disabled:opacity-50 sm:w-auto">
        {busy ? 'Sending…' : 'Send feedback'}
      </button>
    </form>
  )
}
