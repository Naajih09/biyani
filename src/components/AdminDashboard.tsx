import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { api, setAccessToken, type AdminOverview } from '../lib/api.js'
import { formatNaira } from '../../shared/money.js'

/**
 * Admin dashboard — who signed up and who is actually using Biyani.
 * Server gates every byte by the BIYANI_ADMIN_EMAILS allowlist; this page
 * only renders what /api/admin/overview returns (no passwords, no bank
 * details, no customer numbers). Mobile-first, landing palette.
 */

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

function ago(iso: string | null): string {
  if (!iso) return 'never'
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return days === 1 ? 'yesterday' : `${days}d ago`
}

const TYPE_STYLE: Record<string, string> = {
  signup: 'bg-emerald-100 text-emerald-800',
  business: 'bg-emerald-100 text-emerald-800',
  invoice: 'bg-sky-100 text-sky-800',
  sale: 'bg-teal-100 text-teal-800',
  expense: 'bg-amber-100 text-amber-800',
  feedback: 'bg-violet-100 text-violet-800',
  proof: 'bg-indigo-100 text-indigo-800',
}

export default function AdminDashboard() {
  const [data, setData] = useState<AdminOverview | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    ;(async () => {
      try {
        if (supabase) {
          const { data: session } = await supabase.auth.getSession()
          if (!session.session) { setError('Sign in first, then come back to this page.'); return }
          setAccessToken(session.session.access_token)
        }
        setData(await api.adminOverview())
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load the admin dashboard')
      }
    })()
  }, [])

  const users = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!data || !q) return data?.users ?? []
    return data.users.filter((u) =>
      [u.email, u.name, u.businessName].some((v) => v?.toLowerCase().includes(q)))
  }, [data, query])

  const t = data?.totals
  const cards = t ? [
    ['Users signed up', String(t.users), `${t.signups7d} in last 7 days · ${t.signups30d} in 30 days`],
    ['Active (7 days)', String(t.activeUsers7d), `${t.businesses} with a business profile`],
    ['Invoices', String(t.invoices), `${formatNaira(t.invoicedKobo)} invoiced`],
    ['Sales recorded', String(t.sales), `${formatNaira(t.salesKobo)} · ${formatNaira(t.collectedKobo)} collected`],
    ['Books entries', String(t.booksEntries), `${t.expenses} expenses · ${t.dayCloses} day-closes`],
    ['Products / customers', `${t.products} / ${t.customers}`, `${t.proofPacks} live proof packs`],
    ['Feedback', String(t.feedback),
      t.averageRating != null ? `average rating ${t.averageRating}/5` : 'no ratings yet'],
  ] : []

  return (
    <div className="landing min-h-screen">
      <header className="landing-header">
        <a href="/" className="font-display text-xl font-bold">Biyani</a>
        <nav className="flex gap-4 text-sm font-bold">
          <a href="/admin" aria-current="page">Admin</a>
          <a href="/admin/feedback">Feedback</a>
          <a href="/app">App</a>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8">
        <p className="section-eyebrow">Biyani admin</p>
        <h1 className="font-display mt-1 text-3xl font-semibold sm:text-4xl">
          Who signed up, who is using it
        </h1>
        {data && (
          <p className="mt-2 text-sm text-[#5a655e]">
            Updated {when(data.generatedAt)} · admin-only view
          </p>
        )}

        {error && (
          <div role="alert" className="mt-6 rounded-3xl bg-rose-50 p-5 text-rose-800">
            <p className="font-semibold">{error}</p>
            <a href="/app"
              className="mt-3 inline-flex min-h-11 items-center rounded-full bg-[#101613] px-5 font-semibold text-white">
              Go to sign in
            </a>
          </div>
        )}
        {!error && !data && <p className="mt-6 text-[#5a655e]">Loading…</p>}

        {data && t && (
          <>
            <section aria-label="Totals" className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {cards.map(([label, value, sub]) => (
                <article key={label}
                  className="rounded-3xl border border-[#e6e4dc] bg-white p-4 shadow-sm sm:p-5">
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#0a7c5c]">
                    {label}
                  </p>
                  <p className="font-display mt-1 text-3xl font-bold">{value}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#5a655e]">{sub}</p>
                </article>
              ))}
            </section>

            <section aria-label="Users" className="mt-10">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold">
                  Users <span className="text-base text-[#5a655e]">({users.length})</span>
                </h2>
                <label className="sr-only" htmlFor="admin-user-search">Search users</label>
                <input id="admin-user-search" value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search email or business…"
                  className="landing-input max-w-xs" />
              </div>
              {users.length === 0 && (
                <p className="mt-4 text-[#5a655e]">No users match.</p>
              )}
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {users.map((u) => (
                  <li key={u.id}
                    className="rounded-3xl border border-[#e6e4dc] bg-white p-5 shadow-sm">
                    <p className="font-display text-lg font-semibold leading-snug">
                      {u.businessName ?? u.name ?? 'No business profile yet'}
                    </p>
                    <p className="mt-0.5 break-all text-sm text-[#5a655e]">{u.email}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                      <div><dt className="text-xs text-[#5a655e]">Signed up</dt>
                        <dd className="font-semibold">{when(u.createdAt)}</dd></div>
                      <div><dt className="text-xs text-[#5a655e]">Last seen</dt>
                        <dd className="font-semibold">{ago(u.lastSeenAt)}</dd></div>
                      <div><dt className="text-xs text-[#5a655e]">Last activity</dt>
                        <dd className="font-semibold">{ago(u.lastActivityAt)}</dd></div>
                      <div><dt className="text-xs text-[#5a655e]">Language</dt>
                        <dd className="font-semibold">{u.language ?? '—'}</dd></div>
                    </dl>
                    <p className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold">
                      <span className="rounded-full bg-[#e7f3ed] px-2.5 py-1 text-[#075e45]">
                        {u.invoiceCount} invoices · {formatNaira(u.invoicedKobo)}
                      </span>
                      <span className="rounded-full bg-[#e7f3ed] px-2.5 py-1 text-[#075e45]">
                        {u.saleCount} sales · {formatNaira(u.salesKobo)}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                        {u.expenseCount} expenses
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                        {u.productCount} products
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                        {u.customerCount} customers
                      </span>
                      {u.feedbackCount > 0 && (
                        <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">
                          {u.feedbackCount} feedback
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-label="Recent activity" className="mt-10">
              <h2 className="font-display text-2xl font-semibold">Recent activity</h2>
              {data.activity.length === 0 && (
                <p className="mt-4 text-[#5a655e]">Nothing yet.</p>
              )}
              <ul className="mt-4 divide-y divide-[#e6e4dc] rounded-3xl border border-[#e6e4dc] bg-white px-5 shadow-sm">
                {data.activity.map((a, i) => (
                  <li key={`${a.createdAt}-${i}`} className="flex items-start gap-3 py-3.5">
                    <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ${TYPE_STYLE[a.type] ?? 'bg-slate-100 text-slate-700'}`}>
                      {a.type}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">
                        {a.label}
                        {a.amountKobo != null && <> · {formatNaira(a.amountKobo)}</>}
                      </p>
                      <p className="break-all text-sm text-[#5a655e]">
                        {[a.businessName, a.email].filter(Boolean).join(' · ') || 'Anonymous'}
                      </p>
                    </div>
                    <time className="shrink-0 text-xs font-semibold text-[#5a655e]">
                      {ago(a.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs leading-relaxed text-[#5a655e]">
                Privacy: this view is limited to the admin allowlist and shows
                sign-ups and usage counts only — never passwords, bank details,
                share tokens, or customers' phone numbers.
              </p>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
