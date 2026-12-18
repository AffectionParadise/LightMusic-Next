// Compare the original and new IPC paths against identical deterministic provider delays.
// The endpoint is the first usable renderer payload, before layout and paint.
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-search-perf-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  await app.evaluate(() => {
    globalThis.fetch = async (input) => {
      const u = new URL(input)
      if (u.hostname === 'search.kuwo.cn' && u.pathname === '/r.s') {
        const term = u.searchParams.get('all')
        await new Promise((resolve) => setTimeout(resolve, globalThis.delays[0]))
        return Response.json({
          abslist: [{ DC_TARGETID: '728', SONGNAME: term, ARTIST: '测试乐团', DURATION: 121 }]
        })
      }
      if (u.hostname === 'interface.music.163.com')
        await new Promise((resolve) => setTimeout(resolve, globalThis.delays[1]))
      return new Response(null, { status: 403 })
    }
  })
  for (const [name, fast, slow] of [
    ['distinct', 75, 320],
    ['repeated', 12, 190],
    ['slow', 50, 670]
  ]) {
    const times = [[], []]
    for (let i = 0; i < 10; i++) {
      await app.evaluate((_, pair) => (globalThis.delays = pair), [fast + i, slow + 3 * i])
      for (const index of [i % 2, 1 - (i % 2)]) {
        const ms = await w.evaluate(
          async ({ term, index }) => {
            const now = performance.now()
            let first
            const ready = (songs) => {
              if (first == null && songs?.some((t) => t.title === term && t.id && t.duration > 0))
                first = performance.now() - now
            }
            if (!index) ready(await window.light.search(term, 'ALL', 1))
            else
              ready(
                (
                  await window.light.lookup({ term, source: 'ALL', page: 1, kind: 'music' }, (r) =>
                    ready(r.songs)
                  )
                ).songs
              )
            return first
          },
          { term: '样本' + (name === 'repeated' ? '' : i), index }
        )
        assert.ok(ms > 0)
        if (!index) assert.ok(ms >= slow - 2, 'the delayed provider must be reached')
        times[index].push(ms)
      }
    }
    console.log(
      name,
      times.map((a) => {
        a.sort((x, y) => x - y)
        return { p50: Math.round((a[4] + a[5]) / 2), p95: Math.round(a[9]) }
      })
    )
  }
} finally {
  await app.close()
}
