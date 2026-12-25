import { FormEvent, useEffect, useState } from 'react'
import type { Lang } from '../../shared/templates.js'
import { LANG_LABELS } from '../../shared/templates.js'
import {
  isCompleteOtpCode,
  normalizeOtpCode,
  OTP_RESEND_COOLDOWN_SECONDS,
  otpErrorKind,
} from '../lib/auth-code.js'
import { supabase } from '../lib/supabase.js'
import { ghostBtn, inputCls, labelCls, primaryBtn } from './ui.js'

/**
 * Sign-in / sign-up (Supabase Auth), mobile-first: single column, 16px
 * inputs (no iOS zoom), >=44px targets, thumb-reachable primary action.
 * Modes: email+password sign-in, create account, email code (6-digit OTP
 * sent to the inbox; replaces the old magic-link tab so sign-in works
 * without leaving the app/browser the seller started in).
 *
 * The Supabase "Magic Link" email template must render {{ .Token }} for
 * the code to reach the seller (see docs/email-code-signin.md).
 * Translations: EN + Pidgin/Hausa/Yoruba/Igbo (native review still needed).
 */

type Mode = 'signin' | 'signup' | 'code'

const LANGS: Lang[] = ['en', 'pcm', 'ha', 'yo', 'ig']

interface AuthStrings {
  signin: string; signup: string; code: string; language: string
  welcomeBack: string; createAccount: string; codeTitle: string
  codeIntro: string; privateNote: string
  name: string; email: string; password: string
  passwordHint: string; yourPassword: string
  showPassword: string; hidePassword: string
  pleaseWait: string; sendCode: string
  codeLabel: string; codeHint: string; verifyCode: string
  codeSent: string; resendCode: string; resendIn: string
  changeEmail: string; forgot: string
  accountCreated: string; genericError: string
  codeExpired: string; codeInvalid: string; rateLimited: string
  codeIncomplete: string; tagline: string; backHome: string
  methodLabel: string
}

