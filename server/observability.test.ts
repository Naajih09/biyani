import { afterEach, describe, expect, it, vi } from 'vitest'
import { captureError, redact } from './observability.js'

afterEach(() => {
  delete process.env.SENTRY_DSN
  delete process.env.ERROR_WEBHOOK_URL
  vi.restoreAllMocks()
})

describe('observability', () => {
  it('redacts connection strings, tokens and long digit runs', () => {
    const out = redact(
      'connect postgres://user:pass@host:5432/db failed Bearer abc123 phone 2348031234567',
    )
    expect(out).not.toContain('pass@host')
    expect(out).not.toContain('abc123')
    expect(out).not.toContain('2348031234567')
  })

  it('logs one structured line and returns a requestId, no network when unconfigured', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const id = captureError(new Error('boom'), { route: '/api/health', method: 'GET' })
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(log).toHaveBeenCalledTimes(1)
    const parsed = JSON.parse(log.mock.calls[0][0] as string)
    expect(parsed).toMatchObject({ app: 'biyani', route: '/api/health', message: 'boom' })
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('posts a redacted report to ERROR_WEBHOOK_URL when configured', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchSpy)
    process.env.ERROR_WEBHOOK_URL = 'https://example.invalid/hook'
    captureError(new Error('db postgres://u:p@h/db down'), { route: '/api/invoices' })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const body = fetchSpy.mock.calls[0][1].body as string
    expect(body).not.toContain('u:p@h')
    expect(JSON.parse(body).route).toBe('/api/invoices')
    vi.unstubAllGlobals()
  })

  it('never throws on a malformed Sentry DSN', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.SENTRY_DSN = 'not a url'
    expect(() => captureError(new Error('x'))).not.toThrow()
  })
})
