// Network smoke test for the provider list and decoded media. Always isolate playback.
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const home = mkdtempSync(join(tmpdir(), 'next-ranks-'))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: home, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      skipFailed: false,
      suggest: false,
      hotSearch: false,
      javaResolvers: true,
      playQuality: 320000,
      preferLossless: false
    }
  })
  const failures = []
  if (!process.argv.includes('--ranks-only')) {
    try {
      const song = await w.evaluate(async () =>
        (await window.light.search('橘子酸 那艺娜', 'NC', 1)).find(
          (t) => t.title === '橘子酸' && t.artist === '那艺娜'
        )
      )
      assert.ok(song)
      await send({ type: 'play', ids: [song.id] })
      for (const pos of [1.5, 96, 165]) {
        if (pos > 3) await send({ type: 'seek', session: (await read()).session, time: pos })
        await w.waitForFunction(
          (p) => {
            const data = document.querySelector('#audio-system').dataset
            return +data.clock > p + 0.4 && +data.peak > 0
          },
          pos,
          { timeout: 21000 }
        )
        const s = await read()
        assert.equal(s.queue.find((x) => x.key === s.current).id, song.id)
        assert.ok(!s.actualSource && s.playing && !s.error)
        console.log(
          'PASS',
          song.title,
          s.actualQuality,
          await w.evaluate(() => {
            const data = document.querySelector('#audio-system').dataset
            return [data.clock, data.peak]
          })
        )
      }
      await send({ type: 'toggle' })
    } catch (e) {
      failures.push(['NC song', e.message.slice(0, 100), (await read()).error])
    }
  }
  if (!process.argv.includes('--song-only'))
    for (const source of ['KW', 'QS', 'ME', 'NC', 'KG', 'QQ', 'MG', 'QI']) {
      try {
        const results = await w.evaluate(async (src) => {
          const { items } = await window.light.discover('rank', '', 1, src)
          const failed = [],
            queue = [...items]
          await Promise.all(
            Array.from({ length: 5 }, async () => {
              while (queue.length) {
                const item = queue.shift()
                const url = 'light://art/tile-' + (src === 'NC' ? '' : src + '-') + 'rank-' + item.id
                let loaded = false
                for (let attempt = 0; attempt < 2 && !loaded; attempt++) {
                  const img = new Image()
                  img.src = url
                  try {
                    await img.decode()
                    loaded = img.naturalWidth >= 32 && img.naturalHeight >= 32
                  } catch {}
                }
                if (!loaded) failed.push(item.name)
              }
            })
          )
          return { count: items.length, failed }
        }, source)
        console.log(
          source,
          results.count - results.failed.length,
          '/',
          results.count,
          results.failed.slice(0, 3)
        )
        if (!results.count || results.failed.length) failures.push([source, results.failed])
      } catch (e) {
        failures.push([source, e.message.slice(0, 120)])
      }
    }
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
