import { FormEvent, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { ghostBtn, inputCls, labelCls, primaryBtn } from './ui.js'

/**
 * Sign-in / sign-up (Supabase Auth), mobile-first: single column, 16px
 * inputs (no iOS zoom), ≥44px targets, thumb-reachable primary action.
 * Modes: email+password sign-in, create account, magic link.
 */

type Mode = 'signin' | 'signup' | 'magic'

const MODES: Array<{ key: Mode; label: string }> = [
  { key: 'signin', label: 'Sign in' },
  { key: 'signup', label: 'Create account' },
  { key: 'magic', label: 'Magic link' },
]

export default function AuthScreen() {
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: `${window.location.origin}/app` },
        })
        if (error) throw error
        setNotice('Check your email — we sent you a sign-in link.')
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
          setNotice(
            'Account created. Confirm your email from the link we sent, then sign in.',
          )
          setMode('signin')
        }
        // With a session, onAuthStateChange in App opens the workspace.
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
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
          <p className="mt-1 text-sm text-slate-300">
            Biya ni — run your business, know your money. Invoices, books and profit for every small business, in English, Pidgin, Hausa, Yoruba and Igbo.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-16">
        <section className="-mt-4 rounded-3xl bg-white p-5 shadow-sm">
          <div
            className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1"
            role="tablist"
            aria-label="Sign-in method"
          >
            {MODES.map((m) => (
              <button
                key={m.key}
                role="tab"
                aria-selected={mode === m.key}
                onClick={() => {
                  setMode(m.key)
                  setShowPassword(false)
                  setError('')
                  setNotice('')
                }}
                className={`min-h-11 rounded-xl px-1 text-[13px] font-semibold leading-tight sm:text-sm transition ${
                  mode === m.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <h2 className="mt-5 text-lg font-bold">
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'signup'
                ? 'Create your account'
                : 'Sign in with a link'}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">
            {mode === 'magic'
              ? 'No password needed — we email you a one-tap sign-in link.'
              : 'Your invoices, books and customer records stay private to your account.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-2xl bg-rose-50 p-3 text-sm font-medium text-rose-800"
            >
              ⚠️ {error}
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="mt-4 rounded-2xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"
            >
              {notice}
            </div>
          )}

          <form className="mt-4 space-y-4" onSubmit={submit}>
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className={labelCls}>
                  Your name
                </label>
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
              <label htmlFor="auth-email" className={labelCls}>
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                className={inputCls}
                autoComplete="email"
                inputMode="email"
                placeholder="you@business.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {mode !== 'magic' && (
              <div>
                <label htmlFor="auth-password" className={labelCls}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    className={`${inputCls} pr-12`}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    aria-controls="auth-password"
                    title={showPassword ? 'Hide password' : 'Show password'}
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
                ? 'Please wait…'
                : mode === 'signin'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Create account'
                    : 'Email me a sign-in link'}
            </button>
          </form>

          {mode === 'signin' && (
            <button
              type="button"
              className={`${ghostBtn} mt-3 w-full`}
              onClick={() => setMode('magic')}
            >
              Forgot password? Use a magic link
            </button>
          )}
        </section>

        <p className="mt-6 text-center text-sm">
          <a href="/" className="font-semibold text-emerald-700 underline">← Back to biyani home</a>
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
