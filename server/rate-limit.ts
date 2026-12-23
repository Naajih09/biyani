/**
 * In-memory fixed-window rate limiter (per serverless instance).
 * Honest limit: on Vercel each warm instance counts separately, so this
 * blunts abuse/scraping bursts rather than enforcing an exact global cap.
 * A shared store (Upstash/Redis) is the upgrade path before paid scale.
 */
interface Bucket { count: number; resetAt: number }
const buckets = new Map<string, Bucket>()

export function rateLimit(key: string, limit: number, windowMs = 60_000): boolean {
  const nowMs = Date.now()
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= nowMs) {
    buckets.set(key, { count: 1, resetAt: nowMs + windowMs })
    if (buckets.size > 10_000) {
      for (const [k, v] of buckets) if (v.resetAt <= nowMs) buckets.delete(k)
    }
    return true
  }
  bucket.count += 1
  return bucket.count <= limit
}

export function resetRateLimitsForTests(): void {
  buckets.clear()
}

export function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const fwd = headers['x-forwarded-for']
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim()
  return first || 'unknown'
}
