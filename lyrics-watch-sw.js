// The viewer owns only the two navigation URLs below. Media validation is handled by the page.
const home = new URL('./', self.location.href).href
const cacheName = 'lightmusic-next-lyrics-shell-v1'

async function update(cacheMode = 'no-cache') {
  const response = await fetch(home, { cache: cacheMode, credentials: 'omit', redirect: 'error' })
  if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('text/html')) {
    throw Error('unavailable')
  }
  const markup = await response.clone().text()
  if (!markup.includes('id="posters"') || !markup.trimEnd().endsWith('</html>')) throw Error('incomplete')
  const cache = await caches.open(cacheName)
  await cache.put(home, response.clone())
  return response
}

// Reuse the just-loaded public page on installation. Revalidate on subsequent navigations.
self.addEventListener('install', (event) =>
  event.waitUntil(update('force-cache').then(() => self.skipWaiting()))
)
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
let pending
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.mode !== 'navigate' || ![home, home + 'index.html'].includes(request.url.split('#')[0]))
    return
  pending ??= update()
    .catch(() => null)
    .finally(() => {
      pending = null
    })
  const refresh = pending.then((response) => response?.clone())
  event.waitUntil(refresh)
  event.respondWith(
    (async () => {
      const stored = await caches
        .open(cacheName)
        .then((cache) => cache.match(home))
        .catch(() => null)
      if (!stored) return (await refresh) || fetch(request)
      const limit = new Promise((resolve) => setTimeout(() => resolve(stored), 450))
      return (await Promise.race([refresh, limit])) || stored
    })()
  )
})
