/**
 * PWA helpers: service-worker registration + install-prompt state.
 * Free install route (no Play/App Store fees): Chrome/Android gets the
 * native prompt via `beforeinstallprompt`; iOS Safari gets Share →
 * "Add to Home Screen" instructions in InstallPrompt.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export const INSTALL_DISMISSED_KEY = 'biyani-install-dismissed-at'
export const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      /* installability is progressive enhancement; app works without it */
    })
  })
}

/** Already running as an installed app (home-screen launch). */
type StandaloneWindow = {
  matchMedia: Window['matchMedia']
  navigator: { standalone?: boolean }
}

export function isStandalone(
  win: StandaloneWindow = window as unknown as StandaloneWindow,
): boolean {
  return (
    win.matchMedia('(display-mode: standalone)').matches || win.navigator.standalone === true
  )
}

/** iPhone/iPad Safari (incl. iPadOS desktop-UA) — no install prompt API. */
export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  return (
    /iPad|iPhone|iPod/.test(userAgent) ||
    (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  )
}

export function installSnoozed(now: number, dismissedAt: string | null): boolean {
  if (!dismissedAt) return false
  const at = Number(dismissedAt)
  return Number.isFinite(at) && now - at < INSTALL_SNOOZE_MS
}
