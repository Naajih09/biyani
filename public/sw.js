/* Biyani service worker — installable PWA + offline basics.
 *
 * Strategy (deliberately conservative with seller data):
 * - /api/* and cross-origin (Supabase): network only, NEVER cached.
 *   Invoices/books always come fresh from the server.
 * - Navigations: network-first (fresh app after every deploy), falling
 *   back to the cached app shell, then /offline.html.
 * - Hashed build assets (/assets/*): cache-first (immutable by hash).
 * - Other same-origin statics (icons, manifest): stale-while-revalidate.
 * Bump VERSION to invalidate old caches on breaking changes.
 */
const VERSION = 'biyani-v2'
const SHELL_CACHE = `${VERSION}-shell`
const ASSET_CACHE = `${VERSION}-assets`
const PRECACHE = [
  '/',
  '/app',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      // Precache the shell, then discover the hashed JS/CSS the shell
      // references so a first-visit install already works offline.
      await cache.addAll(PRECACHE)
      try {
        const shell = await cache.match('/app')
        if (shell) {
          const html = await shell.clone().text()
          const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
          if (assets.length) await cache.addAll([...new Set(assets)])
        }
      } catch {
        /* asset discovery is best-effort; runtime caching covers the rest */
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith('biyani-') && !key.startsWith(VERSION))
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  // API + anything cross-origin (Supabase auth/data): network only.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  // Page loads: fresh first, cached shell / offline page as fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request)
          if (fresh.ok && (url.pathname === '/' || url.pathname === '/app')) {
            const cache = await caches.open(SHELL_CACHE)
            await cache.put(url.pathname, fresh.clone())
          }
          return fresh
        } catch {
          const cache = await caches.open(SHELL_CACHE)
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match('/app')) ||
            (await cache.match('/offline.html')) ||
            Response.error()
          )
        }
      })(),
    )
    return
  }

  // Hashed build assets: cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE)
        const hit = await cache.match(request)
        // A cached HTML document under an asset URL is poisoned (SPA
        // fallback for a stale hash): drop it and refetch, never serve.
        if (hit && !(hit.headers.get('content-type') || '').includes('text/html'))
          return hit
        if (hit) await cache.delete(request)
        const fresh = await fetch(request)
        if (fresh.ok && !(fresh.headers.get('content-type') || '').includes('text/html'))
          await cache.put(request, fresh.clone())
        return fresh
      })(),
    )
    return
  }

  // Icons/manifest/other statics: stale-while-revalidate.
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      const hit = await cache.match(request)
      const refresh = fetch(request)
        .then(async (fresh) => {
          if (fresh.ok) await cache.put(request, fresh.clone())
          return fresh
        })
        .catch(() => hit)
      return hit || refresh
    })(),
  )
})
