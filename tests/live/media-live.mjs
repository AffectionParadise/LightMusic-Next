import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { search, stream } = await dev.ssrLoadModule('/src/services/online.ts')
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const result = {}
  if (process.argv.includes('--diagnose')) {
    const request = globalThis.fetch
    globalThis.fetch = async (url, opt) => {
      const domain = new URL(url).hostname
      const r = await request(url, opt)
      const mime = r.headers.get('content-type')
      console.log(domain, r.status, mime)
      if (mime?.includes('mpegurl')) {
        const lines = (await r.clone().text()).split(/\r?\n/)
        const path = lines.find((x) => x && !x.startsWith('#'))
        console.log(
          'Playlist',
          lines.length,
          lines.some((x) => x.startsWith('#EXT-X-KEY')),
          path ? new URL(path, url).hostname : 'empty'
        )
      }
      if (!opt.headers?.Range && mime?.includes('json')) {
        const o = await r
          .clone()
          .json()
          .catch(() => null)
        if (o?.msg?.songs) {
          const song = o.msg.songs[0]
          console.log(
            Object.keys(song),
            typeof song.url === 'string'
              ? (() => {
                  const u = new URL(song.url, url)
                  return [
                    u.hostname,
                    u.protocol,
                    u.pathname.split('.').pop().slice(-4),
                    !!u.search,
                    /[^a-z0-9._%/-]/i.test(u.pathname)
                  ]
                })()
              : 'none'
          )
        }
        if (o?.data?.brs)
          console.log(
            'brs',
            Object.entries(o.data.brs).map(([key, x]) => [
              key,
              typeof x === 'string' && x.startsWith('http') ? new URL(x).hostname : typeof x
            ])
          )
        if (o?.info?.sound) {
          const t = o.info.sound
          console.log('ME', String(t.is_paid), String(t.pay_type), typeof t.soundurl, typeof t.soundurl_128)
        }
      }
      return r
    }
  }
  await Promise.all(
    ['NC', 'KG', 'ME', 'FA', 'mvTop'].map(async (key) => {
      const signal = AbortSignal.timeout(18000)
      const log = (result[key] = { tried: 0 })
      try {
        const songs =
          key === 'mvTop'
            ? (await discover(key, '', 1, signal)).songs
            : await search('夜曲', key, 1, signal)
        for (const t of songs.slice(0, 3)) {
          log.tried++
          if (process.argv.includes('--diagnose')) console.log(key, t.video, typeof t.remote?.url)
          try {
            const res = await stream(t, 'bytes=0-8191', signal, t.video ? 480 : 128000)
            const reader = res.body.getReader()
            const { value } = await reader.read()
            await reader.cancel()
            if (!value?.length) continue
            log.mime = res.headers.get('content-type')
            log.status = res.status
            log.bytes = Math.min(8192, value.length)
            break
          } catch (e) {
            if (signal.aborted) throw e
          }
        }
      } catch (e) {
        log.error = e.name
      }
      console.log(key, log)
    })
  )
  writeFileSync(
    '.scratch/runs/reports/media-check.json',
    JSON.stringify({ date: new Date().toISOString(), result }, null, 2)
  )
} finally {
  await dev.close()
}
