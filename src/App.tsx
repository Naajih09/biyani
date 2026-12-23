import { FormEvent, useCallback, useEffect, useState } from 'react'
import { devAuthEnabled, supabase, supabaseConfigured, type Session } from './lib/supabase.js'
import { api, setAccessToken, type Dashboard, type Invoice, type Profile, type PublicInvoice } from './lib/api.js'
import AuthScreen from './components/AuthScreen.js'
import { cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from './components/ui.js'
import { formatNaira } from '../shared/money.js'
import { LANG_LABELS, type Lang } from '../shared/templates.js'

/**
 * Biyani — mobile-first (360px first) WhatsApp seller toolkit.
 * Bottom nav, single-column flows, ≥44px targets. Public invoice/receipt
 * pages live at /i/:token and /r/:token and need no sign-in.
 */

const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    home: 'Home', invoices: 'Invoices', newInvoice: 'New invoice', check: 'Alert check',
    business: 'Business', outstanding: 'Outstanding', paidMonth: 'Paid this month',
    overdue: 'Overdue', dueSoon: 'Needs attention', empty: 'No invoices yet. Create your first one — it takes under 30 seconds.',
    sendWhatsapp: 'Send on WhatsApp', remind: 'Remind', receipt: 'Send receipt',
    recordPayment: 'Record payment', balance: 'Balance', paid: 'Paid',
  },
  pcm: {
    home: 'Home', invoices: 'Bills', newInvoice: 'New bill', check: 'Check alert',
    business: 'Business', outstanding: 'Money wey remain', paidMonth: 'Paid this month',
    overdue: 'Don overdue', dueSoon: 'Wey need attention', empty: 'No bill yet. Create your first one — e no reach 30 seconds.',
    sendWhatsapp: 'Send for WhatsApp', remind: 'Remind am', receipt: 'Send receipt',
    recordPayment: 'Record payment', balance: 'Balance', paid: 'Paid',
  },
  ha: {
    home: 'Gida', invoices: 'Rasitoci', newInvoice: 'Sabon rasiti', check: 'Duba alert',
    business: 'Kasuwanci', outstanding: 'Sauran kudi', paidMonth: 'An biya wannan watan',
    overdue: 'Ya wuce lokaci', dueSoon: 'Masu bukatar kulawa', empty: 'Babu rasiti tukuna. Kirkiri na farko — kasa da dakika 30.',
    sendWhatsapp: 'Aika ta WhatsApp', remind: 'Tunatar', receipt: 'Aika rasiti',
    recordPayment: 'Rubuta biya', balance: 'Sauran', paid: 'An biya',
  },
}

const STATUS_STYLE: Record<string, string> = {
  unpaid: 'bg-amber-100 text-amber-800',
  part_paid: 'bg-sky-100 text-sky-800',
  paid: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-rose-100 text-rose-800',
}

export default function App() {
  const path = window.location.pathname
  const publicInvoice = path.match(/^\/i\/([^/]+)$/)
  const publicReceipt = path.match(/^\/r\/([^/]+)$/)
  if (publicInvoice) return <PublicPage token={publicInvoice[1]} kind="invoice" />
  if (publicReceipt) return <PublicPage token={publicReceipt[1]} kind="receipt" />
  return <SellerApp />
}

