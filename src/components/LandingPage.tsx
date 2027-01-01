import { useEffect, useRef, useState } from 'react'
import FeedbackForm from './FeedbackForm.js'

/**
 * Biyani landing page — premium, mobile-first (360px first), animated.
 * No human pictures, no stock imagery: the product itself (invoice card,
 * books chart, proof pack) is the visual. Scroll-reveal via
 * IntersectionObserver; prefers-reduced-motion disables animation in CSS.
 */

const FEATURES = [
  {
    n: '01', title: 'AI invoice assistant',
    body: 'Type the sale like you say it — or tap the mic and actually say it: “Aisha bought 2 bags of rice 85k, paid 50k” — in English, Pidgin, Hausa, Yoruba or Igbo. Biyani drafts the invoice with a confidence score. You review, edit, send on WhatsApp.',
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
  { n: '2', title: 'Type or say the sale', body: 'One sentence — typed or spoken — in English, Pidgin, Hausa, Yoruba or Igbo becomes a reviewable invoice draft. Confirm it, send it on WhatsApp.' },
  { n: '3', title: 'Get paid, stay in control', body: 'Customers pay you directly. Track part payments, send polite reminders, stamp PAID IN FULL receipts, close the day.' },
]

const FAQS = [
  { q: 'Does Biyani hold my money?', a: 'No. Customers pay your own bank account or your own Paystack/Flutterwave link. Biyani never touches or escrows your funds.' },
  { q: 'I don’t sell on WhatsApp. Can I still use Biyani?', a: 'Yes. Biyani works for any small business — shop, market stall, services or online. WhatsApp sending is one option; you can also share invoice links anywhere or print receipts.' },
  { q: 'Do I need WhatsApp Business API?', a: 'No. Biyani works with tap-to-send WhatsApp links today, so your personal number stays yours. A dedicated business line is on the roadmap.' },
  { q: 'Which languages does it speak?', a: 'English, Nigerian Pidgin, Hausa, Yoruba and Igbo — in the interface, the AI invoice assistant, reminders and ask-your-books.' },
  { q: 'What does it cost?', a: 'Biyani is free for everyone until February 2027 — no card needed. From February 2027, monthly charging begins (Pro ₦5,000/month, with proof packs, advanced books and priority support). We will tell you clearly before any charge, and you can export your data any time.' },
  { q: 'Can I talk instead of typing?', a: 'Yes. On the New invoice and Books screens, tap “Say the sale” and speak — Biyani turns your voice into a reviewable draft using your browser’s speech recognition (best in Chrome on Android). Biyani never records or uploads your audio; only the text reaches us, same as typing.' },
  { q: 'Is my business data private?', a: 'Yes. Your records are private to your account, public invoice links use unguessable tokens, and proof packs can be revoked instantly.' },
  { q: 'Do I need verification to use Biyani?', a: 'You can sign up and use books, stock and draft invoices immediately. To share public invoice/receipt links, payment details or proof packs, Biyani admin first verifies your business (owner ID plus CAC, or shop evidence). Verified businesses carry a Verified Business badge — it protects customers and your brand from fake businesses. Documents stay private, admin-only.' },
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
        <span>Biyani<span className="text-[#0a7c5c]">.</span></span>
        <span className="phone-lang">Pidgin</span>
      </div>
      <div className="phone-card phone-ai">
        <p className="phone-label">AI invoice assistant</p>
        <p className="phone-quote">“Aisha bought 2 bags of rice 85k, paid 50k”</p>
        <div className="phone-row"><span>Aisha · 2 × Rice bag</span><strong>₦85,000</strong></div>
        <div className="phone-row muted"><span>Paid</span><span>₦50,000</span></div>
        <div className="phone-row"><span>Balance</span><strong>₦35,000</strong></div>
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

type LandingLang = 'en' | 'pcm' | 'ha' | 'yo' | 'ig'
const HERO: Record<LandingLang, { eyebrow: string; headline: string; headlineTail: string; sub: string; cta: string; cta2: string; languages: string }> = {
  en: {
    eyebrow: 'For every small business · English · Pidgin · Hausa · Yoruba · Igbo',
    headline: 'Type the sale like you say it.', headlineTail: 'does the paperwork.',
    sub: 'Invoices, part payments, stamped receipts, daily books, inventory and proof packs — built for Nigerian businesses — shop, online or WhatsApp. Your money goes straight to your own bank. Biyani never holds it.',
    cta: 'Create free account', cta2: 'Tell us what you need', languages: 'languages',
  },
  pcm: {
    eyebrow: 'For every small business · English · Pidgin · Hausa · Yoruba · Igbo',
    headline: 'Type the sale as you dey talk am.', headlineTail: 'go do the paperwork.',
    sub: 'Invoice, part payment, stamped receipt, daily books, stock and proof pack — for Nigerian business — shop, online or WhatsApp. Your money go straight enter your own bank. Biyani no dey hold am.',
    cta: 'Open free account', cta2: 'Tell us wetin you need', languages: 'languages',
  },
  ha: {
    eyebrow: 'Don kowane karamin kasuwanci · English · Pidgin · Hausa · Yoruba · Igbo',
    headline: 'Rubuta sayarwa kamar yadda kake fada.', headlineTail: 'zai yi aikin takardu.',
    sub: 'Daftari, biya kadan-kadan, rasit mai hatimi, littafin yau da kullum, kaya da hujja — don kasuwancin Najeriya — shago, yanar gizo ko WhatsApp. Kudinka na zuwa bankinka kai tsaye. Biyani ba ya rike shi.',
    cta: 'Bude asusu kyauta', cta2: 'Fada mana abin da kake bukata', languages: 'harsuna',
  },
  yo: {
    eyebrow: 'Fun gbogbo ise kekere · English · Pidgin · Hausa · Yoruba · Igbo',
    headline: 'Ko tita re sile bi o se n so o.', headlineTail: 'yoo se ise iwe naa.',
    sub: 'Iwe owo, isanwo die-die, risiti, iwe akosile ojoojumo, oja ati eri — fun awon onisowo Naijiria — ile itaja, ori ayelujara tabi WhatsApp. Owo re n lo si banki re taara. Biyani ko ni mu owo re.',
    cta: 'Da akanti ofe sile', cta2: 'So fun wa ohun ti o nilo', languages: 'ede',
  },
  ig: {
    eyebrow: 'Maka obere ahia niile · English · Pidgin · Hausa · Yoruba · Igbo',
    headline: "Dee ire ahia gi otu i si ekwu ya.", headlineTail: 'ga-eme oru akwukwo ahu.',
    sub: 'Akwukwo ugwo, ugwo nkeji, risiti, akwukwo ego kwa ubochi, ngwa ahia na ihe akaebe — maka ndi ahia Naijiria — ulo ahia, ntaneti ma obu WhatsApp. Ego gi na-aga n\'ulo akụ gi ozugbo. Biyani anaghi ejide ego gi.',
    cta: "Mepụta akaụntụ n'efu", cta2: 'Gwa anyi ihe i choro', languages: 'asusu',
  },
}

export default function LandingPage() {
  const ref = useReveal()
  const [landingLang, setLandingLang] = useState<LandingLang>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('biyani-landing-lang') : null
    return saved === 'pcm' || saved === 'ha' || saved === 'yo' || saved === 'ig' ? saved : 'en'
  })
  const hero = HERO[landingLang]
  return (
    <div ref={ref} className="landing">
      <header className="landing-header">
        <a href="/" className="font-display text-2xl font-bold tracking-tight">
          Biyani<span className="text-[#0a7c5c]">.</span>
        </a>
        <nav className="hidden items-center gap-6 text-sm font-semibold md:flex" aria-label="Landing">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
          <a href="#feedback">Feedback</a>
        </nav>
        <div className="flex items-center gap-2">
          <select aria-label="Language" value={landingLang}
            className="min-h-11 rounded-full border border-[#d8dcd6] bg-transparent px-2 text-sm font-semibold"
            onChange={(e) => { const v = e.target.value as LandingLang; setLandingLang(v); localStorage.setItem('biyani-landing-lang', v) }}>
            <option value="en">English</option>
            <option value="pcm">Pidgin</option>
            <option value="ha">Hausa</option>
            <option value="yo">Yoruba</option>
            <option value="ig">Igbo</option>
          </select>
          <a href="/app" className="min-h-11 content-center rounded-full px-3 font-semibold">Sign in</a>
          <a href="/app" className="min-h-11 content-center rounded-full bg-[#0a7c5c] px-4 font-bold text-white transition hover:bg-[#075e45] active:scale-95">
            Start free
          </a>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="hero-eyebrow reveal">{hero.eyebrow}</p>
            <h1 className="reveal">
              {hero.headline} <em>Biyani</em> {hero.headlineTail}
            </h1>
            <p className="hero-sub reveal">{hero.sub}</p>
            <div className="hero-ctas reveal">
              <a href="/app" className="hero-primary">{hero.cta}</a>
              <a href="#feedback" className="hero-secondary">{hero.cta2}</a>
            </div>
            <dl className="hero-stats reveal">
              <div><dt>5</dt><dd>{hero.languages}</dd></div>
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
                AI invoices · Voice input · Part payments · PAID IN FULL receipts · Daily profit ·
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
          <h2 className="section-title reveal">Free until February 2027.</h2>
          <div className="pricing-grid">
            <article className="price-card reveal">
              <h3>Free</h3>
              <p className="price">₦0<span>until Feb 2027</span></p>
              <ul>
                <li>AI invoice assistant, typed or by voice</li>
                <li>Invoices, part payments, stamped receipts</li>
                <li>Polite debt reminders in 5 languages</li>
                <li>Sales, expenses and daily profit</li>
                <li>Inventory with low-stock alerts</li>
                <li>Fake-alert checker</li>
              </ul>
              <a href="/app" className="price-cta ghost">Start free</a>
            </article>
            <article className="price-card pro reveal">
              <p className="pro-badge">Charging starts Feb 2027</p>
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
            Biyani is free for everyone until February 2027 — no card to start, nothing
            charged. From February 2027 monthly charging begins; we will tell you clearly
            before any charge. Join the waitlist through feedback and we will tell you first.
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
                and what your business needs next — in English, Pidgin, Hausa, Yoruba or Igbo.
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
        <p className="font-display text-xl font-bold">Biyani<span className="text-[#0a7c5c]">.</span></p>
        <p>Biya ni — “pay me” in Hausa. Run your business. Know your money.</p>
        <nav aria-label="Footer">
          <a href="#features">Features</a>
          <a href="#pricing">Pricing</a>
          <a href="#feedback">Feedback</a>
          <a href="/app">Sign in</a>
          <a href="/invoice-app-nigeria">Invoice app Nigeria</a>
          <a href="/bookkeeping">Bookkeeping</a>
          <a href="/kaduna">Kaduna</a>
          <a href="/pricing">Pricing</a>
          <a href="https://www.youtube.com/@getbiyani">YouTube @getbiyani</a>
          <a href="https://www.instagram.com/naajihbiz/">Instagram @naajihbiz</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/refunds">Refunds</a>
        </nav>
        <p className="footer-note">Biyani never holds your money. Payments go to your own bank or payment link.</p>
        <p><a href="https://rankcert.com/product/biyani"><img src="https://rankcert.com/badge/biyani" alt="Biyani on RankCert" /></a> <a href="https://postyourstartup.com/startup/biyani"><img src="/launching-soon.svg" alt="Launching soon on PostYourStartup" width="220" height="54" /></a></p>
      </footer>

      <a href="/app" className="sticky-cta">Start free — no card needed</a>
    </div>
  )
}
