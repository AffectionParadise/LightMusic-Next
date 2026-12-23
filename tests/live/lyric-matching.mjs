// Public metadata only. No playback, saved profiles, account sessions or printed lyric text.
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { search, lyrics } = await dev.ssrLoadModule('/src/services/online.ts')
  const { resolveLyrics } = await dev.ssrLoadModule('/src/services/lyrics/songLyrics.ts')
  const { lyricQuality } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { playerChoices } = await dev.ssrLoadModule('/src/shared/playerChoices.ts')
  const signal = AbortSignal.timeout(40000)
  let track
  for (const source of ['NC', 'QQ', 'KW']) {
    const songs = await search('海阔天空 Beyond', source, 1, signal).catch(() => [])
    track = songs.find(
      (t) =>
        t.source === source &&
        !t.restricted &&
        !t.video &&
        t.remote &&
        t.title === '海阔天空' &&
        /beyond/i.test(t.artist)
    )
    console.log('Public search', source, songs.length, 'eligible', !!track)
    if (track) break
  }
  assert.ok(track, 'No eligible public recording returned')
  const report = {}
  const result = await resolveLyrics(
    track,
    true,
    signal,
    { search, lyrics },
    'local',
    {
      ...playerChoices,
      crossLyrics: 'best',
      keepWordLyrics: false,
      preferredLyrics: track.source === 'QQ' ? 'NC' : 'QQ'
    },
    report
  )
  console.log('Provider statuses', report)
  assert.ok(result && lyricQuality(result) >= 2, 'No timed lyrics')
  assert.ok(
    Object.keys(report).some(
      (id) => id !== track.source && ['words', 'timed', 'plain'].includes(report[id])
    ),
    'No matching alternative returned'
  )
  console.log('PASS timed lyrics, matched alternative, selected', result.matchedSource || track.source)
} finally {
  await dev.close()
}