function PublicPage({ token, kind }: { token: string; kind: 'invoice' | 'receipt' }) {
  const [data, setData] = useState<PublicInvoice | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const load = kind === 'invoice' ? api.publicInvoice(token) : api.publicReceipt(token)
    load.then(setData).catch((e: Error) => setError(e.message))
  }, [token, kind])

  if (error)
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-extrabold">Biyani</h1>
        <p className="mt-3 text-slate-600">{error}</p>
      </main>
    )
  if (!data) return <main className="px-4 py-16 text-center text-slate-500">Loading…</main>

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6">
      <header className="rounded-3xl bg-[#052e22] p-5 text-white">
        <p className="text-xs uppercase tracking-widest text-emerald-300">
          {kind === 'receipt' ? 'Receipt' : 'Invoice'} {data.number}
        </p>
        <h1 className="mt-1 text-2xl font-extrabold">{data.businessName}</h1>
        <p className="text-sm text-emerald-100">For {data.customerName}</p>
        {data.stamped && (
          <p className="mt-3 inline-block -rotate-3 rounded-lg border-4 border-emerald-400 px-3 py-1 text-lg font-black tracking-widest text-emerald-300">
            {data.stamped}
          </p>
        )}
      </header>

      <section className={`${cardCls} mt-4`}>
        <ul className="divide-y divide-slate-100">
          {data.items.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-3 py-2.5">
              <span>
                {item.description}
                <span className="block text-xs text-slate-500">
                  {item.quantity} × {formatNaira(item.unitPriceKobo)}
                </span>
              </span>
              <strong>{formatNaira(item.lineTotalKobo)}</strong>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
          <div className="flex justify-between"><dt>Total</dt><dd className="font-bold">{formatNaira(data.totalKobo)}</dd></div>
          <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd>{formatNaira(data.paidKobo)}</dd></div>
          <div className="flex justify-between text-base font-extrabold"><dt>Balance</dt><dd>{formatNaira(data.balanceKobo)}</dd></div>
          {data.dueDate && data.balanceKobo > 0 && (
            <div className="flex justify-between text-slate-500"><dt>Due</dt><dd>{data.dueDate}</dd></div>
          )}
        </dl>
        {data.note && <p className="mt-3 text-sm text-slate-600">{data.note}</p>}
      </section>

      {data.payTo && (data.payTo.paymentLink || data.payTo.accountNumber) && (
        <section className={`${cardCls} mt-4`}>
          <h2 className="font-bold">Pay {data.businessName} directly</h2>
          {data.payTo.accountNumber && (
            <p className="mt-2 text-sm leading-relaxed">
              {data.payTo.bankName}
              <br />
              <strong className="text-lg tracking-wide">{data.payTo.accountNumber}</strong>
              <br />
              {data.payTo.accountName}
            </p>
          )}
          {data.payTo.paymentLink && (
            <a className={`${primaryBtn} mt-3 w-full`} href={data.payTo.paymentLink} target="_blank" rel="noreferrer">
              Pay {formatNaira(data.balanceKobo)} online
            </a>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Payment goes straight to the seller. Biyani never holds your money.
          </p>
        </section>
      )}

      {data.sellerWhatsapp && (
        <a
          className={`${ghostBtn} mt-4 w-full`}
          href={`https://wa.me/${data.sellerWhatsapp}`}
          target="_blank"
          rel="noreferrer"
        >
          Chat with {data.businessName} on WhatsApp
        </a>
      )}
      <p className="mt-6 text-center text-xs text-slate-400">Powered by Biyani</p>
    </main>
  )
}

type Tab = 'home' | 'invoices' | 'new' | 'check' | 'business'

function SellerApp() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(devAuthEnabled)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [tab, setTab] = useState<Tab>('home')
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [selected, setSelected] = useState<Invoice | null>(null)
  const [error, setError] = useState('')
  const lang = (profile?.language ?? 'en') as Lang
  const t = STRINGS[lang]

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      setAuthReady(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const refresh = useCallback(async () => {
    const me = await api.me()
    setProfile(me.profile)
    if (me.profile) {
      const [dash, inv] = await Promise.all([api.dashboard(), api.invoices()])
      setDashboard(dash)
      setInvoices(inv.invoices)
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!authReady) return
    if (!devAuthEnabled && !session) {
      setLoaded(false)
      return
    }
    setAccessToken(session?.access_token ?? null)
    refresh().catch((e: Error) => {
      setError(e.message)
      setLoaded(true)
    })
  }, [authReady, session, refresh])

  if (!devAuthEnabled && !supabaseConfigured)
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-extrabold">Biyani</h1>
        <p className="mt-3 text-slate-600">Sign-in is not configured yet (missing Supabase env).</p>
      </main>
    )
  if (!authReady) return <main className="px-4 py-16 text-center text-slate-500">Loading…</main>
  if (!devAuthEnabled && !session) return <AuthScreen />
  if (!loaded) return <main className="px-4 py-16 text-center text-slate-500">Loading your business…</main>

  if (!profile)
    return (
      <ProfileForm
        initial={null}
        onSaved={async () => {
          await refresh()
        }}
      />
    )

  const tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'home', label: t.home, icon: '⌂' },
    { key: 'invoices', label: t.invoices, icon: '▤' },
    { key: 'new', label: t.newInvoice, icon: '+' },
    { key: 'check', label: t.check, icon: '🛡' },
    { key: 'business', label: t.business, icon: '⚙' },
  ]

  return (
    <div className="mx-auto w-full max-w-2xl">
      <header className="sticky top-0 z-10 bg-[#052e22] text-white">
        <div className="flex items-center justify-between px-4 py-3">
          <div>
            <p className="text-lg font-extrabold leading-tight">
              Biyani<span className="text-emerald-400">.</span>
            </p>
            <p className="text-xs text-emerald-200">{profile.businessName}</p>
          </div>
          <select
            aria-label="Language"
            className="min-h-11 rounded-xl bg-emerald-900 px-2 text-sm font-semibold text-white"
            value={lang}
            onChange={async (e) => {
              const language = e.target.value as Lang
              const { profile: saved } = await api.saveProfile({ ...profile, language })
              setProfile(saved)
              await refresh()
            }}
          >
            {(Object.keys(LANG_LABELS) as Lang[]).map((l) => (
              <option key={l} value={l}>{LANG_LABELS[l]}</option>
            ))}
          </select>
        </div>
      </header>

      <main className="px-4 pb-28 pt-4">
        {error && <p className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        {selected ? (
          <InvoiceDetail
            invoice={selected}
            t={t}
            lang={lang}
            onBack={() => setSelected(null)}
            onChanged={async (inv) => {
              setSelected(inv)
              await refresh()
            }}
          />
        ) : tab === 'home' ? (
          <>
            <section className="grid grid-cols-3 gap-2">
              <Stat label={t.outstanding} value={formatNaira(dashboard?.outstandingKobo ?? 0)} />
              <Stat label={t.paidMonth} value={formatNaira(dashboard?.paidThisMonthKobo ?? 0)} />
              <Stat label={t.overdue} value={String(dashboard?.overdueCount ?? 0)} danger={(dashboard?.overdueCount ?? 0) > 0} />
            </section>
            <h2 className="mb-2 mt-6 font-bold">{t.dueSoon}</h2>
            {dashboard && dashboard.dueSoon.length === 0 ? (
              <EmptyState text={t.empty} actionLabel={t.newInvoice} onAction={() => setTab('new')} />
            ) : (
              <InvoiceList invoices={dashboard?.dueSoon ?? []} t={t} onSelect={setSelected} />
            )}
          </>
        ) : tab === 'invoices' ? (
          invoices.length === 0 ? (
            <EmptyState text={t.empty} actionLabel={t.newInvoice} onAction={() => setTab('new')} />
          ) : (
            <InvoiceList invoices={invoices} t={t} onSelect={setSelected} />
          )
        ) : tab === 'new' ? (
          <NewInvoice
            onCreated={async (inv) => {
              await refresh()
              setSelected(inv)
              setTab('invoices')
            }}
          />
        ) : tab === 'check' ? (
          <AlertCheck />
        ) : (
          <>
            <ProfileForm initial={profile} onSaved={refresh} />
            {supabase && (
              <button
                className={`${ghostBtn} mt-4 w-full`}
                onClick={() => supabase?.auth.signOut()}
              >
                Sign out
              </button>
            )}
          </>
        )}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
        aria-label="Main"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => {
                setTab(item.key)
                setSelected(null)
              }}
              aria-current={tab === item.key && !selected ? 'page' : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold ${
                tab === item.key && !selected ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              <span className="text-lg leading-none" aria-hidden>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 break-words text-base font-extrabold ${danger ? 'text-rose-600' : ''}`}>{value}</p>
    </div>
  )
}

function EmptyState({ text, actionLabel, onAction }: { text: string; actionLabel: string; onAction: () => void }) {
  return (
    <section className={`${cardCls} text-center`}>
      <p className="text-slate-600">{text}</p>
      <button className={`${primaryBtn} mt-4 w-full`} onClick={onAction}>{actionLabel}</button>
    </section>
  )
}

function InvoiceList({
  invoices, t, onSelect,
}: {
  invoices: Invoice[]
  t: Record<string, string>
  onSelect: (inv: Invoice) => void
}) {
  return (
    <ul className="space-y-2">
      {invoices.map((inv) => (
        <li key={inv.id}>
          <button className="w-full rounded-2xl bg-white p-4 text-left shadow-sm" onClick={() => onSelect(inv)}>
            <span className="flex items-start justify-between gap-3">
              <span>
                <strong className="block">{inv.customer.name}</strong>
                <span className="text-xs text-slate-500">
                  {inv.number}{inv.dueDate ? ` · due ${inv.dueDate}` : ''}
                </span>
              </span>
              <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${STATUS_STYLE[inv.math.status]}`}>
                {inv.math.status.replace('_', ' ')}
              </span>
            </span>
            <span className="mt-2 flex justify-between text-sm">
              <span className="text-slate-500">{t.balance}</span>
              <strong>{formatNaira(inv.math.balanceKobo)}</strong>
            </span>
            <span className="flex justify-between text-sm text-slate-500">
              <span>{t.paid} {formatNaira(inv.math.paidKobo)}</span>
              <span>of {formatNaira(inv.math.totalKobo)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function InvoiceDetail({
  invoice, t, lang, onBack, onChanged,
}: {
  invoice: Invoice
  t: Record<string, string>
  lang: Lang
  onBack: () => void
  onChanged: (inv: Invoice) => Promise<void>
}) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('transfer')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function recordPayment(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { invoice: updated } = await api.addPayment(invoice.id, Number(amount), method)
      setAmount('')
      setNotice(updated.math.balanceKobo === 0 ? 'Fully paid — send the stamped receipt.' : 'Payment recorded.')
      await onChanged(updated)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remind() {
    setError('')
    try {
      const { whatsappLink } = await api.remind(invoice.id, lang)
      window.open(whatsappLink, '_blank', 'noreferrer')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <section>
      <button className="mb-3 min-h-11 font-semibold text-emerald-700" onClick={onBack}>← {t.invoices}</button>
      <div className={cardCls}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold">{invoice.customer.name}</h2>
            <p className="text-sm text-slate-500">
              {invoice.number}{invoice.dueDate ? ` · due ${invoice.dueDate}` : ''}
            </p>
          </div>
          <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${STATUS_STYLE[invoice.math.status]}`}>
            {invoice.math.status.replace('_', ' ')}
          </span>
        </div>
        <ul className="mt-3 divide-y divide-slate-100">
          {invoice.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 py-2 text-sm">
              <span>{item.description} <span className="text-slate-400">× {item.quantity}</span></span>
              <strong>{formatNaira(item.lineTotalKobo)}</strong>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
          <div className="flex justify-between"><dt>Total</dt><dd className="font-bold">{formatNaira(invoice.math.totalKobo)}</dd></div>
          <div className="flex justify-between text-emerald-700"><dt>{t.paid}</dt><dd>{formatNaira(invoice.math.paidKobo)}</dd></div>
          <div className="flex justify-between text-base font-extrabold"><dt>{t.balance}</dt><dd>{formatNaira(invoice.math.balanceKobo)}</dd></div>
        </dl>
        {invoice.payments.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-slate-500">
            {invoice.payments.map((p) => (
              <li key={p.id}>
                {new Date(p.paidAt).toLocaleDateString('en-NG')} · {formatNaira(p.amountKobo)} · {p.method}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      <div className="mt-4 grid gap-2">
        <a className={`${primaryBtn} w-full`} href={invoice.whatsapp.invoice} target="_blank" rel="noreferrer">
          {t.sendWhatsapp}
        </a>
        {invoice.math.balanceKobo > 0 ? (
          <button className={`${ghostBtn} w-full`} onClick={remind}>{t.remind}</button>
        ) : (
          <a className={`${ghostBtn} w-full`} href={invoice.whatsapp.receipt} target="_blank" rel="noreferrer">
            {t.receipt}
          </a>
        )}
        <p className="break-all text-center text-xs text-slate-400">{invoice.publicLink}</p>
      </div>

      {invoice.math.balanceKobo > 0 && (
        <form className={`${cardCls} mt-4`} onSubmit={recordPayment}>
          <h3 className="font-bold">{t.recordPayment}</h3>
          <label className={`${labelCls} mt-3`} htmlFor="pay-amount">Amount (₦)</label>
          <input
            id="pay-amount" className={inputCls} inputMode="decimal" required
            placeholder={String(invoice.math.balanceKobo / 100)}
            value={amount} onChange={(e) => setAmount(e.target.value)}
          />
          <label className={`${labelCls} mt-3`} htmlFor="pay-method">Method</label>
          <select id="pay-method" className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="pos">POS</option>
            <option value="payment_link">Payment link</option>
            <option value="other">Other</option>
          </select>
          <button className={`${primaryBtn} mt-4 w-full`} disabled={busy}>
            {busy ? 'Saving…' : t.recordPayment}
          </button>
          <p className="mt-2 text-xs text-slate-500">
            Only record money you have confirmed in your bank app or payment dashboard.
          </p>
        </form>
      )}
    </section>
  )
}

function NewInvoice({ onCreated }: { onCreated: (inv: Invoice) => Promise<void> }) {
  const [aiText, setAiText] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiInfo, setAiInfo] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerWhatsapp, setCustomerWhatsapp] = useState('')
  const [items, setItems] = useState([{ description: '', quantity: '1', unitPriceNaira: '' }])
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = items.reduce(
    (sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.unitPriceNaira) || 0),
    0,
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { invoice } = await api.createInvoice({
        customerName,
        customerWhatsapp,
        items: items.map((i) => ({
          description: i.description,
          quantity: Number(i.quantity),
          unitPriceNaira: Number(i.unitPriceNaira),
        })),
        dueDate: dueDate || null,
        note: note || null,
      })
      await onCreated(invoice)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function runAi() {
    if (aiText.trim().length < 3) return
    setAiBusy(true)
    setError('')
    try {
      const { draft } = await api.aiInvoiceDraft(aiText)
      if (draft.customerName) setCustomerName(draft.customerName)
      if (draft.customerWhatsapp) setCustomerWhatsapp(draft.customerWhatsapp)
      if (draft.items.length)
        setItems(draft.items.map((i) => ({
          description: i.description,
          quantity: String(i.quantity),
          unitPriceNaira: String(i.unitPriceNaira),
        })))
      const paid = draft.paidNaira ? ` Paid ${formatNaira(draft.paidNaira * 100)}, balance ${formatNaira((draft.balanceNaira ?? 0) * 100)} — record the payment after creating.` : ''
      setAiInfo(
        `Draft ready (${draft.engine === 'llm' ? 'AI model' : 'on-device language engine'}, ${Math.round(draft.confidence * 100)}% confident). Review and edit below before creating.${paid}` +
          (draft.warnings.length ? ` Check: ${draft.warnings.join(' ')}` : ''),
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setAiBusy(false)
    }
  }

  return (
    <form className={cardCls} onSubmit={submit}>
      <h2 className="text-xl font-extrabold">New invoice</h2>
      <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
        <label className={labelCls} htmlFor="ai-note">AI invoice assistant — just type the sale</label>
        <textarea id="ai-note" className={`${inputCls} min-h-20`} value={aiText}
          onChange={(e) => setAiText(e.target.value)}
          placeholder="Aisha bought 2 bags of rice 85k, paid 50k — English, Pidgin or Hausa" />
        <button type="button" className={`${primaryBtn} mt-2 w-full`} disabled={aiBusy} onClick={runAi}>
          {aiBusy ? 'Reading your note…' : 'Create draft from note'}
        </button>
        {aiInfo && <p className="mt-2 text-sm text-emerald-900" role="status">{aiInfo}</p>}
      </div>
      <label className={`${labelCls} mt-4`} htmlFor="cust-name">Customer name</label>
      <input id="cust-name" className={inputCls} required value={customerName}
        onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Aisha Bello" />
      <label className={`${labelCls} mt-3`} htmlFor="cust-wa">Customer WhatsApp</label>
      <input id="cust-wa" className={inputCls} required inputMode="tel" value={customerWhatsapp}
        onChange={(e) => setCustomerWhatsapp(e.target.value)} placeholder="0803 123 4567" />

      <h3 className="mb-2 mt-5 font-bold">Items</h3>
      {items.map((item, idx) => (
        <div key={idx} className="mb-3 rounded-2xl bg-slate-50 p-3">
          <input
            className={inputCls} required placeholder="What did they buy?"
            aria-label={`Item ${idx + 1} description`}
            value={item.description}
            onChange={(e) => setItems(items.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))}
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input
              className={inputCls} required inputMode="decimal" aria-label={`Item ${idx + 1} quantity`}
              placeholder="Qty" value={item.quantity}
              onChange={(e) => setItems(items.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
            />
            <input
              className={inputCls} required inputMode="decimal" aria-label={`Item ${idx + 1} price in naira`}
              placeholder="Price ₦" value={item.unitPriceNaira}
              onChange={(e) => setItems(items.map((it, i) => (i === idx ? { ...it, unitPriceNaira: e.target.value } : it)))}
            />
          </div>
          {items.length > 1 && (
            <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-rose-600"
              onClick={() => setItems(items.filter((_, i) => i !== idx))}>
              Remove item
            </button>
          )}
        </div>
      ))}
      <button type="button" className={`${ghostBtn} w-full`}
        onClick={() => setItems([...items, { description: '', quantity: '1', unitPriceNaira: '' }])}>
        + Add item
      </button>

      <label className={`${labelCls} mt-4`} htmlFor="due">Due date (optional)</label>
      <input id="due" type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      <label className={`${labelCls} mt-3`} htmlFor="note">Note (optional)</label>
      <input id="note" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder="e.g. Delivery included" />

      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <button className={`${primaryBtn} mt-5 w-full`} disabled={busy}>
        {busy ? 'Creating…' : `Create invoice · ${formatNaira(Math.round(total * 100))}`}
      </button>
    </form>
  )
}

function AlertCheck() {
  const [text, setText] = useState('')
  const [expected, setExpected] = useState('')
  const [result, setResult] = useState<{
    verdict: string
    signals: { level: string; text: string }[]
  } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      setResult(await api.alertCheck(text, expected ? Number(expected) : undefined))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const verdictStyle: Record<string, string> = {
    high_risk: 'bg-rose-100 text-rose-800',
    check_carefully: 'bg-amber-100 text-amber-800',
    looks_consistent: 'bg-emerald-100 text-emerald-800',
  }

  return (
    <form className={cardCls} onSubmit={submit}>
      <h2 className="text-xl font-extrabold">Fake-alert check</h2>
      <p className="mt-1 text-sm text-slate-600">
        Paste the payment alert text a customer sent you. Biyani explains the risk
        signals — it cannot confirm money landed. Always check your own bank app
        before releasing goods.
      </p>
      <label className={`${labelCls} mt-4`} htmlFor="alert-text">Alert text</label>
      <textarea id="alert-text" className={`${inputCls} min-h-28`} required value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste the alert message here…" />
      <label className={`${labelCls} mt-3`} htmlFor="alert-expected">Invoice balance (₦, optional)</label>
      <input id="alert-expected" className={inputCls} inputMode="decimal" value={expected}
        onChange={(e) => setExpected(e.target.value)} placeholder="e.g. 45000" />
      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <button className={`${primaryBtn} mt-4 w-full`} disabled={busy}>
        {busy ? 'Checking…' : 'Check alert'}
      </button>
      {result && (
        <div className="mt-4">
          <p className={`inline-block rounded-full px-3 py-1 text-sm font-bold ${verdictStyle[result.verdict]}`}>
            {result.verdict.replaceAll('_', ' ')}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {result.signals.map((s, i) => (
              <li key={i} className="rounded-xl bg-slate-50 p-3">
                <strong className={s.level === 'risk' ? 'text-rose-600' : s.level === 'ok' ? 'text-emerald-700' : 'text-slate-500'}>
                  {s.level === 'risk' ? '⚠ ' : s.level === 'ok' ? '✓ ' : 'ℹ '}
                </strong>
                {s.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  )
}

function ProfileForm({
  initial, onSaved,
}: {
  initial: Profile | null
  onSaved: () => Promise<void>
}) {
  const [form, setForm] = useState({
    businessName: initial?.businessName ?? '',
    whatsapp: initial?.whatsapp ?? '',
    bankName: initial?.bankName ?? '',
    accountNumber: initial?.accountNumber ?? '',
    accountName: initial?.accountName ?? '',
    paymentLink: initial?.paymentLink ?? '',
    language: (initial?.language ?? 'en') as Lang,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.saveProfile({
        ...form,
        bankName: form.bankName || null,
        accountNumber: form.accountNumber || null,
        accountName: form.accountName || null,
        paymentLink: form.paymentLink || null,
      })
      setNotice('Business details saved.')
      await onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const field = (
    key: keyof typeof form, label: string, props: Record<string, string> = {},
  ) => (
    <>
      <label className={`${labelCls} mt-3`} htmlFor={`profile-${key}`}>{label}</label>
      <input
        id={`profile-${key}`} className={inputCls}
        value={form[key] as string}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        {...props}
      />
    </>
  )

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6">
      {!initial && (
        <header className="mb-4 rounded-3xl bg-[#052e22] p-5 text-white">
          <h1 className="text-2xl font-extrabold">Biyani<span className="text-emerald-400">.</span></h1>
          <p className="mt-1 text-sm text-emerald-100">
            Set up your business once. Customers pay straight into your own bank
            account or payment link — Biyani never holds your money.
          </p>
        </header>
      )}
      <form className={cardCls} onSubmit={submit}>
        <h2 className="text-xl font-extrabold">{initial ? 'Business details' : 'Your business'}</h2>
        {field('businessName', 'Business name', { required: 'true', placeholder: 'e.g. Aisha Fabrics, Kaduna' })}
        {field('whatsapp', 'Your WhatsApp number', { required: 'true', inputMode: 'tel', placeholder: '0803 123 4567' })}
        <h3 className="mt-5 font-bold">Where customers pay you</h3>
        {field('bankName', 'Bank name', { placeholder: 'e.g. GTBank / OPay / Moniepoint' })}
        {field('accountNumber', 'Account number (10 digits)', { inputMode: 'numeric', placeholder: '0123456789' })}
        {field('accountName', 'Account name', { placeholder: 'Name on the account' })}
        {field('paymentLink', 'Or your own Paystack/Flutterwave payment link', {
          inputMode: 'url', placeholder: 'https://paystack.com/pay/…',
        })}
        <label className={`${labelCls} mt-3`} htmlFor="profile-language">Message language</label>
        <select
          id="profile-language" className={inputCls} value={form.language}
          onChange={(e) => setForm({ ...form, language: e.target.value as Lang })}
        >
          {(Object.keys(LANG_LABELS) as Lang[]).map((l) => (
            <option key={l} value={l}>{LANG_LABELS[l]}</option>
          ))}
        </select>
        {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {notice && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <button className={`${primaryBtn} mt-5 w-full`} disabled={busy}>
          {busy ? 'Saving…' : initial ? 'Save details' : 'Start selling'}
        </button>
      </form>
    </main>
  )
}