const S: Record<Lang, AuthStrings> = {
  en: {
    signin: 'Sign in', signup: 'Create account', code: 'Email code', language: 'Language',
    welcomeBack: 'Welcome back', createAccount: 'Create your account', codeTitle: 'Sign in with a code',
    codeIntro: 'No password needed \u2014 we email you a 6-digit code. Type it here to sign in.',
    privateNote: 'Your invoices, books and customer records stay private to your account.',
    name: 'Your name', email: 'Email', password: 'Password',
    passwordHint: 'At least 8 characters', yourPassword: 'Your password',
    showPassword: 'Show password', hidePassword: 'Hide password',
    pleaseWait: 'Please wait\u2026', sendCode: 'Email me a code',
    codeLabel: '6-digit code from your email', codeHint: 'Check your inbox (and spam). The code expires soon and works once.',
    verifyCode: 'Verify code and sign in',
    codeSent: 'Check your email \u2014 we sent you a 6-digit code.',
    resendCode: 'Resend code', resendIn: 'Resend code in', changeEmail: 'Use a different email',
    forgot: 'Forgot password? Use an email code',
    accountCreated: 'Account created. Confirm your email from the message we sent, then sign in.',
    genericError: 'Something went wrong. Please try again.',
    codeExpired: 'That code has expired. Tap Resend code for a new one.',
    codeInvalid: 'That code is not correct. Check the email and type it again.',
    rateLimited: 'Too many tries. Wait a minute, then resend the code.',
    codeIncomplete: 'Type the full 6-digit code from your email.',
    tagline: 'Biya ni \u2014 run your business, know your money. Invoices, books and profit for every small business, in English, Pidgin, Hausa, Yoruba and Igbo.',
    backHome: '\u2190 Back to biyani home', methodLabel: 'Sign-in method',
  },
  pcm: {
    signin: 'Sign in', signup: 'Open account', code: 'Email code', language: 'Language',
    welcomeBack: 'Welcome back', createAccount: 'Open your account', codeTitle: 'Sign in with code',
    codeIntro: 'No password need \u2014 we go email you 6-number code. Type am here to sign in.',
    privateNote: 'Your invoice, books and customer record na only you fit see am.',
    name: 'Your name', email: 'Email', password: 'Password',
    passwordHint: 'At least 8 characters', yourPassword: 'Your password',
    showPassword: 'Show password', hidePassword: 'Hide password',
    pleaseWait: 'Wait small\u2026', sendCode: 'Email me code',
    codeLabel: '6-number code from your email', codeHint: 'Check your inbox (and spam). Code go expire soon, e work only once.',
    verifyCode: 'Confirm code, sign in',
    codeSent: 'Check your email \u2014 we don send you 6-number code.',
    resendCode: 'Send code again', resendIn: 'Send code again in', changeEmail: 'Use another email',
    forgot: 'You forget password? Use email code',
    accountCreated: 'Account don open. Confirm your email from the message wey we send, then sign in.',
    genericError: 'Something no work. Try again.',
    codeExpired: 'That code don expire. Tap Send code again for new one.',
    codeInvalid: 'That code no correct. Check email, type am again.',
    rateLimited: 'Too many tries. Wait one minute, then send code again.',
    codeIncomplete: 'Type the full 6-number code from your email.',
    tagline: 'Biya ni \u2014 run your business, sabi your money. Invoice, books and profit for every small business, for English, Pidgin, Hausa, Yoruba and Igbo.',
    backHome: '\u2190 Go back biyani home', methodLabel: 'How you wan sign in',
  },
  ha: {
    signin: 'Shiga', signup: 'Bude asusu', code: 'Lambar email', language: 'Harshe',
    welcomeBack: 'Barka da dawowa', createAccount: 'Bude asusunka', codeTitle: 'Shiga da lamba',
    codeIntro: 'Ba sai kalmar sirri ba \u2014 za mu tura maka lamba mai lambobi 6 ta email. Rubuta ta a nan ka shiga.',
    privateNote: 'Rasitanka, littattafanka da bayanan kwastomominka sirri ne a asusunka.',
    name: 'Sunanka', email: 'Email', password: 'Kalmar sirri',
    passwordHint: 'Akalla haruffa 8', yourPassword: 'Kalmar sirrinka',
    showPassword: 'Nuna kalmar sirri', hidePassword: 'Boye kalmar sirri',
    pleaseWait: 'Jira kadan\u2026', sendCode: 'Tura mini lamba ta email',
    codeLabel: 'Lamba mai lambobi 6 daga email dinka', codeHint: 'Duba akwatin sakonka (da spam). Lambar za ta kare nan ba da dadewa ba, tana aiki sau daya.',
    verifyCode: 'Tabbatar da lamba ka shiga',
    codeSent: 'Duba email dinka \u2014 mun tura maka lamba mai lambobi 6.',
    resendCode: 'Sake tura lamba', resendIn: 'Sake tura lamba cikin', changeEmail: 'Yi amfani da wani email',
    forgot: 'Ka manta kalmar sirri? Yi amfani da lambar email',
    accountCreated: 'An bude asusu. Tabbatar da email dinka daga sakon da muka tura, sannan ka shiga.',
    genericError: 'Wani abu ya samu matsala. Sake gwadawa.',
    codeExpired: 'Wannan lambar ta kare. Danna Sake tura lamba don sabuwa.',
    codeInvalid: 'Wannan lambar ba daidai ba ce. Duba email ka sake rubutawa.',
    rateLimited: 'Gwaji ya yi yawa. Jira minti daya, sannan ka sake tura lamba.',
    codeIncomplete: 'Rubuta cikakkiyar lamba mai lambobi 6 daga email dinka.',
    tagline: 'Biya ni \u2014 gudanar da kasuwancinka, ka san kudinka. Rasita, littattafai da riba ga kowane karamin kasuwanci, da Turanci, Pidgin, Hausa, Yarbanci da Igbo.',
    backHome: '\u2190 Koma shafin biyani', methodLabel: 'Hanyar shiga',
  },
  yo: {
    signin: 'Wo ile', signup: 'Si akanti', code: 'Koodu email', language: 'Ede',
    welcomeBack: 'Kaabo pada', createAccount: 'Si akanti re', codeTitle: 'Wo ile pelu koodu',
    codeIntro: 'Ko si oro igbaniwole \u2014 a o fi koodu nomba 6 ranse si email re. Te e si ibi lati wo ile.',
    privateNote: 'Awon iwe owo, iwe ati alaye onibara re wa ni ikoko ninu akanti re.',
    name: 'Oruko re', email: 'Email', password: 'Oro igbaniwole',
    passwordHint: 'O kere ju leta 8', yourPassword: 'Oro igbaniwole re',
    showPassword: 'Fi oro igbaniwole han', hidePassword: 'Pa oro igbaniwole mo',
    pleaseWait: 'Duro die\u2026', sendCode: 'Fi koodu ranse si email mi',
    codeLabel: 'Koodu nomba 6 lati email re', codeHint: 'Wo apoti ifiranse re (ati spam). Koodu naa yoo pari laipe, o si n sise leekan.',
    verifyCode: 'Jeri koodu ki o wo ile',
    codeSent: 'Wo email re \u2014 a ti fi koodu nomba 6 ranse si o.',
    resendCode: 'Tun fi koodu ranse', resendIn: 'Tun fi koodu ranse ni', changeEmail: 'Lo email miiran',
    forgot: 'O gbagbe oro igbaniwole? Lo koodu email',
    accountCreated: 'A ti si akanti. Jeri email re lati ifiranse ti a fi ranse, ki o to wo ile.',
    genericError: 'Nkan kan ko sise. Jowo gbiyanju leekansi.',
    codeExpired: 'Koodu yen ti pari. Te Tun fi koodu ranse fun tuntun.',
    codeInvalid: 'Koodu yen ko pe. Wo email ki o tun te e.',
    rateLimited: 'Igbiyanju ti po ju. Duro iseju kan, ki o tun fi koodu ranse.',
    codeIncomplete: 'Te koodu nomba 6 pipe lati email re.',
    tagline: 'Biya ni \u2014 se ise re, mo owo re. Iwe owo, iwe ati ere fun gbogbo ise kekere, ni Geesi, Pidgin, Hausa, Yoruba ati Igbo.',
    backHome: '\u2190 Pada si ile biyani', methodLabel: 'Ona iwowole',
  },
  ig: {
    signin: 'Banye', signup: 'Mepee akauntu', code: 'Koodu email', language: 'Asusu',
    welcomeBack: 'Nnoo ozo', createAccount: 'Mepee akauntu gi', codeTitle: 'Banye na koodu',
    codeIntro: 'Enweghi okwuntughe \u2014 anyi ga-eziga gi koodu nomba 6 na email. Dee ya ebe a ka i banye.',
    privateNote: 'Akwukwo ugwo, akwukwo na ihe ndi ahia gi bu nzuzo na akauntu gi.',
    name: 'Aha gi', email: 'Email', password: 'Okwuntughe',
    passwordHint: 'Opekata mpe mkpuru 8', yourPassword: 'Okwuntughe gi',
    showPassword: 'Gosi okwuntughe', hidePassword: 'Zoo okwuntughe',
    pleaseWait: 'Chere obere\u2026', sendCode: 'Zigara m koodu na email',
    codeLabel: 'Koodu nomba 6 site na email gi', codeHint: 'Lelee igbe ozi gi (na spam). Koodu ahu ga-agwu n\'oge na-adighi anya, o na-aru oru otu ugboro.',
    verifyCode: 'Kwenye koodu banye',
    codeSent: 'Lelee email gi \u2014 anyi ezigara gi koodu nomba 6.',
    resendCode: 'Ziga koodu ozo', resendIn: 'Ziga koodu ozo na', changeEmail: 'Jiri email ozo',
    forgot: 'I chefuru okwuntughe? Jiri koodu email',
    accountCreated: 'Emepeela akauntu. Kwenye email gi site na ozi anyi zigara, wee banye.',
    genericError: 'Ihe emeghi nke oma. Biko nwaa ozo.',
    codeExpired: 'Koodu ahu agwuula. Pịa Ziga koodu ozo maka nke ohuru.',
    codeInvalid: 'Koodu ahu ezighi ezi. Lelee email dee ya ozo.',
    rateLimited: 'Inwaala otutu. Chere otu nkeji, wee ziga koodu ozo.',
    codeIncomplete: 'Dee koodu nomba 6 zuru ezu site na email gi.',
    tagline: 'Biya ni \u2014 na-azu ahia gi, mara ego gi. Akwukwo ugwo, akwukwo na uru maka obere ahia niile, na Bekee, Pidgin, Hausa, Yoruba na Igbo.',
    backHome: '\u2190 Laghachi na ulo biyani', methodLabel: 'Uzo ibanye',
  },
}

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('biyani-landing-lang')
    if (saved && (LANGS as string[]).includes(saved)) return saved as Lang
  } catch { /* private mode */ }
  return 'en'
}

