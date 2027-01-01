import { FormEvent, useCallback, useEffect, useState } from 'react'
import { devAuthEnabled, supabase, supabaseConfigured, type Session } from './lib/supabase.js'
import { api, setAccessToken, type AskAnswer, type BooksSummary, type Dashboard, type DayClose, type Expense, type Invoice, type Product, type Profile, type PublicInvoice, type ReceiptPhotoMeta, type Sale, type CreditReadiness, type PriceSuggestion, type ProductMargin, type ProofPackMeta, type ProofSnapshot, type Verification } from './lib/api.js'
import AuthScreen from './components/AuthScreen.js'
import LandingPage from './components/LandingPage.js'
import AdminFeedback from './components/AdminFeedback.js'
import AdminDashboard from './components/AdminDashboard.js'
import SupportFab from './components/SupportFab.js'
import InstallPrompt from './components/InstallPrompt.js'
import VoiceInputButton from './components/VoiceInputButton.js'
import { appendTranscript } from './lib/voice.js'
import LegalPage from './components/LegalPages.js'
import VerificationCard from './components/VerificationCard.js'
import ReportBusiness from './components/ReportBusiness.js'
import { cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from './components/ui.js'
import { formatNaira } from '../shared/money.js'
import { LANG_LABELS, depositFirstPodMessage, transferProofChecklist, type Lang } from '../shared/templates.js'

/**
 * Biyani — mobile-first (360px first) small-business toolkit — run your business, know your money.
 * Bottom nav, single-column flows, ≥44px targets. Public invoice/receipt
 * pages live at /i/:token and /r/:token and need no sign-in.
 */

const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    home: 'Home', invoices: 'Invoices', newInvoice: 'New invoice', check: 'Alert check',
    business: 'Business', outstanding: 'Outstanding', paidMonth: 'Paid this month',
    overdue: 'Overdue', dueSoon: 'Needs attention', empty: 'No invoices yet. Create your first one — it takes under 30 seconds.',
    sendWhatsapp: 'Send on WhatsApp', remind: 'Remind', receipt: 'Send receipt',
    recordPayment: 'Record payment', balance: 'Balance', paid: 'Paid', books: 'Books', todaySales: 'Sales today', todayProfit: 'Profit today', expenses: 'Expenses', lowStock: 'Low stock', debtors: 'Debtors owe you',
  },
  pcm: {
    home: 'Home', invoices: 'Bills', newInvoice: 'New bill', check: 'Check alert',
    business: 'Business', outstanding: 'Money wey remain', paidMonth: 'Paid this month',
    overdue: 'Don overdue', dueSoon: 'Wey need attention', empty: 'No bill yet. Create your first one — e no reach 30 seconds.',
    sendWhatsapp: 'Send for WhatsApp', remind: 'Remind am', receipt: 'Send receipt',
    recordPayment: 'Record payment', balance: 'Balance', paid: 'Paid', books: 'Books', todaySales: 'Sales today', todayProfit: 'Profit today', expenses: 'Expenses', lowStock: 'Low stock', debtors: 'Debtors owe you',
  },
  ha: {
    home: 'Gida', invoices: 'Rasitoci', newInvoice: 'Sabon rasiti', check: 'Duba alert',
    business: 'Kasuwanci', outstanding: 'Sauran kudi', paidMonth: 'An biya wannan watan',
    overdue: 'Ya wuce lokaci', dueSoon: 'Masu bukatar kulawa', empty: 'Babu rasiti tukuna. Kirkiri na farko — kasa da dakika 30.',
    sendWhatsapp: 'Aika ta WhatsApp', remind: 'Tunatar', receipt: 'Aika rasiti',
    recordPayment: 'Rubuta biya', balance: 'Sauran', paid: 'An biya', books: 'Littafin kudi', todaySales: 'Sayarwa yau', todayProfit: 'Riba yau', expenses: 'Kudin da ya fita', lowStock: 'Kaya ya kare', debtors: 'Masu bin ka bashi',
  },
  yo: {
    home: 'Ile', invoices: 'Iwe owo', newInvoice: 'Iwe owo tuntun', check: 'Ye alert wo',
    business: 'Isowo', outstanding: 'Owo to ku', paidMonth: 'Ti a san losu yii',
    overdue: 'O ti pe ju', dueSoon: 'Ti o nilo akiyesi', empty: 'Ko si iwe owo sibe. Da akoko re sile — ko to iseju aaya 30.',
    sendWhatsapp: 'Fi ranse lori WhatsApp', remind: 'Ran leti', receipt: 'Fi risiti ranse',
    recordPayment: 'Ko isanwo sile', balance: 'Owo to ku', paid: 'Ti a san', books: 'Iwe akosile', todaySales: 'Tita oni', todayProfit: 'Ere oni', expenses: 'Inawo', lowStock: 'Oja n din ku', debtors: 'Awon ti o je o lowo',
  },
  ig: {
    home: 'Ulo', invoices: 'Akwukwo ugwo', newInvoice: 'Akwukwo ugwo ohuru', check: 'Lelee alert',
    business: 'Azumahia', outstanding: 'Ego foduru', paidMonth: "A kwuru n'onwa a",
    overdue: 'O gafela oge', dueSoon: 'Nke choro nlebara anya', empty: 'Onweghi akwukwo ugwo ugbu a. Mepụta nke mbu — o naghi ewe sekọnd 30.',
    sendWhatsapp: 'Zipu na WhatsApp', remind: 'Chetara', receipt: 'Zipu risiti',
    recordPayment: 'Dee ugwo', balance: 'Ego foduru', paid: 'A kwuru', books: 'Akwukwo ego', todaySales: 'Ire ahia taa', todayProfit: 'Uru taa', expenses: 'Mmefu', lowStock: 'Ngwa ahia na-ebelata', debtors: 'Ndi ji gi ugwo',
  },
}

const STATUS_STYLE: Record<string, string> = {
  unpaid: 'bg-amber-100 text-amber-800',
  part_paid: 'bg-sky-100 text-sky-800',
  paid: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-rose-100 text-rose-800',
  void: 'bg-slate-200 text-slate-600',
}

export default function App() {
  const path = window.location.pathname
  const publicInvoice = path.match(/^\/i\/([^/]+)$/)
  const publicReceipt = path.match(/^\/r\/([^/]+)$/)
  const publicProof = path.match(/^\/p\/([^/]+)$/)
  if (path === '/terms' || path === '/privacy' || path === '/refunds')
    return <><LegalPage page={path.slice(1) as 'terms' | 'privacy' | 'refunds'} /><SupportFab /></>
  if (path === '/admin') return <AdminDashboard />
  if (path === '/admin/feedback') return <AdminFeedback />
  // Floating support/feedback circle on landing, seller app and public
  // invoice/receipt/proof pages (offset clears nav / sticky CTA).
  if (publicInvoice)
    return <><PublicPage token={publicInvoice[1]} kind="invoice" /><SupportFab /></>
  if (publicReceipt)
    return <><PublicPage token={publicReceipt[1]} kind="receipt" /><SupportFab /></>
  if (publicProof)
    return <><PublicProofPage token={publicProof[1]} /><SupportFab /></>
  if (path === '/app') return <><SellerApp /><InstallPrompt offset="app" /><SupportFab offset="app" /></>
  // Landing page is the front door; the seller app lives at /app.
  return <><LandingPage /><InstallPrompt offset="landing" /><SupportFab offset="landing" /></>
}

