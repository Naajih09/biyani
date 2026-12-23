import { useEffect, useState } from 'react'
import {
  INSTALL_DISMISSED_KEY,
  installSnoozed,
  isIos,
  isStandalone,
  type BeforeInstallPromptEvent,
} from '../lib/pwa.js'

/**
 * Free "install the app" prompt (PWA — no Play/App Store fees) plus an
 * offline pill. Android/Chrome: native install dialog. iOS Safari:
 * Share → Add to Home Screen steps. Dismissing snoozes for 14 days.
 * Sits above the seller bottom nav / landing sticky CTA, left-aligned
 * so the support circle (bottom-right) stays reachable.
 */
export default function InstallPrompt({ offset = 'app' }: { offset?: 'app' | 'landing' }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [showIos, setShowIos] = useState(false)
  const [visible, setVisible] = useState(false)
  const [offline, setOffline] = useState(!navigator.onLine)

  useEffect(() => {
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    if (isStandalone()) return
    if (installSnoozed(Date.now(), localStorage.getItem(INSTALL_DISMISSED_KEY))) return

    let timer: number | undefined
    const reveal = () => {
      timer = window.setTimeout(() => setVisible(true), 1500)
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
      reveal()
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)

    if (isIos(navigator.userAgent, navigator.maxTouchPoints)) {
      setShowIos(true)
      reveal()
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      if (timer) window.clearTimeout(timer)
    }
  }, [])

  const dismiss = () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()))
    setVisible(false)
  }

  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    setDeferred(null)
    if (outcome === 'accepted') setVisible(false)
    else dismiss()
  }

  const bottom =
    offset === 'app'
      ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
      : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6'

  return (
    <>
      {offline && (
        <div
          role="status"
          className={`fixed left-4 z-40 flex min-h-11 items-center gap-2 rounded-full bg-[#101613] px-4 py-2 text-sm font-bold text-white shadow-[0_14px_30px_rgba(16,22,19,0.35)] print:hidden ${bottom}`}
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
          You're offline — records are safe, reconnect to continue
        </div>
      )}

      {visible && !offline && (deferred || showIos) && (
        <section
          aria-label="Install Biyani app"
          className={`fixed left-4 right-24 z-40 max-w-sm rounded-3xl border border-[#e6e4dc] bg-white p-4 shadow-[0_24px_56px_rgba(16,22,19,0.28)] print:hidden sm:right-auto sm:w-96 ${bottom}`}
        >
          <div className="flex items-start gap-3">
            <img
              src="/icons/icon-192.png"
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-2xl"
            />
            <div className="min-w-0">
              <h2 className="font-extrabold leading-snug text-[#101613]">Install Biyani — free</h2>
              <p className="mt-0.5 text-sm leading-relaxed text-[#5a655e]">
                {showIos && !deferred
                  ? 'Tap Share, then “Add to Home Screen” to use Biyani like an app.'
                  : 'Add Biyani to your home screen and open it like an app. No download fees.'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss install prompt"
              onClick={dismiss}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-[#eef5f1] text-xl font-bold text-[#101613] transition active:scale-95"
            >
              ×
            </button>
          </div>
          {deferred && (
            <button
              type="button"
              onClick={() => void install()}
              className="mt-3 flex min-h-11 w-full items-center justify-center rounded-full bg-[#0a7c5c] px-5 font-extrabold text-white transition hover:bg-[#075e45] active:scale-[.98]"
            >
              Install app
            </button>
          )}
        </section>
      )}
    </>
  )
}
