import { describe, expect, it } from 'vitest'
import { INSTALL_SNOOZE_MS, installSnoozed, isIos, isStandalone } from './pwa.js'

describe('pwa helpers', () => {
  it('detects iOS devices incl. iPadOS desktop UA', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true)
    expect(isIos('Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)')).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 14; SM-A155F)')).toBe(false)
  })

  it('detects standalone display mode and iOS home-screen launch', () => {
    const standalone = {
      matchMedia: (q: string) => ({ matches: q.includes('standalone') }) as MediaQueryList,
      navigator: {},
    }
    const browser = {
      matchMedia: () => ({ matches: false }) as MediaQueryList,
      navigator: {},
    }
    const iosHomeScreen = {
      matchMedia: () => ({ matches: false }) as MediaQueryList,
      navigator: { standalone: true },
    }
    expect(isStandalone(standalone)).toBe(true)
    expect(isStandalone(browser)).toBe(false)
    expect(isStandalone(iosHomeScreen)).toBe(true)
  })

  it('snoozes the install prompt for 14 days after dismissal', () => {
    const now = 1_800_000_000_000
    expect(installSnoozed(now, null)).toBe(false)
    expect(installSnoozed(now, 'not-a-number')).toBe(false)
    expect(installSnoozed(now, String(now - 1000))).toBe(true)
    expect(installSnoozed(now, String(now - INSTALL_SNOOZE_MS - 1))).toBe(false)
  })
})