function PublicPage({ token, kind }: { token: string; kind: 'invoice' | 'receipt' }) {
  const [data, setData] = useState<PublicInvoice | null>(null)
  const [error, setError] = useState('')
  const [copiedAccount, setCopiedAccount] = useState('')
  useEffect(() => {
    const load = kind === 'invoice' ? api.publicInvoice(token) : api.publicReceipt(token)
    load.then(setData).catch((e: Error) => setError(e.message))
  }, [token, kind])

  if (error)
    return (
      <main className="mx-auto w-full max-w-md px-4 py-16">
        <h1 className="text-center text-2xl font-extrabold">Biyani</h1>
        <p className="mt-3 text-center text-slate-600">{error}</p>
        <ReportBusiness kind={kind === 'receipt' ? 'receipts' : 'invoices'} token={token} />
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
        {data.verifiedBusiness && (
          <p className="mt-2 inline-flex min-h-11 items-center rounded-full bg-emerald-600 px-4 text-sm font-bold text-white">
            ✓ Verified Business
          </p>
        )}
        <p className="mt-1 text-sm text-emerald-100">For {data.customerName}</p>
        {data.voided && (
          <p className="mt-3 inline-block -rotate-3 rounded-lg border-4 border-slate-300 px-3 py-1 text-lg font-black tracking-widest text-slate-200">
            CANCELLED
          </p>
        )}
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
          {data.discountKobo > 0 && (<>
            <div className="flex justify-between text-slate-500"><dt>Subtotal</dt><dd>{formatNaira(data.subtotalKobo)}</dd></div>
            <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd>−{formatNaira(data.discountKobo)}</dd></div>
          </>)}
          <div className="flex justify-between"><dt>Total</dt><dd className="font-bold">{formatNaira(data.totalKobo)}</dd></div>
          <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd>{formatNaira(data.paidKobo)}</dd></div>
          <div className="flex justify-between text-base font-extrabold"><dt>Balance</dt><dd>{formatNaira(data.balanceKobo)}</dd></div>
          {data.dueDate && data.balanceKobo > 0 && (
            <div className="flex justify-between text-slate-500"><dt>Due</dt><dd>{data.dueDate}</dd></div>
          )}
        </dl>
        {data.voided && (
        <p className="mt-3 rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-600">
          This invoice was cancelled by the seller. No payment is due.
        </p>
      )}
      {data.note && <p className="mt-3 text-sm text-slate-600">{data.note}</p>}
      </section>

      {data.payTo && (data.payTo.paymentLink || data.payTo.accountNumber || data.payTo.accountNumber2) && (
        <section className={`${cardCls} mt-4`}>
          <h2 className="font-bold">Pay {data.businessName} directly</h2>
          {(() => {
            const accounts = data.payTo.accounts?.length
              ? data.payTo.accounts
              : [
                  data.payTo.bankName && data.payTo.accountNumber && data.payTo.accountName
                    ? { bankName: data.payTo.bankName, accountNumber: data.payTo.accountNumber, accountName: data.payTo.accountName }
                    : null,
                  data.payTo.bankName2 && data.payTo.accountNumber2 && data.payTo.accountName2
                    ? { bankName: data.payTo.bankName2, accountNumber: data.payTo.accountNumber2, accountName: data.payTo.accountName2 }
                    : null,
                ].filter((a): a is { bankName: string; accountNumber: string; accountName: string } => !!a)
            return accounts.length > 0 && (
              <div className="mt-2 space-y-3">
                {accounts.length > 1 && (
                  <p className="text-sm text-slate-600">Bank transfer — pay to either account:</p>
                )}
                {accounts.map((account, i) => (
                  <div key={`${account.accountNumber}-${i}`} className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      {accounts.length > 1 ? `Account ${i + 1}` : 'Bank account'}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed">
                      {account.bankName}
                      <br />
                      <strong className="text-lg tracking-wide">{account.accountNumber}</strong>
                      <br />
                      {account.accountName}
                    </p>
                    <button
                      type="button"
                      className="mt-2 inline-flex min-h-11 items-center rounded-full bg-emerald-700 px-4 text-sm font-bold text-white"
                      onClick={() => {
                        void navigator.clipboard?.writeText(account.accountNumber)
                          .then(() => setCopiedAccount(account.accountNumber))
                          .catch(() => setCopiedAccount(''))
                      }}
                    >
                      {copiedAccount === account.accountNumber
                        ? 'Copied ✓'
                        : `Copy account ${accounts.length > 1 ? i + 1 : ''} number`.trim()}
                    </button>
                  </div>
                ))}
              </div>
            )
          })()}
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
      <ReportBusiness kind={kind === 'receipt' ? 'receipts' : 'invoices'} token={token} />
      <p className="mt-6 text-center text-xs text-slate-400">Powered by Biyani</p>
    </main>
  )
}

type Tab = 'home' | 'books' | 'invoices' | 'new' | 'check' | 'business'

function SellerApp() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(devAuthEnabled)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [adminRole, setAdminRole] = useState<'super_admin' | 'admin' | null>(null)
  const [verification, setVerification] = useState<Verification | null>(null)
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
    setAdminRole(me.adminRole ?? null)
    setVerification(me.verification ?? null)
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
      <>
        {adminRole && (
          <div className="mx-auto w-full max-w-2xl px-4 pt-4">
            <AdminButton role={adminRole} block />
          </div>
        )}
        <ProfileForm
          initial={null}
          onSaved={async () => {
            await refresh()
          }}
        />
      </>
    )

  const tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'home', label: t.home, icon: '⌂' },
    { key: 'books', label: t.books, icon: '▦' },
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
            <p className="text-xs text-emerald-200">
              {profile.businessName}
              {verification?.status === 'verified' && (
                <span className="ml-2 rounded-full bg-emerald-600 px-2 py-0.5 font-bold text-white">
                  ✓ Verified Business
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
          {adminRole && <AdminButton role={adminRole} />}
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
            {verification && verification.status !== 'verified' && (
              <button className="mb-3 w-full rounded-2xl bg-amber-50 p-4 text-left text-sm text-amber-900"
                onClick={() => setTab('business')}>
                <strong>
                  {verification.status === 'pending'
                    ? 'Verification pending — '
                    : verification.status === 'frozen'
                      ? 'Account frozen — '
                      : 'Verify your business — '}
                </strong>
                {verification.status === 'pending'
                  ? 'admin is reviewing your documents. Books stay open; public sharing unlocks after approval.'
                  : verification.status === 'frozen'
                    ? 'public links are disabled. Tap for details.'
                    : 'public invoice/receipt/proof sharing needs admin verification. Your books and draft invoices stay open. Tap to verify.'}
              </button>
            )}
            <section className="grid grid-cols-3 gap-2">
              <Stat label={t.outstanding} value={formatNaira(dashboard?.outstandingKobo ?? 0)} />
              <Stat label={t.paidMonth} value={formatNaira(dashboard?.paidThisMonthKobo ?? 0)} />
              <Stat label={t.overdue} value={String(dashboard?.overdueCount ?? 0)} danger={(dashboard?.overdueCount ?? 0) > 0} />
            </section>
            {dashboard?.books && (
              <>
                <section className="mt-2 grid grid-cols-3 gap-2">
                  <Stat label={t.todaySales} value={formatNaira(dashboard.books.today.salesKobo)} />
                  <Stat label={t.todayProfit} value={formatNaira(dashboard.books.today.netProfitKobo)} danger={dashboard.books.today.netProfitKobo < 0} />
                  <Stat label={t.debtors} value={formatNaira(dashboard.debtorsKobo ?? dashboard.outstandingKobo)} />
                </section>
                {dashboard.books.lowStock.length > 0 && (
                  <button className="mt-2 w-full rounded-2xl bg-amber-50 p-3 text-left text-sm font-semibold text-amber-800"
                    onClick={() => setTab('books')}>
                    ⚠ {t.lowStock}: {dashboard.books.lowStock.map((p) => `${p.name} (${p.stockQty} ${p.unit})`).join(', ')}
                  </button>
                )}
              </>
            )}
            <h2 className="mb-2 mt-6 font-bold">{t.dueSoon}</h2>
            {dashboard && dashboard.dueSoon.length === 0 ? (
              <EmptyState text={t.empty} actionLabel={t.newInvoice} onAction={() => setTab('new')} />
            ) : (
              <InvoiceList invoices={dashboard?.dueSoon ?? []} t={t} onSelect={setSelected} />
            )}
          </>
        ) : tab === 'books' ? (
          <Books t={t} lang={lang} onChanged={refresh} />
        ) : tab === 'invoices' ? (
          invoices.length === 0 ? (
            <EmptyState text={t.empty} actionLabel={t.newInvoice} onAction={() => setTab('new')} />
          ) : (
            <InvoiceList invoices={invoices} t={t} onSelect={setSelected} />
          )
        ) : tab === 'new' ? (
          <NewInvoice
            lang={lang}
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
            <VerificationCard lang={lang} profile={profile}
              verification={verification} onChanged={refresh} />
            <AccountData />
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
        <div className="mx-auto grid max-w-2xl grid-cols-6">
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

/** Straight-to-/admin button, rendered only for admin/super-admin users. */
function AdminButton({ role, block }: { role: 'super_admin' | 'admin'; block?: boolean }) {
  return (
    <a
      href="/admin"
      aria-label={`Open admin dashboard (${role === 'super_admin' ? 'super-admin' : 'admin'})`}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-sm font-extrabold text-emerald-950 shadow-sm transition hover:bg-amber-300 ${block ? 'w-full' : ''}`}
    >
      <span aria-hidden>🛡</span> Admin
    </a>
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
          {invoice.math.discountKobo > 0 && (<>
            <div className="flex justify-between text-slate-500"><dt>Subtotal</dt><dd>{formatNaira(invoice.math.subtotalKobo)}</dd></div>
            <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd>−{formatNaira(invoice.math.discountKobo)}</dd></div>
          </>)}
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

      {invoice.voidedAt ? (
        <p className="mt-4 rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-600">
          Cancelled{invoice.voidReason ? ` — ${invoice.voidReason}` : ''}. No payment is due and this sale is out of your books.
        </p>
      ) : invoice.verificationStatus !== 'verified' ? (
      <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-bold">Private draft — not shareable yet</p>
        <p className="mt-1">
          {invoice.verificationStatus === 'frozen'
            ? 'This account is frozen, so public links are disabled. Contact support@biyani.com.ng.'
            : invoice.verificationStatus === 'pending'
              ? 'Verification is pending admin review. Once approved, WhatsApp sending and the public link unlock here.'
              : 'Verify your business in the Business tab before sending this invoice link or payment details to a customer. Recording payments and your books stay open.'}
        </p>
      </div>
      ) : (
      <div className="mt-4 grid gap-2">
        <a className={`${primaryBtn} w-full`} href={invoice.whatsapp.invoice ?? '#'} target="_blank" rel="noreferrer">
          {t.sendWhatsapp}
        </a>
        {invoice.math.balanceKobo > 0 ? (
          <button className={`${ghostBtn} w-full`} onClick={remind}>{t.remind}</button>
        ) : (
          <a className={`${ghostBtn} w-full`} href={invoice.whatsapp.receipt ?? '#'} target="_blank" rel="noreferrer">
            {t.receipt}
          </a>
        )}
        <p className="break-all text-center text-xs text-slate-400">{invoice.publicLink}</p>
      </div>
      )}

      {!invoice.voidedAt && <PaymentGuidance invoice={invoice} lang={lang} />}

      {!invoice.voidedAt && (
        <InvoiceCorrections invoice={invoice} onChanged={onChanged} />
      )}

      {!invoice.voidedAt && invoice.math.balanceKobo > 0 && (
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

function PaymentGuidance({ invoice, lang }: { invoice: Invoice; lang: Lang }) {
  const suggested = Math.min(invoice.math.balanceKobo, Math.ceil((invoice.math.totalKobo * 0.2) / 10000) * 10000)
  const [deposit, setDeposit] = useState(String(Math.round(suggested / 100)))
  const [copied, setCopied] = useState('')
  const verified = invoice.verificationStatus === 'verified'
  const smallBtn = 'inline-flex min-h-11 items-center justify-center rounded-full border border-emerald-600 bg-white px-3.5 py-2 text-[13px] font-semibold text-emerald-700'
  async function copy(label: string, text: string | null | undefined) {
    if (!text) return
    try { await navigator.clipboard.writeText(text); setCopied(label) } catch { setCopied('') }
  }
  const depositKobo = Math.max(0, Math.min(invoice.math.balanceKobo, Math.round((Number(deposit) || 0) * 100)))
  const podText = depositFirstPodMessage({
    businessName: (invoice.messages.agreement?.match(/from ([^:]+):/)?.[1] ?? 'your seller'), customerName: invoice.customer.name, invoiceNumber: invoice.number,
    totalKobo: invoice.math.totalKobo, balanceKobo: invoice.math.balanceKobo, depositKobo,
    dueDate: invoice.dueDate, link: invoice.publicLink ?? '',
  }, lang)
  const podLink = verified && invoice.publicLink
    ? `https://wa.me/${invoice.customer.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(podText)}` : null
  return (
    <div className={`${cardCls} mt-4 border border-emerald-100`}>
      <h3 className="font-bold">Payment safety &amp; agreements</h3>
      <p className="mt-1 text-sm text-slate-600">Before you release goods, confirm transfer proof yourself:</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {transferProofChecklist(lang).map((item) => <li key={item}>{item}</li>)}
      </ul>
      {verified && invoice.math.balanceKobo > 0 && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <a className={smallBtn} href={invoice.whatsapp.agreement ?? '#'} target="_blank" rel="noreferrer">Part-payment agreement</a>
            <a className={smallBtn} href={invoice.whatsapp.reminderFirm ?? '#'} target="_blank" rel="noreferrer">Firm reminder</a>
            <a className={smallBtn} href={invoice.whatsapp.reminderFinal ?? '#'} target="_blank" rel="noreferrer">Final reminder</a>
            <button type="button" className={smallBtn} onClick={() => copy('agreement', invoice.messages.agreement)}>Copy agreement</button>
          </div>
          <label className={`${labelCls} mt-4`} htmlFor="pod-deposit">Deposit-first POD deposit (₦)</label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="pod-deposit" className={`${inputCls} max-w-40`} inputMode="decimal" value={deposit}
              onChange={(e) => setDeposit(e.target.value)} />
            {podLink && <a className={smallBtn} href={podLink} target="_blank" rel="noreferrer">Send deposit-first POD</a>}
            <button type="button" className={smallBtn} onClick={() => copy('pod', podText)}>Copy POD message</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Suggested deposit is 20% of total — edit it to your delivery fee or policy. Balance is paid when the rider arrives.</p>
          {copied && <p className="mt-2 text-sm font-semibold text-emerald-700">Copied {copied} message.</p>}
        </>
      )}
    </div>
  )
}


function InvoiceCorrections({ invoice, onChanged }: {
  invoice: Invoice
  onChanged: (inv: Invoice) => Promise<void>
}) {
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount')
  const [discountValue, setDiscountValue] = useState(
    invoice.math.discountKobo ? String(invoice.math.discountKobo / 100) : '')
  const [voidReason, setVoidReason] = useState('')
  const [confirmVoid, setConfirmVoid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const hasPayments = invoice.payments.length > 0

  async function saveDiscount(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const value = Math.max(0, Number(discountValue) || 0)
      const { invoice: updated } = await api.updateDiscount(invoice.id,
        discountType === 'percent' ? { discountPercent: value } : { discountNaira: value })
      setNotice('Discount updated. Send the invoice link again so the customer sees the new total.')
      await onChanged(updated)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  async function voidIt() {
    setBusy(true); setError('')
    try {
      const { invoice: updated } = await api.voidInvoice(invoice.id, voidReason.trim())
      await onChanged(updated)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className={`${cardCls} mt-4`}>
      <h3 className="font-bold">Fix this invoice</h3>
      {error && <p className="mt-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <form onSubmit={saveDiscount}>
        <label className={`${labelCls} mt-3`} htmlFor="edit-discount">Discount (0 removes it)</label>
        <div className="flex gap-2">
          <input id="edit-discount" className={inputCls} inputMode="decimal"
            value={discountValue} onChange={(e) => setDiscountValue(e.target.value)}
            placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 5000'} />
          <select aria-label="Discount type" className="min-h-11 rounded-xl border border-slate-200 px-2"
            value={discountType} onChange={(e) => setDiscountType(e.target.value as 'amount' | 'percent')}>
            <option value="amount">₦ amount</option>
            <option value="percent">% percent</option>
          </select>
        </div>
        <button className={`${ghostBtn} mt-3 w-full`} disabled={busy}>Save discount</button>
      </form>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <h4 className="font-bold text-rose-700">Cancel this invoice</h4>
        {hasPayments ? (
          <p className="mt-1 text-sm text-slate-500">
            Payments are recorded on this invoice, so it cannot be cancelled.
            Refund the customer directly from your bank if needed.
          </p>
        ) : !confirmVoid ? (
          <button className="mt-2 min-h-11 w-full rounded-xl border border-rose-200 font-semibold text-rose-700"
            onClick={() => setConfirmVoid(true)}>
            Cancel invoice…
          </button>
        ) : (
          <>
            <label className={`${labelCls} mt-2`} htmlFor="void-reason">Reason (kept in your records)</label>
            <input id="void-reason" className={inputCls} value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)} placeholder="e.g. Created by mistake" />
            <p className="mt-2 text-sm text-slate-500">
              The customer link will show CANCELLED, balance becomes ₦0, and the sale leaves your books. This cannot be undone.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className={ghostBtn} onClick={() => setConfirmVoid(false)}>Keep invoice</button>
              <button className="min-h-11 rounded-xl bg-rose-600 font-bold text-white disabled:opacity-50"
                disabled={busy || voidReason.trim().length < 3} onClick={voidIt}>
                Yes, cancel it
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}
function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const keys = Object.keys(rows[0])
  const cell = (v: unknown) => {
    let text = v == null ? '' : String(v)
    if (/^[=+\-@]/.test(text)) text = `'${text}` // spreadsheet formula guard
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  return [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n')
}

function AccountData() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [showDelete, setShowDelete] = useState(false)

  async function exportJson() {
    setBusy(true); setError('')
    try {
      const data = await api.exportAccount()
      downloadFile('biyani-export.json', JSON.stringify(data, null, 2), 'application/json')
      setNotice('Export downloaded. Keep it somewhere safe — it is your backup.')
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  async function exportCsv() {
    setBusy(true); setError('')
    try {
      const data = await api.exportAccount() as {
        invoices: { number: string; createdAt: string; customer: { name: string; whatsapp: string }
          math: { subtotalKobo: number; discountKobo: number; totalKobo: number; paidKobo: number; balanceKobo: number; status: string }
          dueDate: string | null }[]
        sales: Record<string, unknown>[]; expenses: Record<string, unknown>[]
      }
      downloadFile('biyani-invoices.csv', toCsv(data.invoices.map((i) => ({
        number: i.number, date: i.createdAt.slice(0, 10), customer: i.customer.name,
        whatsapp: i.customer.whatsapp, subtotal_naira: i.math.subtotalKobo / 100,
        discount_naira: i.math.discountKobo / 100, total_naira: i.math.totalKobo / 100,
        paid_naira: i.math.paidKobo / 100, balance_naira: i.math.balanceKobo / 100,
        status: i.math.status, due_date: i.dueDate ?? '',
      }))), 'text/csv')
      downloadFile('biyani-sales.csv', toCsv(data.sales.map((sale) => ({
        date: String(sale.soldAt).slice(0, 10), customer: sale.customerName ?? '',
        total_naira: Number(sale.totalKobo) / 100, paid_naira: Number(sale.paidKobo) / 100,
        method: sale.method, source: sale.source,
      }))), 'text/csv')
      downloadFile('biyani-expenses.csv', toCsv(data.expenses.map((expense) => ({
        date: String(expense.spentAt).slice(0, 10), category: expense.category,
        description: expense.description, amount_naira: Number(expense.amountKobo) / 100,
        method: expense.method,
      }))), 'text/csv')
      setNotice('CSV files downloaded (invoices, sales, expenses).')
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  async function deleteIt() {
    setBusy(true); setError('')
    try {
      await api.deleteAccount(confirmEmail.trim())
      await supabase?.auth.signOut().catch(() => {})
      window.location.href = '/'
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <section className={`${cardCls} mt-4`}>
      <h2 className="text-xl font-extrabold">Your data</h2>
      <p className="mt-1 text-sm text-slate-500">
        Download everything (your backup), or delete your account permanently.
        See our <a className="font-semibold text-emerald-700 underline" href="/privacy">Privacy Notice</a>.
      </p>
      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button className={ghostBtn} disabled={busy} onClick={exportJson}>Export JSON</button>
        <button className={ghostBtn} disabled={busy} onClick={exportCsv}>Export CSV</button>
      </div>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="font-bold text-rose-700">Delete account</h3>
        {!showDelete ? (
          <button className="mt-2 min-h-11 w-full rounded-xl border border-rose-200 font-semibold text-rose-700"
            onClick={() => setShowDelete(true)}>
            Delete my account…
          </button>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-500">
              This permanently deletes your business profile, customers, invoices,
              books, stock, receipt photos and proof packs. Export first if you need a copy.
            </p>
            <label className={`${labelCls} mt-3`} htmlFor="delete-email">Type your account email to confirm</label>
            <input id="delete-email" className={inputCls} inputMode="email" autoComplete="email"
              value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder="you@example.com" />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className={ghostBtn} onClick={() => setShowDelete(false)}>Keep account</button>
              <button className="min-h-11 rounded-xl bg-rose-600 font-bold text-white disabled:opacity-50"
                disabled={busy || !confirmEmail.includes('@')} onClick={deleteIt}>
                Delete forever
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}


function NewInvoice({ lang, onCreated }: { lang: Lang; onCreated: (inv: Invoice) => Promise<void> }) {
  const [aiText, setAiText] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiInfo, setAiInfo] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerWhatsapp, setCustomerWhatsapp] = useState('')
  const [items, setItems] = useState([{ description: '', quantity: '1', unitPriceNaira: '' }])
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount')
  const [discountValue, setDiscountValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const subtotal = items.reduce(
    (sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.unitPriceNaira) || 0),
    0,
  )
  const discountInput = Math.max(0, Number(discountValue) || 0)
  const discount = discountType === 'percent'
    ? (subtotal * Math.min(discountInput, 100)) / 100
    : discountInput
  const total = subtotal - discount
  const discountTooBig = discount > 0 && total <= 0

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
        discountNaira: discountType === 'amount' && discountInput > 0 ? discountInput : null,
        discountPercent: discountType === 'percent' && discountInput > 0 ? discountInput : null,
      })
      await onCreated(invoice)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function runAi(overrideText?: string) {
    const noteText = overrideText ?? aiText
    if (noteText.trim().length < 3) return
    setAiBusy(true)
    setError('')
    try {
      const { draft } = await api.aiInvoiceDraft(noteText)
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
        <label className={labelCls} htmlFor="ai-note">AI invoice assistant — type or say the sale</label>
        <textarea id="ai-note" className={`${inputCls} min-h-20`} value={aiText}
          onChange={(e) => setAiText(e.target.value)}
          placeholder="Aisha bought 2 bags of rice 85k, paid 50k — English, Pidgin, Hausa, Yoruba or Igbo" />
        <VoiceInputButton lang={lang} contextLabel="sale" onTranscript={(spoken) => {
          const combined = appendTranscript(aiText, spoken)
          setAiText(combined)
          void runAi(combined)
        }} />
        <button type="button" className={`${primaryBtn} mt-2 w-full`} disabled={aiBusy} onClick={() => void runAi()}>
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
          <label className={labelCls} htmlFor={`item-${idx}-name`}>
            Item name{items.length > 1 ? ` ${idx + 1}` : ''}
          </label>
          <input
            id={`item-${idx}-name`}
            className={inputCls} required placeholder="e.g. Bag of rice"
            value={item.description}
            onChange={(e) => setItems(items.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))}
          />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls} htmlFor={`item-${idx}-qty`}>Quantity</label>
              <input
                id={`item-${idx}-qty`}
                className={inputCls} required inputMode="decimal"
                placeholder="e.g. 3" value={item.quantity}
                onChange={(e) => setItems(items.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor={`item-${idx}-price`}>Unit price (₦ each)</label>
              <input
                id={`item-${idx}-price`}
                className={inputCls} required inputMode="decimal"
                placeholder="e.g. 1000" value={item.unitPriceNaira}
                onChange={(e) => setItems(items.map((it, i) => (i === idx ? { ...it, unitPriceNaira: e.target.value } : it)))}
              />
            </div>
          </div>
          {(Number(item.quantity) || 0) > 0 && (Number(item.unitPriceNaira) || 0) > 0 && (
            <p className="mt-2 text-sm text-slate-500">
              {item.quantity} × {formatNaira(Math.round((Number(item.unitPriceNaira) || 0) * 100))} ={' '}
              <span className="font-semibold text-slate-700">
                {formatNaira(Math.round((Number(item.quantity) || 0) * (Number(item.unitPriceNaira) || 0) * 100))}
              </span>
            </p>
          )}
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

      <h3 className="mb-2 mt-5 font-bold">Discount (optional)</h3>
      <div className="rounded-2xl bg-slate-50 p-3">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Discount type">
          <button type="button" aria-pressed={discountType === 'amount'}
            className={`min-h-11 rounded-xl font-semibold ${discountType === 'amount' ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600'}`}
            onClick={() => setDiscountType('amount')}>₦ amount</button>
          <button type="button" aria-pressed={discountType === 'percent'}
            className={`min-h-11 rounded-xl font-semibold ${discountType === 'percent' ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600'}`}
            onClick={() => setDiscountType('percent')}>% percent</button>
        </div>
        <label className={`${labelCls} mt-3`} htmlFor="discount">
          {discountType === 'percent' ? 'Discount %' : 'Discount amount (₦)'}
        </label>
        <input id="discount" className={inputCls} inputMode="decimal"
          placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 5000'}
          value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between text-slate-500">
            <dt>Subtotal</dt><dd>{formatNaira(Math.round(subtotal * 100))}</dd>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <dt>Discount</dt><dd>−{formatNaira(Math.round(discount * 100))}</dd>
            </div>
          )}
          <div className="flex justify-between text-base font-extrabold">
            <dt>Total to pay</dt><dd>{formatNaira(Math.max(0, Math.round(total * 100)))}</dd>
          </div>
        </dl>
        {discountTooBig && (
          <p className="mt-2 text-sm text-rose-700">Discount must be less than the subtotal.</p>
        )}
      </div>

      <label className={`${labelCls} mt-4`} htmlFor="due">Due date (optional)</label>
      <input id="due" type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      <label className={`${labelCls} mt-3`} htmlFor="note">Note (optional)</label>
      <input id="note" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder="e.g. Delivery included" />

      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <button className={`${primaryBtn} mt-5 w-full`} disabled={busy || discountTooBig}>
        {busy ? 'Creating…' : `Create invoice · ${formatNaira(Math.max(0, Math.round(total * 100)))}`}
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
      <div className="mt-3 rounded-2xl bg-amber-50 p-3">
        <p className="text-sm font-bold text-amber-900">Transfer-proof checklist</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">
          {transferProofChecklist('en').map((item) => <li key={item}>{item}</li>)}
        </ul>
      </div>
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
    bankName2: initial?.bankName2 ?? '',
    accountNumber2: initial?.accountNumber2 ?? '',
    accountName2: initial?.accountName2 ?? '',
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
        bankName2: form.bankName2 || null,
        accountNumber2: form.accountNumber2 || null,
        accountName2: form.accountName2 || null,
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
        <p className="mt-1 text-sm text-slate-500">
          Add one bank account, or two — customers can pay to either one.
        </p>
        {field('bankName', 'First bank name', { placeholder: 'e.g. GTBank / OPay / Moniepoint' })}
        {field('accountNumber', 'First account number (10 digits)', { inputMode: 'numeric', placeholder: '0123456789' })}
        {field('accountName', 'First account name', { placeholder: 'Name on the first account' })}
        <h4 className="mt-5 font-bold">Second bank account (optional)</h4>
        {field('bankName2', 'Second bank name (optional)', { placeholder: 'e.g. Access / PalmPay / Moniepoint' })}
        {field('accountNumber2', 'Second account number (10 digits, optional)', { inputMode: 'numeric', placeholder: '0123456789' })}
        {field('accountName2', 'Second account name (optional)', { placeholder: 'Name on the second account' })}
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


function ProofSnapshotView({ snap }: { snap: ProofSnapshot }) {
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-3 py-1.5 text-sm"><dt className="text-slate-600">{label}</dt><dd className="font-bold text-right">{value}</dd></div>
  )
  return (
    <>
      <section className={`${cardCls} mt-4`}>
        <h2 className="font-bold">Trading record</h2>
        <dl className="mt-2 divide-y divide-slate-50">
          {row('Records since', snap.firstRecordDate ?? '—')}
          {row('Months of records', String(snap.monthsActive))}
          {row('Total sales', `${formatNaira(snap.totals.salesKobo)} (${snap.totals.saleCount} sales)`)}
          {row('Collected', formatNaira(snap.totals.collectedKobo))}
          {row('Customers still owe', formatNaira(snap.totals.outstandingKobo))}
          {row('Expenses', formatNaira(snap.totals.expensesKobo))}
          {row('Net profit (sales − cost − expenses)', formatNaira(snap.totals.netProfitKobo))}
          {row('Stock value at cost', `${formatNaira(snap.stock.stockValueKobo)} (${snap.stock.productCount} products)`)}
          {row('Day closes', `${snap.dayCloses.count} (${snap.dayCloses.balancedCount} balanced)`)}
        </dl>
      </section>
      <section className={`${cardCls} mt-4`}>
        <h2 className="font-bold">Invoices &amp; payment record</h2>
        <dl className="mt-2 divide-y divide-slate-50">
          {row('Invoices issued', String(snap.debtors.invoiceCount))}
          {row('Fully paid', String(snap.debtors.paidInvoiceCount))}
          {row('Part-paid', String(snap.debtors.partPaidCount))}
          {row('Invoiced', formatNaira(snap.debtors.invoicedKobo))}
          {row('Collected on invoices', formatNaira(snap.debtors.invoiceCollectedKobo))}
          {row('Collection rate', snap.debtors.collectionRatePercent !== null ? `${snap.debtors.collectionRatePercent}%` : '—')}
        </dl>
      </section>
      <section className={`${cardCls} mt-4`}>
        <h2 className="font-bold">Last 6 months</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase text-slate-500">
              <th className="py-1 pr-2">Month</th><th className="py-1 pr-2">Sales</th>
              <th className="py-1 pr-2">Collected</th><th className="py-1">Profit</th></tr></thead>
            <tbody>
              {snap.monthly.map((m) => (
                <tr key={m.month} className="border-t border-slate-50">
                  <td className="py-1.5 pr-2 font-semibold">{m.month}</td>
                  <td className="py-1.5 pr-2">{formatNaira(m.salesKobo)}</td>
                  <td className="py-1.5 pr-2">{formatNaira(m.collectedKobo)}</td>
                  <td className={`py-1.5 font-semibold ${m.netProfitKobo < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{formatNaira(m.netProfitKobo)}</td>
                </tr>))}
            </tbody>
          </table>
        </div>
      </section>
      <section className={`${cardCls} mt-4`}>
        <h2 className="font-bold">Credit-readiness indicator: {snap.credit.score}/100 · {snap.credit.bandLabel}</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {snap.credit.factors.map((f) => (
            <li key={f.key}>
              <span className="flex justify-between gap-2"><strong>{f.label}</strong><span>{f.points}/{f.maxPoints}</span></span>
              <span className="block h-2 rounded-full bg-slate-100"><span className="block h-2 rounded-full bg-emerald-600" style={{ width: `${(f.points / f.maxPoints) * 100}%` }} /></span>
              <span className="text-slate-600">{f.explanation}</span>
            </li>))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">{snap.credit.disclaimer}</p>
      </section>
      <p className="mt-4 text-xs leading-relaxed text-slate-500">{snap.note}</p>
    </>
  )
}

function PublicProofPage({ token }: { token: string }) {
  const [data, setData] = useState<{ title: string | null; snapshot: ProofSnapshot;
    verifiedBusiness?: boolean } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.publicProof(token).then(setData).catch((e: Error) => setError(e.message))
  }, [token])
  if (error)
    return (
      <main className="mx-auto w-full max-w-md px-4 py-16">
        <h1 className="text-center text-2xl font-extrabold">Biyani</h1>
        <p className="mt-3 text-center text-slate-600">{error}</p>
        <ReportBusiness kind="proof" token={token} />
      </main>
    )
  if (!data) return <main className="px-4 py-16 text-center text-slate-500">Loading proof pack…</main>
  const snap = data.snapshot
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 print:max-w-none print:pb-4">
      <header className="rounded-3xl bg-[#052e22] p-5 text-white print:rounded-none">
        <p className="text-xs uppercase tracking-widest text-emerald-300">Biyani proof pack</p>
        <h1 className="mt-1 text-2xl font-extrabold">{snap.businessName}</h1>
        {data.verifiedBusiness && (
          <p className="mt-2 inline-flex min-h-11 items-center rounded-full bg-emerald-600 px-4 text-sm font-bold text-white">
            ✓ Verified Business
          </p>
        )}
        <p className="text-sm text-emerald-100">
          {data.title ? `${data.title} · ` : ''}Generated {new Date(snap.generatedAt).toLocaleString('en-NG')}
        </p>
      </header>
      <ProofSnapshotView snap={snap} />
      <button className={`${primaryBtn} mt-4 w-full print:hidden`} onClick={() => window.print()}>
        Print / save as PDF
      </button>
      <div className="print:hidden"><ReportBusiness kind="proof" token={token} /></div>
      <p className="mt-6 text-center text-xs text-slate-400">Powered by Biyani — proof, not promises.</p>
    </main>
  )
}

function ProofCard({ act }: { act: (fn: () => Promise<string>) => Promise<void> }) {
  const [credit, setCredit] = useState<CreditReadiness | null>(null)
  const [margins, setMargins] = useState<ProductMargin[]>([])
  const [packs, setPacks] = useState<ProofPackMeta[]>([])
  const [daily, setDaily] = useState<{ message: string; whatsappShare: string } | null>(null)
  const [verification, setVerification] = useState<Verification | null>(null)
  const [title, setTitle] = useState('')
  const [priceForm, setPriceForm] = useState({ costNaira: '', targetMarginPercent: '25', feePercent: '0', fixedFeesNaira: '0' })
  const [suggestion, setSuggestion] = useState<PriceSuggestion | null>(null)
  const load = useCallback(async () => {
    const r = await api.proof()
    setCredit(r.credit); setMargins(r.margins); setPacks(r.packs); setDaily(r.dailySummary)
    setVerification(r.verification ?? null)
  }, [])
  useEffect(() => { load().catch(() => {}) }, [load])
  const flagged = margins.filter((m) => m.flag !== 'ok')
  return (
    <section className={cardCls}>
      <h3 className="font-bold">Proof pack &amp; credit readiness</h3>
      <p className="mt-1 text-sm text-slate-600">
        A dated snapshot of your sales, profit and payment record to show a lender, partner or
        investor. You control sharing — revoke any link anytime.
      </p>
      {credit && (
        <div className="mt-3 rounded-2xl bg-emerald-50 p-3">
          <p className="text-lg font-extrabold">{credit.score}/100 · {credit.bandLabel}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {credit.factors.map((f) => (
              <li key={f.key} className="flex justify-between gap-2">
                <span>{f.label}</span><strong>{f.points}/{f.maxPoints}</strong>
              </li>))}
          </ul>
          <p className="mt-2 text-xs text-slate-600">{credit.disclaimer}</p>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <input className={inputCls} aria-label="Proof pack title optional" placeholder="Title (optional, e.g. For loan officer)"
          value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {verification && verification.status !== 'verified' && (
        <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Verification required to share proof packs.</strong>{' '}
          {verification.status === 'pending'
            ? 'Admin is reviewing your documents.'
            : verification.status === 'frozen'
              ? 'This account is frozen; public links are disabled.'
              : 'Verify your business in the Business tab first. Your private credit-readiness preview above stays available.'}
        </p>
      )}
      <button className={`${primaryBtn} mt-2 w-full`}
        disabled={verification !== null && verification.status !== 'verified'}
        onClick={() => void act(async () => {
        const { pack } = await api.createProofPack(title)
        setTitle(''); await load()
        return `Proof pack created: ${pack.link}`
      })}>Create proof pack</button>
      {packs.length > 0 && (
        <ul className="mt-3 space-y-2 text-sm">
          {packs.map((pk) => (
            <li key={pk.id} className="rounded-2xl bg-slate-50 p-3">
              <span className="flex justify-between gap-2">
                <strong>{pk.title || 'Proof pack'}</strong>
                <span className="text-slate-500">{new Date(pk.createdAt).toLocaleDateString('en-NG')} · {pk.viewCount} views</span>
              </span>
              {pk.revokedAt
                ? <span className="mt-1 block font-semibold text-rose-600">Sharing turned off</span>
                : <>
                    {pk.link
                      ? <a className="mt-1 block break-all font-semibold text-emerald-700" href={pk.link} target="_blank" rel="noreferrer">{pk.link}</a>
                      : <span className="mt-1 block font-semibold text-amber-700">Sharing paused until verification is approved</span>}
                    <span className="mt-2 flex flex-wrap gap-2">
                      {pk.whatsappShare && (
                        <a className="flex min-h-11 items-center rounded-xl bg-emerald-700 px-3 font-semibold text-white"
                          href={pk.whatsappShare} target="_blank" rel="noreferrer">Share on WhatsApp</a>
                      )}
                      {pk.link && (
                        <button className="min-h-11 rounded-xl bg-white px-3 font-semibold text-slate-700"
                          onClick={() => void navigator.clipboard?.writeText(pk.link!)}>Copy link</button>
                      )}
                      <button className="min-h-11 rounded-xl bg-white px-3 font-semibold text-rose-600"
                        onClick={() => void act(async () => { await api.revokeProofPack(pk.id); await load(); return 'Sharing turned off for that proof pack.' })}>
                        Turn off sharing</button>
                    </span>
                  </>}
            </li>))}
        </ul>
      )}
      {daily && (
        <div className="mt-4">
          <h4 className="font-bold">Today&apos;s summary</h4>
          <pre className="mt-1 whitespace-pre-wrap rounded-2xl bg-slate-50 p-3 text-sm">{daily.message}</pre>
          <a className={`${ghostBtn} mt-2 w-full`} href={daily.whatsappShare} target="_blank" rel="noreferrer">
            Share today&apos;s summary on WhatsApp
          </a>
        </div>
      )}
      <div className="mt-5 border-t border-slate-100 pt-4">
        <h4 className="font-bold">Pricing advisor</h4>
        <p className="mt-1 text-sm text-slate-600">Cost + the margin you want + fees = a price that actually leaves profit.</p>
        <form className="mt-2" onSubmit={(e) => { e.preventDefault(); void act(async () => {
          const r = await api.suggestPrice({ costNaira: Number(priceForm.costNaira),
            targetMarginPercent: Number(priceForm.targetMarginPercent),
            feePercent: Number(priceForm.feePercent), fixedFeesNaira: Number(priceForm.fixedFeesNaira) })
          setSuggestion(r.suggestion)
          return r.suggestion.explanation
        }) }}>
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} required inputMode="decimal" aria-label="Cost naira" placeholder="Cost ₦"
              value={priceForm.costNaira} onChange={(e) => setPriceForm({ ...priceForm, costNaira: e.target.value })} />
            <input className={inputCls} required inputMode="decimal" aria-label="Target margin percent" placeholder="Margin %"
              value={priceForm.targetMarginPercent} onChange={(e) => setPriceForm({ ...priceForm, targetMarginPercent: e.target.value })} />
            <input className={inputCls} inputMode="decimal" aria-label="Fee percent" placeholder="Fees % (payment/commission)"
              value={priceForm.feePercent} onChange={(e) => setPriceForm({ ...priceForm, feePercent: e.target.value })} />
            <input className={inputCls} inputMode="decimal" aria-label="Fixed fees naira per unit" placeholder="Fixed fees ₦/unit"
              value={priceForm.fixedFeesNaira} onChange={(e) => setPriceForm({ ...priceForm, fixedFeesNaira: e.target.value })} />
          </div>
          <button className={`${ghostBtn} mt-2 w-full`}>Suggest price</button>
        </form>
        {suggestion && (
          <p className="mt-2 rounded-2xl bg-emerald-50 p-3 text-sm" role="status">
            <strong className="text-lg">{formatNaira(suggestion.suggestedPriceKobo)}</strong><br />{suggestion.explanation}
          </p>
        )}
        {flagged.length > 0 && (
          <>
            <h4 className="mt-4 font-bold">Check these prices</h4>
            <ul className="mt-1 space-y-1 text-sm">
              {flagged.map((m) => (
                <li key={m.productId ?? m.name} className="flex justify-between gap-2">
                  <span>{m.name} · sell {formatNaira(m.sellKobo)} · cost {formatNaira(m.costKobo)}
                    {m.marginPercent !== null ? ` · margin ${m.marginPercent}%` : ''}</span>
                  <strong className={m.flag === 'selling_at_loss' ? 'text-rose-600' : 'text-amber-700'}>
                    {m.flag === 'selling_at_loss' ? 'At a loss' : m.flag === 'low_margin' ? 'Low margin'
                      : m.flag === 'missing_cost' ? 'Add cost' : 'Add price'}
                    {m.suggestedPriceKobo ? ` → try ${formatNaira(m.suggestedPriceKobo)}` : ''}
                  </strong>
                </li>))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

function AskBooks() {
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<AskAnswer | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const suggestions = ['How much did I sell this week?', 'Who dey owe me?', 'Wetin sell pass?', 'Nawa riba ta yau?', 'What is running low?']
  async function ask(q: string) {
    if (q.trim().length < 3) return
    setBusy(true); setError('')
    try { setResult((await api.askBooks(q)).answer) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className={cardCls}>
      <h3 className="font-bold">Ask your books</h3>
      <p className="mt-1 text-sm text-slate-600">English, Pidgin, Hausa, Yoruba or Igbo. Answers come only from your own records — no invented numbers.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button key={s} type="button" className="min-h-11 rounded-full bg-emerald-50 px-3 text-sm font-semibold text-emerald-800"
            onClick={() => { setQuestion(s); void ask(s) }}>{s}</button>
        ))}
      </div>
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void ask(question) }}>
        <input className={inputCls} value={question} onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. How much profit this month?" aria-label="Ask your books" />
        <button className={`${primaryBtn} mt-2 w-full`} disabled={busy}>{busy ? 'Checking your records…' : 'Ask'}</button>
      </form>
      {error && <p className="mt-2 text-sm text-rose-700">{error}</p>}
      {result && (
        <div className="mt-3 rounded-2xl bg-emerald-50 p-3" role="status">
          <p className="font-semibold text-emerald-950">{result.answer}</p>
          <p className="mt-1 text-xs text-emerald-800">
            From your records{result.engine.includes('llm') ? ' (AI helped understand the question; numbers are from your books)' : ''}.
          </p>
        </div>
      )}
    </section>
  )
}

function DayCloseCard({ closes, act }: { closes: DayClose[]; act: (fn: () => Promise<string>) => Promise<void> }) {
  const todayStr = new Date().toISOString().slice(0, 10)
  const [date, setDate] = useState(todayStr)
  const [cash, setCash] = useState('')
  const [transfer, setTransfer] = useState('')
  const [pos, setPos] = useState('')
  const [preview, setPreview] = useState<{ recordedSalesKobo: number; recordedCollectedKobo: number; expensesKobo: number; saleCount: number } | null>(null)
  useEffect(() => {
    api.dayClosePreview(date).then((r) => setPreview(r.totals)).catch(() => setPreview(null))
  }, [date, closes.length])
  const counted = (Number(cash) || 0) + (Number(transfer) || 0) + (Number(pos) || 0)
  const gap = preview ? Math.round(counted * 100) - preview.recordedCollectedKobo : 0
  return (
    <section className={cardCls}>
      <h3 className="font-bold">Close the day</h3>
      <p className="mt-1 text-sm text-slate-600">Count cash + transfers received. Biyani compares with recorded collections and flags forgotten sales.</p>
      {preview && (
        <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
          Recorded {date}: sales <strong>{formatNaira(preview.recordedSalesKobo)}</strong> ({preview.saleCount}),
          collected <strong>{formatNaira(preview.recordedCollectedKobo)}</strong>,
          expenses {formatNaira(preview.expensesKobo)}.
          {counted > 0 && <> Counted {formatNaira(Math.round(counted * 100))} — gap{' '}
            <strong className={gap === 0 ? 'text-emerald-700' : gap > 0 ? 'text-amber-700' : 'text-rose-600'}>
              {gap >= 0 ? '+' : ''}{formatNaira(gap)}</strong>.</>}
        </p>
      )}
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void act(async () => {
        const { close } = await api.saveDayClose({ closeDate: date, cashNaira: Number(cash || 0),
          transferNaira: Number(transfer || 0), posNaira: Number(pos || 0) })
        return close.message ?? `Day closed: gap ${formatNaira(close.gapKobo)}.`
      }) }}>
        <label className={labelCls} htmlFor="close-date">Date</label>
        <input id="close-date" type="date" className={inputCls} max={todayStr} value={date}
          onChange={(e) => setDate(e.target.value)} required />
        <div className="mt-2 grid grid-cols-3 gap-2">
          <input className={inputCls} inputMode="decimal" aria-label="Cash counted naira" placeholder="Cash ₦"
            value={cash} onChange={(e) => setCash(e.target.value)} />
          <input className={inputCls} inputMode="decimal" aria-label="Transfers received naira" placeholder="Transfer ₦"
            value={transfer} onChange={(e) => setTransfer(e.target.value)} />
          <input className={inputCls} inputMode="decimal" aria-label="POS received naira" placeholder="POS ₦"
            value={pos} onChange={(e) => setPos(e.target.value)} />
        </div>
        <button className={`${primaryBtn} mt-3 w-full`}>Save day close</button>
      </form>
      {closes.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {closes.slice(0, 5).map((c) => (
            <li key={c.id} className="flex justify-between gap-2">
              <span>{c.closeDate} · counted {formatNaira(c.countedKobo)}</span>
              <strong className={c.gapKobo === 0 ? 'text-emerald-700' : c.gapKobo > 0 ? 'text-amber-700' : 'text-rose-600'}>
                {c.gapKobo >= 0 ? '+' : ''}{formatNaira(c.gapKobo)}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Compress a receipt photo on-device (max 1280px JPEG) before upload. */
async function fileToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Could not read that photo'))
      reader.readAsDataURL(file)
    })
  }
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

function ReceiptPhotoCard({ photos, act }: { photos: ReceiptPhotoMeta[]; act: (fn: () => Promise<string>) => Promise<void> }) {
  const [dataUrl, setDataUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [engine, setEngine] = useState('manual')
  const [note, setNote] = useState('')
  const [form, setForm] = useState({ kind: 'expense', description: '', amountNaira: '', category: 'other' })
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState('')

  async function onFile(file: File | undefined) {
    if (!file) return
    setBusy(true); setNote('')
    try {
      const url = await fileToDataUrl(file)
      setDataUrl(url); setFileName(file.name)
      const { draft } = await api.extractReceipt(url, file.name)
      setEngine(draft.engine); setNote(draft.note)
      setForm((f) => ({ ...f,
        description: draft.description ?? f.description,
        amountNaira: draft.amountNaira ? String(draft.amountNaira) : f.amountNaira,
        category: draft.category ?? f.category }))
    } catch (e) { setNote((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <section className={cardCls}>
      <h3 className="font-bold">Receipt photo</h3>
      <p className="mt-1 text-sm text-slate-600">
        Snap a receipt. We prepare the entry; you approve it before it enters your books — nothing is recorded until you say yes.
      </p>
      <label className={`${ghostBtn} mt-3 w-full cursor-pointer`}>
        {busy ? 'Reading photo…' : dataUrl ? 'Choose a different photo' : 'Take / choose receipt photo'}
        <input type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0])} />
      </label>
      {dataUrl && <img src={dataUrl} alt="Receipt preview" className="mt-3 max-h-64 w-full rounded-2xl object-contain bg-slate-50" />}
      {note && <p className="mt-2 text-sm text-slate-600" role="status">{note}</p>}
      {dataUrl && (
        <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void act(async () => {
          await api.saveReceiptPhoto({ dataUrl, fileName: fileName || 'receipt.jpg',
            kind: form.kind, ocrEngine: engine, queueForApproval: true,
            draftCategory: form.category, draftDescription: form.description,
            draftAmountNaira: Number(form.amountNaira), draftMethod: 'cash' })
          setDataUrl(''); setForm({ kind: 'expense', description: '', amountNaira: '', category: 'other' })
          return 'Receipt queued for approval below — approve it to add it to your books.'
        }) }}>
          <div className="grid grid-cols-2 gap-2">
            <select className={inputCls} aria-label="Record type" value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="expense">Expense (money out)</option>
              <option value="sale">Sale (money in)</option>
            </select>
            <select className={inputCls} aria-label="Category" value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {['stock','transport','rent','fuel','data','staff','packaging','fees','other'].map((c) =>
                <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <input className={`${inputCls} mt-2`} required aria-label="Description" placeholder="What was it for?"
            value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <input className={`${inputCls} mt-2`} required inputMode="decimal" aria-label="Amount naira" placeholder="Amount ₦"
            value={form.amountNaira} onChange={(e) => setForm({ ...form, amountNaira: e.target.value })} />
          <button className={`${primaryBtn} mt-3 w-full`}>Queue for approval</button>
        </form>
      )}
      {photos.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm">
          {photos.slice(0, 8).map((ph) => (
            <li key={ph.id} className="flex items-center justify-between gap-2">
              <span>{new Date(ph.createdAt).toLocaleDateString('en-NG')} · {ph.kind} · {ph.fileName}</span>
              <span className="flex gap-1">
                <button className="min-h-11 px-2 font-semibold text-emerald-700"
                  onClick={() => void api.getReceiptPhoto(ph.id).then((r) => setViewing(r.photo.dataUrl))}>View</button>
                <button className="min-h-11 px-2 font-semibold text-slate-400" aria-label={`Delete photo ${ph.fileName}`}
                  onClick={() => void act(async () => { await api.deleteReceiptPhoto(ph.id); return 'Receipt photo deleted.' })}>✕</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {viewing && (
        <div>
          <img src={viewing} alt="Saved receipt" className="mt-3 max-h-96 w-full rounded-2xl object-contain bg-slate-50" />
          <button className={`${ghostBtn} mt-2 w-full`} onClick={() => setViewing('')}>Close photo</button>
        </div>
      )}
    </section>
  )
}


function Books({ t, lang, onChanged }: { t: Record<string, string>; lang: Lang; onChanged: () => Promise<void> }) {
  const [summary, setSummary] = useState<BooksSummary | null>(null)
  const [sales, setSales] = useState<Sale[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [closes, setCloses] = useState<DayClose[]>([])
  const [photos, setPhotos] = useState<ReceiptPhotoMeta[]>([])
  const [queue, setQueue] = useState<ReceiptPhotoMeta[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [quickText, setQuickText] = useState('')
  const [saleForm, setSaleForm] = useState({ productId: '', description: '', quantity: '1', unitPriceNaira: '', paidNaira: '', customerName: '' })
  const [expenseForm, setExpenseForm] = useState({ category: 'other', description: '', amountNaira: '' })
  const [productForm, setProductForm] = useState({ name: '', unit: 'piece', costNaira: '', sellNaira: '', stockQty: '', lowStockThreshold: '5' })
  const [section, setSection] = useState<'today' | 'record' | 'stock' | 'more'>('today')

  const load = useCallback(async () => {
    const data = await api.books()
    setSummary(data.summary); setSales(data.sales); setExpenses(data.expenses); setProducts(data.products); setCloses(data.closes ?? []); setPhotos(data.photos ?? []); setQueue(data.queue ?? [])
  }, [])
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])

  async function act(fn: () => Promise<string>) {
    setError(''); setNotice('')
    try { setNotice(await fn()); await load(); await onChanged() }
    catch (e) { setError((e as Error).message) }
  }

  async function quickDraft(overrideText?: string) {
    const noteText = overrideText ?? quickText
    if (noteText.trim().length < 3) return
    await act(async () => {
      const { draft } = await api.aiInvoiceDraft(noteText)
      const item = draft.items[0]
      if (item) setSaleForm((f) => ({ ...f, description: item.description, quantity: String(item.quantity),
        unitPriceNaira: String(item.unitPriceNaira), customerName: draft.customerName ?? f.customerName,
        paidNaira: draft.paidNaira !== null && draft.paidNaira !== undefined ? String(draft.paidNaira) : f.paidNaira }))
      return `Draft ready (${Math.round(draft.confidence * 100)}% confident). Check the sale form below, then save.`
    })
  }

  const period = (label: string, p: BooksSummary['today'] | undefined) => (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-base font-extrabold">{formatNaira(p?.salesKobo ?? 0)}</p>
      <p className="text-xs text-slate-500">
        profit {formatNaira(p?.netProfitKobo ?? 0)}
        {p?.marginPercent !== null && p?.marginPercent !== undefined ? ` · margin ${p.marginPercent}%` : ''}
        <br />expenses {formatNaira(p?.expensesKobo ?? 0)} · {p?.saleCount ?? 0} sales
      </p>
    </div>
  )

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-extrabold">{t.books}</h2>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      <nav aria-label="Books sections" className="grid grid-cols-4 gap-1 rounded-2xl bg-white p-1 shadow-sm">
        {([['today', 'Today'], ['record', 'Record'], ['stock', 'Stock'], ['more', 'More']] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}
            className={`min-h-11 rounded-xl px-2 text-sm font-bold ${section === key ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>{label}</button>
        ))}
      </nav>
      {section === 'today' && (<>
      <div className="grid grid-cols-3 gap-2">
        {period('Today', summary?.today)}{period('This week', summary?.week)}{period('This month', summary?.month)}
      </div>
      {summary && summary.lowStock.length > 0 && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          ⚠ {t.lowStock}: {summary.lowStock.map((p) => `${p.name} (${p.stockQty} ${p.unit} left)`).join(', ')}
        </p>
      )}
      {summary?.reorder && summary.reorder.length > 0 && (
        <section className={cardCls} aria-label="Reorder reminders">
          <h3 className="font-bold text-[#0F172A]">Reorder reminder</h3>
          <p className="mt-1 text-sm text-slate-600">Based on your last 14 days of recorded sales — reorder before you run out.</p>
          <ul className="mt-3 space-y-3">
            {summary.reorder.map((r) => (
              <li key={r.productId} className="rounded-2xl border border-amber-200 bg-[#FFFBEB] p-3">
                <p className="text-sm font-bold text-[#0F172A]">
                  {r.urgency === 'out' ? '🔴' : r.urgency === 'low' ? '🟠' : '🟡'} {r.name} — {r.stockQty} {r.unit} left
                </p>
                <p className="mt-1 text-sm text-slate-600">{r.reason}. Suggested reorder: <b>{r.suggestedQty} {r.unit}</b>
                  {r.estimatedCostKobo > 0 ? <> · about {formatNaira(r.estimatedCostKobo)} at your cost price</> : null}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <a className="inline-flex min-h-12 items-center rounded-full bg-[#047857] px-[18px] py-[9px] text-[13px] font-semibold text-white md:min-h-9"
                    href={`https://wa.me/?text=${encodeURIComponent(r.message)}`} target="_blank" rel="noreferrer">
                    Message supplier on WhatsApp</a>
                  <button className="inline-flex min-h-12 items-center rounded-full border border-[#047857] bg-white px-[18px] py-[9px] text-[13px] font-semibold text-[#047857] md:min-h-9"
                    onClick={() => void act(async () => {
                      await api.adjustStock(r.productId, r.suggestedQty)
                      return `Restocked ${r.suggestedQty} ${r.unit} of ${r.name}.`
                    })}>I restocked {r.suggestedQty}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {queue.length > 0 && (
        <section className={cardCls} aria-label="Receipt approval queue">
          <h3 className="font-bold text-[#0F172A]">Receipts waiting for approval ({queue.length})</h3>
          <p className="mt-1 text-sm text-slate-600">Check each prepared entry, then approve — only approved receipts enter your books.</p>
          <ul className="mt-3 space-y-3">
            {queue.map((q) => (
              <li key={q.id} className="rounded-2xl border border-emerald-200 bg-[#ECFDF5] p-3">
                <p className="text-sm font-bold text-[#0F172A]">
                  {q.kind === 'sale' ? 'Sale' : 'Expense'} · {q.draftDescription ?? q.fileName}
                  {q.draftAmountKobo ? <> · {formatNaira(q.draftAmountKobo)}</> : null}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {q.draftCategory ?? 'other'} · {new Date(q.createdAt).toLocaleDateString('en-NG')}
                  {q.duplicateWarning ? <span className="font-semibold text-amber-700"> · ⚠ Possible duplicate — same amount and description already recorded</span> : null}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="inline-flex min-h-12 items-center rounded-full bg-[#047857] px-[18px] py-[9px] text-[13px] font-semibold text-white md:min-h-9"
                    onClick={() => void act(async () => {
                      const r = await api.approveReceipt(q.id)
                      return r.alreadyApproved ? 'Already in your books.' : 'Approved — added to your books.'
                    })}>Approve</button>
                  <button className="inline-flex min-h-12 items-center rounded-full border border-slate-300 bg-white px-[18px] py-[9px] text-[13px] font-semibold text-slate-700 md:min-h-9"
                    onClick={() => void act(async () => { await api.rejectReceipt(q.id); return 'Receipt rejected — not added to your books.' })}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      </>)}
      {section === 'more' && (<>
      <AskBooks />
      <DayCloseCard closes={closes} act={act} />
      <ReceiptPhotoCard photos={photos} act={act} />
      <ProofCard act={act} />
      </>)}
      {section === 'record' && (<>
      <form className={cardCls} onSubmit={(e) => { e.preventDefault(); void act(async () => {
        const product = products.find((p) => p.id === saleForm.productId)
        const { sale, lowStock } = await api.recordSale({
          customerName: saleForm.customerName || null,
          items: [{ productId: saleForm.productId || null,
            description: saleForm.description || product?.name || '',
            quantity: Number(saleForm.quantity), unitPriceNaira: Number(saleForm.unitPriceNaira) }],
          ...(saleForm.paidNaira ? { paidNaira: Number(saleForm.paidNaira) } : {}),
          method: 'cash',
        })
        setSaleForm({ productId: '', description: '', quantity: '1', unitPriceNaira: '', paidNaira: '', customerName: '' })
        return `Sale recorded: ${formatNaira(sale.totalKobo)}.` +
          (lowStock.length ? ` Low stock: ${lowStock.map((p) => p.name).join(', ')}.` : '')
      }) }}>
        <h3 className="font-bold">Record a sale</h3>
        <label className={`${labelCls} mt-3`} htmlFor="quick-sale">Quick text or voice — English, Pidgin, Hausa, Yoruba or Igbo</label>
        <textarea id="quick-sale" className={`${inputCls} min-h-16`} value={quickText}
          onChange={(e) => setQuickText(e.target.value)} placeholder="Sold 3 bags of rice 85k, paid 50k" />
        <VoiceInputButton lang={lang} contextLabel="sale" onTranscript={(spoken) => {
          const combined = appendTranscript(quickText, spoken)
          setQuickText(combined)
          void quickDraft(combined)
        }} />
        <button type="button" className={`${ghostBtn} mt-2 w-full`} onClick={() => void quickDraft()}>Fill form from text</button>
        <label className={`${labelCls} mt-3`} htmlFor="sale-product">Product (stock reduces automatically)</label>
        <select id="sale-product" className={inputCls} value={saleForm.productId}
          onChange={(e) => { const p = products.find((x) => x.id === e.target.value)
            setSaleForm({ ...saleForm, productId: e.target.value,
              description: p?.name ?? saleForm.description,
              unitPriceNaira: p ? String(p.sellKobo / 100) : saleForm.unitPriceNaira }) }}>
          <option value="">— not a stocked product —</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.stockQty} {p.unit} · {formatNaira(p.sellKobo)}</option>)}
        </select>
        <label className={`${labelCls} mt-3`} htmlFor="sale-desc">What sold</label>
        <input id="sale-desc" className={inputCls} required value={saleForm.description}
          onChange={(e) => setSaleForm({ ...saleForm, description: e.target.value })} />
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div>
            <label className={labelCls} htmlFor="sale-qty">Quantity</label>
            <input id="sale-qty" className={inputCls} required inputMode="decimal" placeholder="e.g. 3"
              value={saleForm.quantity} onChange={(e) => setSaleForm({ ...saleForm, quantity: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="sale-price">Unit price (₦)</label>
            <input id="sale-price" className={inputCls} required inputMode="decimal" placeholder="e.g. 1000"
              value={saleForm.unitPriceNaira} onChange={(e) => setSaleForm({ ...saleForm, unitPriceNaira: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="sale-paid">Paid (₦)</label>
            <input id="sale-paid" className={inputCls} inputMode="decimal" placeholder="Blank = full"
              value={saleForm.paidNaira} onChange={(e) => setSaleForm({ ...saleForm, paidNaira: e.target.value })} />
          </div>
        </div>
        <label className={`${labelCls} mt-3`} htmlFor="sale-customer">Customer name (optional)</label>
        <input id="sale-customer" className={inputCls} placeholder="e.g. Aisha Bello"
          value={saleForm.customerName} onChange={(e) => setSaleForm({ ...saleForm, customerName: e.target.value })} />
        <button className={`${primaryBtn} mt-4 w-full`}>Save sale</button>
      </form>

      <form className={cardCls} onSubmit={(e) => { e.preventDefault(); void act(async () => {
        await api.addExpense({ category: expenseForm.category, description: expenseForm.description,
          amountNaira: Number(expenseForm.amountNaira), method: 'cash' })
        setExpenseForm({ category: 'other', description: '', amountNaira: '' })
        return 'Expense recorded.'
      }) }}>
        <h3 className="font-bold">{t.expenses}</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <select className={inputCls} aria-label="Expense category" value={expenseForm.category}
            onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}>
            {['stock','transport','rent','fuel','data','staff','packaging','fees','other'].map((c) =>
              <option key={c} value={c}>{c}</option>)}
          </select>
          <input className={inputCls} required inputMode="decimal" aria-label="Expense amount naira" placeholder="Amount ₦"
            value={expenseForm.amountNaira} onChange={(e) => setExpenseForm({ ...expenseForm, amountNaira: e.target.value })} />
        </div>
        <input className={`${inputCls} mt-2`} required aria-label="Expense description" placeholder="e.g. Transport to market"
          value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} />
        <button className={`${primaryBtn} mt-4 w-full`}>Save expense</button>
      </form>
      </>)}
      {section === 'stock' && (
      <section className={cardCls}>
        <h3 className="font-bold">Stock {summary ? `· value ${formatNaira(summary.stockValueKobo)}` : ''}</h3>
        {products.length === 0
          ? <p className="mt-2 text-sm text-slate-600">No products yet. Add what you sell to track stock and profit.</p>
          : <ul className="mt-2 divide-y divide-slate-100">
              {products.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span><strong className="block">{p.name}</strong>
                    <span className={p.stockQty <= p.lowStockThreshold ? 'font-semibold text-amber-700' : 'text-slate-500'}>
                      {p.stockQty} {p.unit} left · sell {formatNaira(p.sellKobo)} · cost {formatNaira(p.costKobo)}
                    </span></span>
                  <button className="min-h-11 rounded-xl bg-emerald-50 px-3 font-semibold text-emerald-700"
                    onClick={() => void act(async () => {
                      const qty = window.prompt(`Restock ${p.name}: how many ${p.unit} added?`)
                      if (!qty || !(Number(qty) > 0)) return 'Restock cancelled.'
                      await api.adjustStock(p.id, Number(qty))
                      return `${p.name} restocked by ${qty}.`
                    })}>+ Stock</button>
                </li>))}
            </ul>}
        <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void act(async () => {
          await api.createProduct({ name: productForm.name, unit: productForm.unit,
            costNaira: Number(productForm.costNaira || 0), sellNaira: Number(productForm.sellNaira || 0),
            stockQty: Number(productForm.stockQty || 0), lowStockThreshold: Number(productForm.lowStockThreshold || 5) })
          setProductForm({ name: '', unit: 'piece', costNaira: '', sellNaira: '', stockQty: '', lowStockThreshold: '5' })
          return 'Product added.'
        }) }}>
          <input className={inputCls} required aria-label="Product name" placeholder="Product name"
            value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input className={inputCls} aria-label="Unit" placeholder="Unit (bag, piece…)" value={productForm.unit}
              onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })} />
            <input className={inputCls} inputMode="decimal" aria-label="Stock quantity" placeholder="Stock qty"
              value={productForm.stockQty} onChange={(e) => setProductForm({ ...productForm, stockQty: e.target.value })} />
            <input className={inputCls} inputMode="decimal" aria-label="Cost price naira" placeholder="Cost ₦"
              value={productForm.costNaira} onChange={(e) => setProductForm({ ...productForm, costNaira: e.target.value })} />
            <input className={inputCls} inputMode="decimal" aria-label="Sell price naira" placeholder="Sell ₦"
              value={productForm.sellNaira} onChange={(e) => setProductForm({ ...productForm, sellNaira: e.target.value })} />
          </div>
          <button className={`${ghostBtn} mt-3 w-full`}>+ Add product</button>
        </form>
      </section>
      )}
      {section === 'today' && (
      <section className={cardCls}>
        <h3 className="font-bold">Recent activity</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {sales.slice(0, 10).map((s) => (
            <li key={s.id} className="flex justify-between gap-2">
              <span>{new Date(s.soldAt).toLocaleDateString('en-NG')} · Sale{s.customerName ? ` · ${s.customerName}` : ''}{s.source === 'invoice' ? ' (invoice)' : ''}</span>
              <strong className="text-emerald-700">+{formatNaira(s.totalKobo)}</strong>
            </li>))}
          {expenses.slice(0, 10).map((x) => (
            <li key={x.id} className="flex justify-between gap-2">
              <span>{new Date(x.spentAt).toLocaleDateString('en-NG')} · {x.description}</span>
              <span className="flex items-center gap-2">
                <strong className="text-rose-600">−{formatNaira(x.amountKobo)}</strong>
                <button className="min-h-11 px-1 font-semibold text-slate-400" aria-label={`Delete expense ${x.description}`}
                  onClick={() => void act(async () => { await api.deleteExpense(x.id); return 'Expense deleted.' })}>✕</button>
              </span>
            </li>))}
          {sales.length === 0 && expenses.length === 0 && <li className="text-slate-500">Nothing recorded yet.</li>}
        </ul>
      </section>
      )}
    </section>
  )
}