export default function AuthScreen() {
  const [lang, setLang] = useState<Lang>(initialLang)
  const t = S[lang]
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(id)
  }, [cooldown > 0])

  const MODES: Array<{ key: Mode; label: string }> = [
    { key: 'signin', label: t.signin },
    { key: 'signup', label: t.signup },
    { key: 'code', label: t.code },
  ]

  function switchMode(m: Mode) {
    setMode(m)
    setShowPassword(false)
    setError('')
    setNotice('')
  }

  function friendlyError(err: unknown): string {
    const message = err instanceof Error ? err.message : ''
    if (mode === 'code') {
      const kind = otpErrorKind(message)
      if (kind === 'expired') return t.codeExpired
      if (kind === 'invalid') return t.codeInvalid
      if (kind === 'rateLimited') return t.rateLimited
    }
    return message || t.genericError
  }

  async function sendCode() {
    if (!supabase) return
    const target = email.trim()
    const { error } = await supabase.auth.signInWithOtp({
      email: target,
      // Preserve the old magic-link behaviour: a first-time email creates
      // the account (shouldCreateUser defaults true). emailRedirectTo is
      // kept so a link in the email still lands on /app as a fallback.
      options: { emailRedirectTo: `${window.location.origin}/app` },
    })
    if (error) throw error
    setCodeSentTo(target)
    setCode('')
    setCooldown(OTP_RESEND_COOLDOWN_SECONDS)
    setNotice(t.codeSent)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'code') {
        if (!codeSentTo) {
          await sendCode()
        } else {
          if (!isCompleteOtpCode(code)) throw new Error(t.codeIncomplete)
          const { error } = await supabase.auth.verifyOtp({
            email: codeSentTo,
            token: code,
            type: 'email',
          })
          if (error) throw error
          // onAuthStateChange in App opens the workspace.
        }
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/app`,
            data: name.trim() ? { full_name: name.trim() } : undefined,
          },
        })
        if (error) throw error
        if (!data.session) {
          setNotice(t.accountCreated)
          setMode('signin')
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message === t.codeIncomplete
          ? err.message
          : friendlyError(err),
      )
    } finally {
      setBusy(false)
    }
  }

  async function resend() {
    if (!supabase || cooldown > 0 || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await sendCode()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen">
      <header className="bg-[#052e22] text-white">
        <div className="mx-auto max-w-md px-4 pb-8 pt-10">
          <h1 className="text-3xl font-extrabold tracking-tight">
            Biyani<span className="text-emerald-400">.</span>
          </h1>
          <p className="mt-1 text-sm text-slate-300">{t.tagline}</p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-16">
        <section className="-mt-4 rounded-3xl bg-white p-5 shadow-sm">
          <div className="mb-3">
            <label htmlFor="auth-language" className={labelCls}>{t.language}</label>
            <select
              id="auth-language"
              className={inputCls}
              value={lang}
              onChange={(e) => {
                const v = e.target.value as Lang
                setLang(v)
                try { localStorage.setItem('biyani-landing-lang', v) } catch { /* ignore */ }
              }}
            >
              {LANGS.map((l) => (
                <option key={l} value={l}>{LANG_LABELS[l]}</option>
              ))}
            </select>
          </div>

          <div
            className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1"
            role="tablist"
            aria-label={t.methodLabel}
          >
            {MODES.map((m) => (
              <button
                key={m.key}
                role="tab"
                aria-selected={mode === m.key}
                onClick={() => switchMode(m.key)}
                className={`min-h-11 rounded-xl px-1 text-[13px] font-semibold leading-tight sm:text-sm transition ${
                  mode === m.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <h2 className="mt-5 text-lg font-bold">
            {mode === 'signin' ? t.welcomeBack : mode === 'signup' ? t.createAccount : t.codeTitle}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">
            {mode === 'code' ? t.codeIntro : t.privateNote}
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-2xl bg-rose-50 p-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="mt-4 rounded-2xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <form className="mt-4 space-y-4" onSubmit={submit}>
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className={labelCls}>{t.name}</label>
                <input
                  id="auth-name"
                  className={inputCls}
                  autoComplete="name"
                  placeholder="e.g. Amina Bello"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}
            <div>
              <label htmlFor="auth-email" className={labelCls}>{t.email}</label>
              <input
                id="auth-email"
                type="email"
                required
                className={inputCls}
                autoComplete="email"
                inputMode="email"
                placeholder="you@business.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (codeSentTo && e.target.value.trim() !== codeSentTo) setCodeSentTo('')
                }}
              />
            </div>
            {mode === 'code' && codeSentTo && (
              <div>
                <label htmlFor="auth-code" className={labelCls}>{t.codeLabel}</label>
                <input
                  id="auth-code"
                  className={`${inputCls} text-center text-2xl font-bold tracking-[0.4em]`}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(normalizeOtpCode(e.target.value))}
                />
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{t.codeHint}</p>
              </div>
            )}
            {mode !== 'code' && (
              <div>
                <label htmlFor="auth-password" className={labelCls}>{t.password}</label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    className={`${inputCls} pr-12`}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? t.passwordHint : t.yourPassword}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t.hidePassword : t.showPassword}
                    aria-pressed={showPassword}
                    aria-controls="auth-password"
                    title={showPassword ? t.hidePassword : t.showPassword}
                    className="absolute right-0 top-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-xl text-slate-500 transition hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  >
                    {showPassword ? (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-5 w-5"
                      >
                        <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                        <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                        <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                        <line x1="2" x2="22" y1="2" y2="22" />
                      </svg>
                    ) : (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-5 w-5"
                      >
                        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
            )}
            <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
              {busy
                ? t.pleaseWait
                : mode === 'signin'
                  ? t.signin
                  : mode === 'signup'
                    ? t.createAccount
                    : codeSentTo
                      ? t.verifyCode
                      : t.sendCode}
            </button>
          </form>

          {mode === 'code' && codeSentTo && (
            <div className="mt-3 space-y-2">
              <button
                type="button"
                className={`${ghostBtn} w-full`}
                disabled={busy || cooldown > 0}
                onClick={resend}
              >
                {cooldown > 0 ? `${t.resendIn} ${cooldown}s` : t.resendCode}
              </button>
              <button
                type="button"
                className={`${ghostBtn} w-full`}
                onClick={() => { setCodeSentTo(''); setCode(''); setNotice(''); setError('') }}
              >
                {t.changeEmail}
              </button>
            </div>
          )}

          {mode === 'signin' && (
            <button
              type="button"
              className={`${ghostBtn} mt-3 w-full`}
              onClick={() => switchMode('code')}
            >
              {t.forgot}
            </button>
          )}
        </section>

        <p className="mt-6 text-center text-sm">
          <a href="/" className="font-semibold text-emerald-700 underline">{t.backHome}</a>
        </p>
        <p className="mt-3 text-center text-xs leading-relaxed text-slate-400">
          Your money goes straight to your own bank account or payment link.
          By continuing you agree to our <a href="/terms" className="underline">Terms</a> and{' '}
          <a href="/privacy" className="underline">Privacy Notice</a>.
          Biyani never holds your funds.
        </p>
      </main>
    </div>
  )
}
