// Probe only public lyric data. Never save lyrics, URLs, account data or song metadata.
import { createServer } from 'vite'
import { isDeepStrictEqual } from 'node:util'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { lyricSources } = await dev.ssrLoadModule('/src/shared/sources.ts')
  const { querySource } = await dev.ssrLoadModule('/src/services/providers.ts')
  const { search, lyrics } = await dev.ssrLoadModule('/src/services/online.ts')
  const { decodeLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  const jobs = lyricSources.filter((id) => process.argv.length === 2 || process.argv.slice(2).includes(id))
  async function check(source) {
    const signal = AbortSignal.timeout(25000)
    let phase = 'search'
    try {
      const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
      async function playlist() {
        const menu = (await discover(source === 'BI' ? 'hot' : 'recommended', '', 1, signal, source))
          .items[0]
        return menu ? (await discover('playlistId', menu.id, 1, signal, source)).songs : []
      }
      const songs =
        source === 'LZ'
          ? [{ source, remote: { id: 487 } }]
          : source === 'BI'
            ? await playlist()
            : await (['NC', 'KG'].includes(source)
                ? search('夜曲', source, 1, signal)
                : querySource(source, '夜曲', 1, signal))
      if (source === 'NC') songs.unshift({ source, remote: { id: 186018 } })
      if (['QS', 'QI'].includes(source)) songs.unshift(...(await playlist().catch(() => [])).slice(0, 3))
      phase = 'request'
      let result
      for (const t of songs.filter((t) => !t.video).slice(0, 6)) {
        result = await lyrics(t, signal).catch((e) => {
          if (signal.aborted) throw e
          console.log(source, phase, e.name, e.cause?.code || '')
        })
        if (result?.lyric) break
      }
      if (!result) return console.log(source, songs.length ? 'no lyrics' : 'no results')
      phase = 'decode'
      const unpack = ({ bytes, format }) => decodeLyrics(bytes, format)
      const data = await unpack(result.native)
      if (result.tracks.trans) data.translation = (await unpack(result.tracks.trans)).lyric
      if (result.tracks.roma) data.roman = (await unpack(result.tracks.roma)).lyric
      const lines = ({ lyric, translation, roman, voices }) => parseLyric(lyric, translation, roman, voices)
      const actual = lines(data)
      if (!actual.length || !isDeepStrictEqual(actual, lines(result))) {
        process.exitCode = 1
        return console.error(source, 'round-trip mismatch')
      }
      console.log(
        source,
        result.format,
        JSON.stringify({
          lines: actual.length,
          timed: actual.filter((l) => l.time >= 0).length,
          words: actual.reduce((sum, l) => sum + l.words.length, 0),
          translation: actual.filter((l) => l.sub).length,
          roman: actual.filter((l) => l.roman).length
        })
      )
    } catch (e) {
      if (phase === 'decode') process.exitCode = 1
      console.log(
        source,
        phase,
        e.cause?.code || e.name,
        /^(HTTP \d+|Invalid |Empty |Unsupported |Not lyrics)/.test(e.message) ? e.message.slice(0, 34) : ''
      )
    }
  }
  async function worker() {
    while (jobs.length) await check(jobs.shift())
  }
  await Promise.all(Array.from({ length: 3 }, worker))
} finally {
  await dev.close()
}
