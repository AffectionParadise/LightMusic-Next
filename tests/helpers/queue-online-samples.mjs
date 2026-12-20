// Official search, recommendation and media adapters. The short range checks
// only select candidates. Electron verifies real decoding and deck handoff.
import { createServer } from 'vite'
import { savedSamples } from './media-samples.mjs'
export const cases = {
  NC: ['城南花已开', '晴天', '夜曲'],
  KG: ['晴天', '城南花已开', '夜曲'],
  QQ: ['橘子酸', 'Baptism Paul Cardall', '夜曲'],
  KW: ['Baptism', '夜曲'],
  MG: [':new', '晴天'],
  QI: ['晚风', ':new'],
  QS: ['晚风', '夏天'],
  HF: ['夜曲', ':new'],
  GG: ['夜曲', ':new'],
  FS: ['轻音乐', ':new'],
  FA: [':hotSongs'],
  LZ: [':newAlbum'],
  BI: [':hot'],
  XM: [':sample', ':programSearch', '音乐'],
  ME: ['音乐', ':programSearch', '钢琴', '纯音乐', '古风']
}
export async function candidates(sites, onDone) {
  const dev = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  try {
    const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
    const { search, stream } = await dev.ssrLoadModule('/src/services/online.ts')
    const { playbackRestricted } = await dev.ssrLoadModule('/src/shared/access.ts')
    const { meAudio } = await dev.ssrLoadModule('/src/services/media/meAudio.ts')
    const { remoteTrack } = await dev.ssrLoadModule('/src/services/media/remote.ts')
    function failure(e) {
      if (['protected', 'playlist', 'programme-access'].includes(e?.detail)) return e.detail
      if (/^HTTP \d{3}$/.test(e?.message)) return e.message
      return e?.cause?.code || e?.name || 'unavailable'
    }
    const jobs = sites.slice()
    const time = () => AbortSignal.timeout(10500)
    async function fetchRows(site, kind) {
      if (kind === ':sample') return savedSamples(site, remoteTrack)
      if (!kind.startsWith(':')) return search(kind, site, 1, time())
      const data = await discover(kind.slice(1), kind === ':programSearch' ? '音乐' : '', 1, time(), site)
      if (kind === ':hot' || kind === ':newAlbum') {
        const list = data.items[0]
        if (!list) return []
        return (await discover(kind === ':hot' ? 'playlistId' : 'albumId', list.id, 1, time(), site)).songs
      }
      return data.songs
    }
    async function worker() {
      while (jobs.length) {
        const site = jobs.shift(),
          tracks = [],
          fallback = [],
          seen = new Set(),
          failures = []
        for (const q of cases[site]) {
          let rows
          try {
            rows = await fetchRows(site, q)
          } catch (e) {
            failures.push(failure(e))
            continue
          }
          let attempts = 0
          for (const t of rows) {
            if (
              !t?.remote ||
              t.video ||
              t.source !== site ||
              t.remote.suggestion ||
              seen.has(t.id) ||
              playbackRestricted(t)
            )
              continue
            if (t.duration > 0 && t.duration < 16) continue
            seen.add(t.id)
            try {
              if (site === 'ME') {
                if (fallback.length < 2) fallback.push(t)
                await meAudio(t, 128000, 'play', time())
              } else {
                const res = await stream(t, 'bytes=0-8191', time(), 128000, 'play', false, false)
                const reader = res.body.getReader()
                try {
                  const { value } = await reader.read()
                  if (
                    !res.ok ||
                    !value?.length ||
                    /text\/html|json/.test(res.headers.get('content-type') || '')
                  )
                    throw Error('media')
                } finally {
                  await reader.cancel().catch(() => {})
                }
              }
              tracks.push(t)
            } catch (e) {
              failures.push(failure(e))
            }
            if (tracks.length >= 3 || ++attempts >= 5) break
          }
          if (tracks.length >= 2) break
        }
        const providerOnly = tracks.length < 2 && fallback.length === 2
        await onDone(site, providerOnly ? fallback : tracks, {
          checked: seen.size,
          providerOnly,
          failures: [...new Set(failures)]
        })
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker))
  } finally {
    await dev.close()
  }
}
