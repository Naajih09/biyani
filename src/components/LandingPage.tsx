import { FormEvent, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'

/**
 * Biyani landing page — premium, mobile-first (360px first), animated.
 * No human pictures, no stock imagery: the product itself (invoice card,
 * books chart, proof pack) is the visual. Scroll-reveal via
 * IntersectionObserver; prefers-reduced-motion disables animation in CSS.
 */

const FEATURES = [
  {
    n: '01', title: 'AI invoice assistant',
    body: 'Type the sale like you say it — “Aisha bought 2 bags of rice 85k, paid 50k” — in English, Pidgin or Hausa. Biyani drafts the invoice with a confidence score. You review, edit, send on WhatsApp.',
    points: ['Customer, items, prices and balance extracted', 'Warnings instead of silent guessing', 'Nothing is auto-sent'],
  },
  {
    n: '02', title: 'Books that answer back',
    body: 'Sales, expenses and profit recorded in seconds. Close the day, compare cash counted against sales recorded, and ask your books questions in your own language.',
    points: ['Daily profit and margin, not month-end guesses', 'Day-close reconciliation flags forgotten sales', '“Who dey owe me?” answered from your records'],
  },
  {
    n: '03', title: 'Inventory without counting by hand',
    body: 'Stock comes down by itself when you sell or invoice. Low-stock alerts arrive before the shelf is empty, and pricing flags warn you when a product is selling at a loss.',
    points: ['Auto stock decrement on sales and invoices', 'Low-stock alerts on Home and Books', 'Cost, sell price and margin per product'],
  },
  {
    n: '04', title: 'Proof pack for lenders and partners',
    body: 'A dated, shareable record of your sales history, collection rate and stock value — proof instead of stories, with a transparent credit-readiness indicator you control.',
    points: ['Shareable link, revoke any time', 'Every score factor explained in plain words', 'Seller-recorded and labelled honestly'],
  },
]

const STEPS = [
  { n: '1', title: 'Create your account', body: 'Sign up, add your business name, WhatsApp number and your own bank details or payment link. Under two minutes.' },
  { n: '2', title: 'Type the sale', body: 'One sentence in English, Pidgin or Hausa becomes a reviewable invoice draft. Confirm it, send it on WhatsApp.' },
  { n: '3', title: 'Get paid, stay in control', body: 'Customers pay you directly. Track part payments, send polite reminders, stamp PAID IN FULL receipts, close the day.' },
]

const FAQS = [
  { q: 'Does Biyani hold my money?', a: 'No. Customers pay your own bank account or your own Paystack/Flutterwave link. Biyani never touches or escrows your funds.' },
  { q: 'Do I need WhatsApp Business API?', a: 'No. Biyani works with tap-to-send WhatsApp links today, so your personal number stays yours. A dedicated business line is on the roadmap.' },
  { q: 'Which languages does it speak?', a: 'English, Nigerian Pidgin and Hausa — in the interface, the AI invoice assistant, reminders and ask-your-books.' },
  { q: 'What does it cost?', a: 'The core is free. Pro (₦5,000/month) is launching soon with proof packs, advanced books and priority support. No card needed to start.' },
  { q: 'Is my business data private?', a: 'Yes. Your records are private to your account, public invoice links use unguessable tokens, and proof packs can be revoked instantly.' },
]

function useReveal() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const els = root.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('in'))
      return
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
      }),
      { threshold: 0.12 },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (window.location.pathname === '/feedback')
      document.getElementById('feedback')?.scrollIntoView()
  }, [])
  return ref
}

function PhoneMock() {
  return (
    <div className="phone" aria-hidden="true">
      <div className="phone-notch" />
      <div className="phone-head">
        <span>Biyani<span className="text-emerald-400">.</span></span>
        <span className="phone-lang">Pidgin</span>
      </div>
      <div className="phone-card phone-ai">
        <p className="phone-label">AI invoice assistant</p>
        <p className="phone-quote">“Aisha bought 2 bags of rice 85k, paid 50k”</p>
        <div className="phone-row"><span>Aisha · 2 × Rice bag</span><strong>₦85,000</strong></div>
        <div className="phone-row muted"><span>Paid</span><span>₦50,000</span></div>
        <div className="phone-row"><span>Balance</span><strong className="text-amber-600">₦35,000</strong></div>
        <div className="phone-conf"><span style={{ width: '92%' }} /></div>
        <p className="phone-note">92% confident · review before sending</p>
      </div>
      <div className="phone-card">
        <p className="phone-label">Profit today</p>
        <p className="phone-big">₦48,250</p>
        <div className="phone-bars">
          {[38, 55, 42, 70, 62, 88, 76].map((h, i) => (
            <span key={i} style={{ height: `${h}%`, animationDelay: `${0.15 * i}s` }} />
          ))}
        </div>
        <p className="phone-note">Sales ₦132,000 · Expenses ₦18,500 · Margin 36%</p>
      </div>
      <div className="phone-cta">Send on WhatsApp</div>
    </div>
  )
}

