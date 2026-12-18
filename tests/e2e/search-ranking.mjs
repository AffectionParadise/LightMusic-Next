// Real preload, IPC, provider decoding, renderer and hit testing with fixed responses.
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'

const measurements = []
for (const legacy of [true, false]) {
  const env = {
    ...process.env,
    LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-search-order-')),
    LIGHTMUSIC_TEST_WINDOWS: 'hidden',
    LIGHTMUSIC_SEARCH_RANKING: legacy ? 'legacy' : '',
    LIGHTMUSIC_SEARCH_PREVIEW: legacy ? 'legacy' : ''
  }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  try {
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    await w.evaluate(() =>
      window.light.send({
        type: 'settings',
        patch: { pageSize: 30, reduce: true, suggest: false, hotSearch: false, rememberSources: false }
      })
    )
    await app.evaluate(() => {
      globalThis.fetch = async (input) => {
        const u = new URL(input)
        if (u.hostname === 'search.kuwo.cn' && u.pathname === '/r.s') {
          const term = u.searchParams.get('all')
          if (u.searchParams.get('pn') !== '0') return Response.json({ abslist: [] })
          return Response.json({
            abslist: Array.from({ length: 8 }, (_, i) => ({
              DC_TARGETID: String(1000 + globalThis.round * 10 + i),
              SONGNAME: term + ' (Live)',
              ARTIST: '乐团' + i,
              DURATION: 121
            }))
          })
        }
        if (u.hostname === 'songsearch.kugou.com') {
          if (u.searchParams.get('page') !== '1') return Response.json({ data: { lists: [] } })
          const term = u.searchParams.get('keyword')
          await new Promise((resolve) => setTimeout(resolve, globalThis.lag))
          return Response.json({
            data: {
              lists: [
                {
                  ID: String(2000 + globalThis.round),
                  FileHash: 'a'.repeat(32),
                  SongName: term,
                  SingerName: '乐团',
                  Duration: 121
                }
              ]
            }
          })
        }
        if (u.hostname === 'interface.music.163.com')
          await new Promise((resolve) => setTimeout(resolve, 360))
        return new Response(null, { status: 403 })
      }
    })
    await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
    await w.getByLabel('搜索音源', { exact: true }).selectOption('ALL')
    const input = w.getByLabel('搜索在线歌曲', { exact: true })
    const samples = []
    for (let i = 0; i < 20; i++) {
      const lag = i % 2 ? 300 : 160
      const term = '样本歌曲' + String(i).padStart(2, '0')
      await app.evaluate(
        (_, [n, ms]) => {
          globalThis.round = n
          globalThis.lag = ms
        },
        [i, lag]
      )
      await input.fill(term)
      await w.evaluate((q) => {
        window.timing = null
        window.addEventListener(
          'keydown',
          () => {
            const start = performance.now()
            let first, firstTitle, exact
            const check = () => {
              const titles = [
                ...document.querySelectorAll('.search-page .track.item .track-name strong')
              ].filter((e) => e.textContent.startsWith(q))
              const time = performance.now() - start
              const clickable = (e) => {
                const r = e.getBoundingClientRect()
                const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
                return !!target && e.closest('.track.item').contains(target)
              }
              if (first == null && titles.length && clickable(titles[0])) {
                first = time
                firstTitle = titles[0].textContent
              }
              const at = titles.findIndex((e) => e.textContent === q)
              if (at >= 0 && clickable(titles[at])) exact ??= time
              if (titles.length === 9 && first != null && at >= 0) {
                window.timing = {
                  first,
                  exact,
                  firstTitle,
                  final: time,
                  pos: at + 1,
                  head: titles[0].textContent
                }
                return
              }
              if (time < 4000) requestAnimationFrame(check)
              else window.timing = { error: titles.map((e) => e.textContent), first, exact }
            }
            requestAnimationFrame(check)
          },
          { once: true, capture: true }
        )
      }, term)
      await input.press('Enter')
      await w.waitForFunction(() => window.timing, null, { timeout: 6000 })
      const result = await w.evaluate(() => window.timing)
      assert.ok(!result.error, JSON.stringify(result))
      assert.equal(result.head, result.firstTitle)
      assert.equal(result.pos, legacy ? 9 : lag === 160 ? 1 : 2, JSON.stringify({ legacy, lag, result }))
      if (!legacy) assert.ok(result.exact > 0)
      samples.push({ ...result, lag })
    }
    const stats = {}
    for (const lag of [160, 300]) {
      const set = samples.filter((s) => s.lag === lag)
      stats[lag] = {}
      for (const field of ['first', 'exact', 'final']) {
        const times = set
          .map((s) => s[field])
          .filter(Number.isFinite)
          .sort((a, b) => a - b)
        stats[lag][field] =
          times.length === set.length ? [Math.round((times[4] + times[5]) / 2), Math.round(times[9])] : null
      }
      stats[lag].pos = set[0].pos
    }
    measurements.push(stats)
    console.log(legacy ? 'legacy' : 'current', JSON.stringify(stats))
  } finally {
    await app.close()
  }
}
assert.equal(measurements.length, 2)
