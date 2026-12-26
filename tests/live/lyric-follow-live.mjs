// Opt-in public catalogue and word timing audit. Does not request any audio.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { createServer } from 'vite'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { search, lyrics, serviceError } = await dev.ssrLoadModule('/src/services/online.ts')
  const { checkCatalogue } = await dev.ssrLoadModule('/src/services/media/mediaPolicy.ts')
  const { decodeLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { parseLyric, withInterludes } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  const { vocalTimeline } = await dev.ssrLoadModule('/src/core/vocals.ts')
  const { duetLines, duetDelay, lyricScrollTarget } = await dev.ssrLoadModule('/src/core/lyricReading.ts')

  const signal = AbortSignal.timeout(25000)
  let reason
  const hits = await search('珊瑚海 周杰伦', 'KG', 1, signal, (_, error) => { reason = error })
    .catch(e => { throw Error(reason || serviceError(e)) })
  const song = hits.find(t => t.source === 'KG' && !t.video && t.title === '珊瑚海' &&
    t.artist.includes('周杰伦') && t.artist.includes('梁心颐') && t.album === '十一月的萧邦')
  assert(song, 'Missing studio duet in catalogue')
  checkCatalogue(song, 'play')
  const result = await lyrics(song, signal).catch(e => { throw Error(serviceError(e)) })
  assert.equal(result?.native?.format, 'krc')
  const decoded = await decodeLyrics(result.native.bytes, result.native.format)
  const parse = d => parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana)
  const parsed = parse(result)
  const words = rows => rows.map(row => row.words)
  assert(isDeepStrictEqual(words(parsed), words(parse(decoded))), 'Source timing mismatch')
  const han = parsed.filter(row => {
    const timed = row.words.filter(w => w.endTime > w.startTime && /\p{Script=Han}/u.test(w.text))
    return new Set(timed.map(w => w.startTime)).size >= 2
  })
  assert(han.length, 'No individually timed Chinese syllables')

  const lines = withInterludes(parsed)
  const timeline = vocalTimeline(lines)
  function target(time) {
    const { anchor, leads } = timeline.frame(timeline.position(time))
    return lyricScrollTarget(lines, anchor, leads.at(-1) ?? anchor)
  }
  const counts = {}
  for (const [i, line] of lines.entries()) {
    const next = lines[i + 1]
    if (!next) break
    const gap = Math.round((next.time - line.time) * 1000)
    if (gap > 0 && gap <= 70 && /^\p{Script=Han}[:：]$/u.test(line.text)) {
      counts[gap] = (counts[gap] ?? 0) + 1
      for (let ms = 0; ms < gap; ms += 1000 / 60) {
        assert.equal(target(line.time + ms / 1000), i + 1)
      }
      assert.equal(target(next.time), i + 1)
    } else {
      assert.equal(target(line.time), i)
    }
  }
  assert(Object.keys(counts).length, 'Source no longer contains the short tags under test')
  const view = duetLines(parsed)
  const phrases = parsed.filter(row => !/^[男女合][:：]$/u.test(row.text))
  assert.equal(view.length, phrases.length)
  assert(view.every((l, i) => l.words === phrases[i].words && l.time === phrases[i].time))
  const sides = ['male', 'female', 'both'].map(role => view.filter(l => l.singer === role).length)
  assert(sides.every(n => n > 0))
  assert(view.some(l => l.side === 'start') && view.some(l => l.side === 'end'))
  const delays = view.map((_, i) => duetDelay(view, i))
  const answers = delays.filter(Boolean).length
  assert(answers > 0)
  const { duetRowDuration } = await dev.ssrLoadModule('/src/core/motion.ts')
  for (const [i, delay] of delays.entries()) {
    if (!delay) continue
    assert(delay <= 420 && view[i - 1].side !== view[i].side)
    assert(delay + duetRowDuration <= Math.round(((view[i + 1]?.time ?? Infinity) - view[i].time) * 1000))
  }
  console.log('PASS KG KRC, playback untested', {
    timedChineseRows: han.length, tagMilliseconds: counts, phrases: view.length, sides, answers
  })
  if (process.argv.includes('--frames')) {
    const { checkDuetFrames } = await import('./lyric-duet-frames.mjs')
    await checkDuetFrames(parsed, view, delays)
  }
} finally {
  await dev.close()
}
