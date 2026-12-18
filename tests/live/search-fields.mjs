import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'

// Report field coverage rather than retaining user information or signed URLs.
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const time = () => AbortSignal.timeout(15000)
const error = (e) =>
  e.cause?.code || (/^(HTTP \d+|restricted|schema)$/.test(e.message) ? e.message : e.name)
try {
  const mod = (f) => dev.ssrLoadModule('/src/' + f + '.ts')
  const { discover } = await mod('services/catalogue/discover')
  const { search, lyrics } = await mod('services/online')
  const { resolveLyrics } = await mod('services/lyrics/songLyrics')
  const { providerPlays } = await mod('shared/playCount')
  const run = (s, k, id) => discover(k, id || '', 1, time(), s)
  const stat = (songs) => ({
    songs: songs.length,
    album: songs.filter((t) => t.album && t.album !== '[object Object]').length,
    albumId: songs.filter((t) => t.remote?.releaseId).length,
    plays: songs.filter((t) => providerPlays(t.remote || {}, t.video) != null).length
  })
  const results = { playlists: {}, search: {}, covers: {}, lyrics: [] }
  const playlists = 'NC KG QQ KW MG ME BI FS QS QI'.split(' ')
  const { songChannels } = await mod('shared/sources')
  const list = [...new Set([...songChannels, ...playlists])]
  async function worker() {
    while (list.length) {
      const s = list.shift()
      if (playlists.includes(s))
        try {
          const id =
            s === 'KG'
              ? '3823475'
              : (await run(s, 'recommended')).items.find((i) => i.kind === 'playlist')?.id
          if (!id) throw Error('schema')
          const p = await run(s, 'playlistId', id)
          results.playlists[s] = stat(p.songs)
        } catch (e) {
          results.playlists[s] = { error: error(e) }
        }
      const issues = []
      for (let attempt = 0; attempt < 2; attempt++) {
        let cause
        try {
          const batch = await search('晴天', s, 1, time(), (_, reason) => {
            cause = reason
          })
          results.search[s] = {
            ...stat(batch),
            ...(issues.length ? { previousErrors: issues } : {}),
            ...(cause ? { warning: cause } : {})
          }
          break
        } catch (e) {
          issues.push(cause || error(e))
          results.search[s] = { errors: issues }
        }
      }
      console.log(s, JSON.stringify([results.playlists[s], results.search[s]]))
    }
  }
  await Promise.all([worker(), worker(), worker()])
  for (const [source, kind, q] of [
    ['MG', 'artist', '周杰伦'],
    ['QS', 'playlist', '流行'],
    ['KG', 'album', '周杰伦']
  ]) {
    try {
      const { items } = await run(source, kind, q)
      const image = async (url) => {
        if (!url) return false
        const r = await fetch(url, { signal: time(), redirect: 'error' })
        if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) {
          await r.body?.cancel()
          return false
        }
        return (await r.arrayBuffer()).byteLength > 100
      }
      const checked = items.slice(0, 8)
      const r = {
        items: items.length,
        withImage: items.filter((t) => t.image).length,
        checked: checked.length,
        loaded: (await Promise.all(checked.map((t) => image(t.image).catch(() => false)))).filter(Boolean)
          .length
      }
      if (source === 'KG') {
        r.unknown = items.filter((t) => t.plays == null).length
        r.zero = items.filter((t) => t.plays === 0).length
      }
      results.covers[source] = r
    } catch (e) {
      results.covers[source] = { error: error(e) }
    }
  }
  const file = {
    path: join(tmpdir(), randomUUID() + '.mp3'),
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美',
    duration: 269,
    id: 'test',
    format: 'MP3'
  }
  for (const enabled of [false, true]) {
    const providers = []
    try {
      const found = await resolveLyrics(file, enabled, time(), {
        search: (...args) => {
          providers.push(args[1])
          return search(...args)
        },
        lyrics
      })
      results.lyrics.push({ enabled, providers, matched: !!found?.lyric })
    } catch (e) {
      results.lyrics.push({ enabled, providers, error: error(e) })
    }
  }
  console.log('covers', JSON.stringify(results.covers), 'lyrics', JSON.stringify(results.lyrics))
  writeFileSync(
    '.scratch/runs/reports/search-fields.json',
    JSON.stringify({ checked: new Date().toISOString(), results }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}
