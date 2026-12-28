// 查看器只处理下列两个导航地址，媒体由页面校验。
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

// 页面或扩展可能修改过 DOM，暂存的标记与构建版本一致后才能使用。
const shellHash = ''
async function install() {
  const cache = await caches.open(cacheName)
  const staged = await cache.match(home + 'index.html')
  if (staged) {
    await cache.delete(home + 'index.html')
    const body = await staged.arrayBuffer()
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body))
    const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
    if (hex === shellHash) {
      await cache.put(
        home,
        new Response(body, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff'
          }
        })
      )
      return
    }
  }
  await update('force-cache')
}
self.addEventListener('install', (event) => event.waitUntil(install().then(() => self.skipWaiting())))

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
