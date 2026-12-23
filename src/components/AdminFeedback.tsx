import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { api, setAccessToken, type FeedbackItem } from '../lib/api.js'

/** Admin-only feedback inbox (server gates by admin email allowlist). */
export default function AdminFeedback() {
  const [items, setItems] = useState<FeedbackItem[] | null>(null)
  const [summary, setSummary] = useState<{ total: number; averageRating: number | null } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    ;(async () => {
      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession()
          if (!data.session) { setError('Sign in first, then come back to this page.'); return }
          setAccessToken(data.session.access_token)
        }
        const res = await api.adminFeedback()
        setItems(res.feedback)
        setSummary(res.summary)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load feedback')
      }
    })()
  }, [])

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-8">
      <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Biyani admin</p>
      <h1 className="font-display mt-1 text-3xl font-semibold">Feedback inbox</h1>
      <p className="mt-2 text-sm font-bold"><a href="/admin" className="text-emerald-700 underline">← Admin dashboard</a></p>
      {summary && (
        <p className="mt-2 text-sm text-slate-600">
          {summary.total} message{summary.total === 1 ? '' : 's'}
          {summary.averageRating != null && <> · average rating {summary.averageRating}/5</>}
        </p>
      )}
      {error && (
        <div role="alert" className="mt-6 rounded-3xl bg-rose-50 p-5 text-rose-800">
          <p className="font-semibold">{error}</p>
          <a href="/app" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-[#052e22] px-5 font-semibold text-white">
            Go to sign in
          </a>
        </div>
      )}
      {!error && items === null && <p className="mt-6 text-slate-500">Loading…</p>}
      {items?.length === 0 && <p className="mt-6 text-slate-500">No feedback yet.</p>}
      <ul className="mt-6 space-y-3">
        {items?.map((f) => (
          <li key={f.id} className="rounded-3xl bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">{f.category}</span>
              {f.rating != null && <span className="text-amber-500">{'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}</span>}
              <span className="text-slate-400">{new Date(f.createdAt).toLocaleString()}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed">{f.message}</p>
            <p className="mt-2 text-sm text-slate-500">
              {f.name ?? 'Anonymous'}{f.email ? ` · ${f.email}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </main>
  )
}
