import { useEffect, useRef, useState } from 'react'
import FeedbackForm from './FeedbackForm.js'

/**
 * Floating support/feedback circle, bottom-right on every public and
 * seller screen. Sits above the seller bottom nav / landing sticky CTA
 * (via `offset`) so it never covers them. Opens a compact sheet reusing
 * the existing feedback API (category defaults to "Need help"), with the
 * support inbox as the direct-email route.
 */
export default function SupportFab({ offset = 'public' }: { offset?: 'public' | 'app' | 'landing' }) {
  const [open, setOpen] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const bottom =
    offset === 'app'
      ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
      : offset === 'landing'
        ? 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6'
        : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'

  return (
    <div className={`fixed right-4 z-50 print:hidden ${bottom}`}>
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Support and feedback"
          className="absolute bottom-[calc(100%+0.75rem)] right-0 max-h-[calc(100dvh-9rem)] w-[min(92vw,24rem)] overflow-y-auto rounded-3xl border border-[#e6e4dc] bg-white p-5 shadow-[0_24px_56px_rgba(16,22,19,0.28)] motion-safe:animate-[support-pop_.18s_ease-out]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[#101613]">Support &amp; feedback</h2>
              <p className="mt-1 text-sm leading-relaxed text-[#5a655e]">
                Stuck, or have an idea? Send it here — we read every message. You can also email{' '}
                <a className="font-semibold text-[#075e45] underline" href="mailto:support@biyani.com.ng">
                  support@biyani.com.ng
                </a>
                .
              </p>
            </div>
            <button
              ref={closeRef}
              type="button"
              aria-label="Close support and feedback"
              onClick={() => setOpen(false)}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-[#eef5f1] text-xl font-bold text-[#101613] transition active:scale-95"
            >
              ×
            </button>
          </div>
          <div className="mt-4">
            <FeedbackForm idPrefix="support-fb" initialCategory="support" compact />
          </div>
        </section>
      )}
      <button
        type="button"
        aria-label={open ? 'Close support and feedback' : 'Open support and feedback'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-[#0a7c5c] text-white shadow-[0_14px_30px_rgba(10,124,92,0.4)] ring-2 ring-white transition hover:bg-[#075e45] active:scale-95"
      >
        {open ? (
          <span className="text-2xl font-bold leading-none" aria-hidden="true">×</span>
        ) : (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            />
            <path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )}
      </button>
      <style>{`@keyframes support-pop { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }`}</style>
    </div>
  )
}
