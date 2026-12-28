import { randomUUID } from 'node:crypto'

/**
 * Error tracking basics (2026-12-28).
 *
 * Every unexpected API error gets a requestId, one structured JSON log line
 * (visible in Vercel runtime logs), and — only when configured — a fire-and-
 * forget report to Sentry (SENTRY_DSN) or a generic ERROR_WEBHOOK_URL.
 * No request bodies, headers, tokens or customer data are ever sent: only
 * the error name/message/stack (redacted + truncated), route and method.
 * With neither env var set this is log-only and changes no behaviour.
 * captureError never throws and never blocks the response on the network.
 */

export interface ErrorContext {
  route?: string
  method?: string
  status?: number
}

/** Strip connection strings, bearer tokens and long digit runs (phone/bank). */
export function redact(text: string): string {
  return text
    .replace(/postgres(ql)?:\/\/\S+/gi, '[db-url]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [token]')
    .replace(/\b\d{10,}\b/g, '[digits]')
    .slice(0, 2000)
}

function send(url: string, headers: Record<string, string>, body: string): void {
  try {
    void fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(2000),
    }).catch(() => { /* tracking must never break the API */ })
  } catch { /* same */ }
}

function reportToSentry(dsn: string, event: Record<string, unknown>): void {
  try {
    const u = new URL(dsn)
    const projectId = u.pathname.replace(/\//g, '')
    if (!u.username || !projectId) return
    const envelopeUrl = `${u.protocol}//${u.host}/api/${projectId}/envelope/`
    const header = JSON.stringify({
      event_id: (event.event_id as string).replaceAll('-', ''),
      sent_at: new Date().toISOString(),
      dsn,
    })
    const itemHeader = JSON.stringify({ type: 'event', length: JSON.stringify(event).length })
    send(envelopeUrl, {
      'content-type': 'application/x-sentry-envelope',
      'x-sentry-auth':
        `Sentry sentry_version=7, sentry_client=biyani/1.0, sentry_key=${u.username}`,
    }, `${header}\n${itemHeader}\n${JSON.stringify(event)}`)
  } catch { /* malformed DSN: log line already emitted */ }
}

/** Log + optionally report an unexpected error. Returns the requestId. */
export function captureError(err: unknown, ctx: ErrorContext = {}): string {
  const requestId = randomUUID()
  const e = err instanceof Error ? err : new Error(String(err))
  const record = {
    level: 'error',
    app: 'biyani',
    requestId,
    route: ctx.route ?? null,
    method: ctx.method ?? null,
    status: ctx.status ?? 500,
    errorName: e.name,
    message: redact(e.message),
    time: new Date().toISOString(),
    version: (process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7),
  }
  console.error(JSON.stringify({ ...record, stack: redact(e.stack ?? '') }))

  const dsn = process.env.SENTRY_DSN
  const webhook = process.env.ERROR_WEBHOOK_URL
  if (dsn) {
    reportToSentry(dsn, {
      event_id: requestId,
      timestamp: Date.now() / 1000,
      platform: 'node',
      level: 'error',
      logger: 'biyani-api',
      environment: process.env.VERCEL_ENV ?? 'development',
      release: record.version,
      transaction: ctx.route,
      tags: { route: ctx.route ?? 'unknown', method: ctx.method ?? 'unknown' },
      exception: {
        values: [{
          type: e.name,
          value: redact(e.message),
          stacktrace: { frames: [] },
        }],
      },
      extra: { requestId, status: record.status },
    })
  } else if (webhook) {
    send(webhook, { 'content-type': 'application/json' }, JSON.stringify(record))
  }
  return requestId
}
