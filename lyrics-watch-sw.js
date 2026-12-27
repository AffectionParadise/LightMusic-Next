// The viewer owns only the two navigation URLs below. Media validation is handled by the page.
const home = new URL('./', self.location.href).href
const cacheName = 'lightmusic-next-lyrics-shell-v1'

async function update() {
  const response = await fetch(home, { cache: 'no-cache', credentials: 'omit', redirect: 'error' })
  if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('text/html')) {
    throw Error('unavailable')
  }
  const markup = await response.clone().text()
  if (!markup.includes('id="posters"') || !markup.trimEnd().endsWith('</html>')) throw Error('incomplete')
  const cache = await caches.open(cacheName)
  await cache.put(home, response.clone())
  return response
}

self.addEventListener('install', (event) => event.waitUntil(update().then(() => self.skipWaiting())))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.mode !== 'navigate' || ![home, home + 'index.html'].includes(request.url.split('#')[0]))
    return
  const refresh = update().catch(() => null)
  event.waitUntil(refresh)
  event.respondWith(
    (async () => {
      const stored = await caches
        .open(cacheName)
        .then((cache) => cache.match(home))
        .catch(() => null)
      if (!stored) return (await refresh) || fetch(request)
      const limit = new Promise((resolve) => setTimeout(() => resolve(stored), 1800))
      return (await Promise.race([refresh, limit])) || stored
    })()
  )
})