const CATEGORIES = [
  { key: 'general', label: 'General' },
  { key: 'bug', label: 'Something broke' },
  { key: 'feature', label: 'Feature idea' },
  { key: 'pricing', label: 'Pricing' },
  { key: 'support', label: 'Need help' },
] as const

function FeedbackForm() {
  const [name, setName] = useState('')
  const [rating, setRating] = useState(0)
  const [category, setCategory] = useState<string>('general')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const startedAt = useRef(Date.now())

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
      <div className="rounded-3xl bg-emerald-50 p-6 text-center" role="status">
        <p className="font-display text-2xl font-semibold text-[#052e22]">Thank you.</p>
        <p className="mt-2 text-sm leading-relaxed text-emerald-900">
          Your feedback is in. We read every message and use it to decide what Biyani builds next.
        </p>
        <button type="button" className="mt-4 min-h-11 rounded-full border border-emerald-700 px-5 font-semibold text-emerald-800"
          onClick={() => { setDone(false); setMessage(''); setRating(0); startedAt.current = Date.now() }}>
          Send another
        </button>
      </div>
    )

  return (
    <form onSubmit={submit} className="space-y-4" noValidate={false}>
      <div>
        <span className="mb-1 block text-sm font-semibold text-slate-700" id="fb-rating-label">
          How is Biyani working for you?
        </span>
        <div className="flex gap-1" role="radiogroup" aria-labelledby="fb-rating-label">
          {[1, 2, 3, 4, 5].map((star) => (
            <button key={star} type="button" role="radio" aria-checked={rating === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              onClick={() => setRating(rating === star ? 0 : star)}
              className={`min-h-11 min-w-11 rounded-full text-2xl leading-none transition active:scale-90 ${
                star <= rating ? 'text-amber-500' : 'text-slate-300'}`}>
              ★
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="fb-name" className="mb-1 block text-sm font-semibold text-slate-700">
            Your name <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input id="fb-name" className="landing-input" autoComplete="name" maxLength={80}
            placeholder="e.g. Amina, Aisha Stores" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="fb-category" className="mb-1 block text-sm font-semibold text-slate-700">Topic</label>
          <select id="fb-category" className="landing-input" value={category}
            onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="fb-message" className="mb-1 block text-sm font-semibold text-slate-700">
          Your feedback
        </label>
        <textarea id="fb-message" className="landing-input min-h-32" required minLength={3} maxLength={2000}
          placeholder="What works, what doesn't, what should we build next?"
          value={message} onChange={(e) => setMessage(e.target.value)} />
        <p className="mt-1 text-right text-xs text-slate-400">{message.length}/2000</p>
      </div>
      {/* Honeypot: humans never see or fill this. */}
      <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="fb-website">Website</label>
        <input id="fb-website" tabIndex={-1} autoComplete="off" value={website}
          onChange={(e) => setWebsite(e.target.value)} />
      </div>
      {error && <p role="alert" className="rounded-2xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{error}</p>}
      <button type="submit" disabled={busy}
        className="min-h-12 w-full rounded-full bg-[#052e22] px-6 font-semibold text-white transition hover:bg-emerald-900 active:scale-[0.99] disabled:opacity-50 sm:w-auto">
        {busy ? 'Sending…' : 'Send feedback'}
      </button>
    </form>
  )
}

export default function LandingPage() {
  const ref = useReveal()
  return (
    <div ref={ref} className="landing">
      <header className="landing-header">
        <a href="/" className="font-display text-2xl font-bold tracking-tight">
          Biyani<span className="text-emerald-400">.</span>
        </a>
        <nav className="hidden items-center gap-6 text-sm font-semibold md:flex" aria-label="Landing">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
          <a href="#feedback">Feedback</a>
        </nav>
        <div className="flex items-center gap-2">
          <a href="/app" className="min-h-11 content-center rounded-full px-3 font-semibold">Sign in</a>
          <a href="/app" className="min-h-11 content-center rounded-full bg-amber-400 px-4 font-bold text-[#052e22] transition hover:bg-amber-300 active:scale-95">
            Start free
          </a>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="hero-eyebrow reveal">For WhatsApp sellers · English · Pidgin · Hausa</p>
            <h1 className="reveal">
              Type the sale like you say it. <em>Biyani</em> does the paperwork.
            </h1>
            <p className="hero-sub reveal">
              Invoices, part payments, stamped receipts, daily books, inventory and proof
              packs — built for Nigerian sellers who run their business on WhatsApp.
              Your money goes straight to your own bank. Biyani never holds it.
            </p>
            <div className="hero-ctas reveal">
              <a href="/app" className="hero-primary">Create free account</a>
              <a href="#feedback" className="hero-secondary">Tell us what you need</a>
            </div>
            <dl className="hero-stats reveal">
              <div><dt>3</dt><dd>languages</dd></div>
              <div><dt>30s</dt><dd>to first invoice</dd></div>
              <div><dt>₦0</dt><dd>to start</dd></div>
              <div><dt>1 tap</dt><dd>WhatsApp send</dd></div>
            </dl>
          </div>
          <div className="hero-visual reveal"><PhoneMock /></div>
        </section>

        <div className="marquee" aria-hidden="true">
          <div className="marquee-track">
            {Array.from({ length: 2 }).map((_, k) => (
              <span key={k}>
                AI invoices · Part payments · PAID IN FULL receipts · Daily profit ·
                Low-stock alerts · Debt reminders · Proof packs · Fake-alert checker ·&nbsp;
              </span>
            ))}
          </div>
        </div>

        <section id="features" className="landing-section">
          <p className="section-eyebrow reveal">What Biyani does</p>
          <h2 className="section-title reveal">Everything after “how much?” — handled.</h2>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article key={f.n} className="feature-card reveal">
                <p className="feature-n">{f.n}</p>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <ul>{f.points.map((p) => <li key={p}>{p}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        <section id="how" className="how">
          <div className="landing-section">
            <p className="section-eyebrow reveal">How it works</p>
            <h2 className="section-title reveal">Three steps to a proper business.</h2>
            <div className="steps">
              {STEPS.map((s) => (
                <article key={s.n} className="step reveal">
                  <p className="step-n">{s.n}</p>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="landing-section">
          <p className="section-eyebrow reveal">Pricing</p>
          <h2 className="section-title reveal">Start free. Grow into Pro.</h2>
          <div className="pricing-grid">
            <article className="price-card reveal">
              <h3>Free</h3>
              <p className="price">₦0<span>/forever</span></p>
              <ul>
                <li>AI invoice assistant</li>
                <li>Invoices, part payments, stamped receipts</li>
                <li>Polite debt reminders in 3 languages</li>
                <li>Sales, expenses and daily profit</li>
                <li>Inventory with low-stock alerts</li>
                <li>Fake-alert checker</li>
              </ul>
              <a href="/app" className="price-cta ghost">Start free</a>
            </article>
            <article className="price-card pro reveal">
              <p className="pro-badge">Launching soon</p>
              <h3>Pro</h3>
              <p className="price">₦5,000<span>/month</span></p>
              <ul>
                <li>Everything in Free</li>
                <li>Proof packs for lenders and partners</li>
                <li>Credit-readiness indicator</li>
                <li>Advanced books and pricing advisor</li>
                <li>Priority support</li>
                <li>Bundled free in SME care plans</li>
              </ul>
              <a href="#feedback" className="price-cta">Join the Pro waitlist</a>
            </article>
          </div>
          <p className="pricing-note reveal">
            No card to start. Pro billing is not live yet — join the waitlist through feedback
            and we will tell you first.
          </p>
        </section>

        <section id="faq" className="landing-section">
          <p className="section-eyebrow reveal">Questions</p>
          <h2 className="section-title reveal">Before you ask.</h2>
          <div className="faq-list">
            {FAQS.map((f) => (
              <details key={f.q} className="faq reveal">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section id="feedback" className="feedback">
          <div className="landing-section feedback-grid">
            <div className="reveal">
              <p className="section-eyebrow">Feedback</p>
              <h2 className="section-title">Built with sellers, not just for them.</h2>
              <p className="feedback-copy">
                Biyani is young and moving fast. Tell us what is working, what broke,
                and what your business needs next — in English, Pidgin or Hausa.
                Every message is read.
              </p>
            </div>
            <div className="feedback-card reveal"><FeedbackForm /></div>
          </div>
        </section>

        <section className="final-cta">
          <h2 className="reveal">Your next sale deserves a proper invoice.</h2>
          <a href="/app" className="hero-primary reveal">Create free account</a>
        </section>
      </main>

      <footer className="landing-footer">
        <p className="font-display text-xl font-bold">Biyani<span className="text-emerald-400">.</span></p>
        <p>Biya ni — “pay me” in Hausa. Invoices, books and proof for WhatsApp sellers.</p>
        <nav aria-label="Footer">
          <a href="#features">Features</a>
          <a href="#pricing">Pricing</a>
          <a href="#feedback">Feedback</a>
          <a href="/app">Sign in</a>
        </nav>
        <p className="footer-note">Biyani never holds your money. Payments go to your own bank or payment link.</p>
      </footer>

      <a href="/app" className="sticky-cta">Start free — no card needed</a>
    </div>
  )
}
