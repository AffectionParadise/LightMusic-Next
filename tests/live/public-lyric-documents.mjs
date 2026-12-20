// Reopen only the published IDs in the audit. Do not persist the lyric text.
import { createServer } from 'vite'
import { load } from 'cheerio'
import { JSON_SCHEMA, load as yaml } from 'js-yaml'
import { strict as assert } from 'node:assert'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { sourceLyrics } = await server.ssrLoadModule('/src/services/lyrics/sourceLyrics.ts')
  const { parseLyric } = await server.ssrLoadModule('/src/core/lyrics.ts')
  async function rows(raw) {
    const d = await sourceLyrics(raw)
    return parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((l) => !l.kind)
  }
  async function read(url) {
    const request = () => fetch(url, { signal: AbortSignal.timeout(15000) })
    const response = await request().catch((error) => {
      if (error instanceof TypeError || error?.name === 'TimeoutError') return request()
      throw error
    })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const raw = await response.text()
    if (raw.length > 4000000) throw Error('Too large')
    return raw
  }
  for (const id of [0, 101126, 101818, 108406, 108463, 108468, 108485, 108503]) {
    try {
      const raw = await read(
        'https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/ncm-lyrics/' + id + '.ttml'
      )
      const count = load(raw, { xml: true })('body p').length
      const lines = await rows(raw)
      const timed = lines.filter((l) => l.time >= 0)
      const backing = timed.flatMap((l) => l.backing ?? []).filter((b) => b.sub)
      console.log(
        'AMLL',
        id,
        'paragraphs',
        count,
        'timed',
        timed.length,
        'word lines',
        timed.filter((l) => l.words.length).length,
        'backing translations',
        backing.length
      )
      assert(count > 0 && timed.length === count)
      if (id === 108485) assert(backing.length > 0)
    } catch (e) {
      console.error('AMLL', id, /^HTTP \d+$/.test(e.message) ? e.message : e.name)
      process.exitCode = 1
    }
  }
  for (const id of [1, 2, 3, 4, 5]) {
    try {
      const raw = await read('https://lrclib.net/api/get/' + id)
      const doc = JSON.parse(raw)
      const lines = await rows(raw),
        synced = await rows(doc.syncedLyrics)
      // These are independent publications. Their line breaks, clock
      // precision and sometimes the actual transcript can differ.
      const document = yaml(doc.lyricsfile, { schema: JSON_SCHEMA, maxDepth: 24 })
      const original = document.lines
      const clocks = lines.filter(
        (l, i) =>
          Math.round(l.time * 1000) !== original[i]?.start_ms ||
          (original[i]?.end_ms != null && Math.round(l.endTime * 1000) !== original[i]?.end_ms)
      )
      const text = lines.filter((l, i) => l.text.trim() !== original[i]?.text.trim())
      const words = lines.filter((l, i) => {
        const source = original[i]?.words ?? []
        return (
          source.length !== l.words.length ||
          source.some(
            (w, j) =>
              w.start_ms !== Math.round(l.words[j].startTime * 1000) ||
              (w.end_ms != null && w.end_ms !== Math.round(l.words[j].endTime * 1000)) ||
              w.text.trim() !== l.words[j].text.trim()
          )
        )
      })
      const simple = doc.syncedLyrics
        .split(/\r?\n/)
        .map((row) => row.match(/^\[(\d+):([\d.]+)\](.*)$/))
        .filter((m) => m && m[3].trim())
        .map((m) => ({ time: 60 * Number(m[1]) + Number(m[2]), text: m[3].trim() }))
        .sort((a, b) => a.time - b.time)
      console.log(
        'LRCLIB',
        id,
        'document',
        lines.length,
        'word lines',
        lines.filter((l) => l.words.length).length,
        'LRC',
        synced.length,
        'differences (time,text,words)',
        clocks.length,
        text.length,
        words.length
      )
      assert(
        lines.length > 0 &&
          lines.length === original.length &&
          !clocks.length &&
          !text.length &&
          !words.length
      )
      assert(
        synced.length === simple.length &&
          synced.every(
            (l, i) =>
              Math.round(l.time * 1000) === Math.round(simple[i].time * 1000) &&
              l.text.trim() === simple[i].text
          )
      )
    } catch (e) {
      console.error('LRCLIB', id, /^HTTP \d+$/.test(e.message) ? e.message : e.name)
      process.exitCode = 1
    }
  }
} finally {
  await server.close()
}
