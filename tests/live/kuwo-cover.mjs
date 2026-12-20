import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), 'lightmusic-art-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.waitForSelector('main')
  const report = await page.evaluate(async () => {
    const { discover } = window.light
    const first = []
    const chart = await discover('rankId', '16', 1, 'KW', true, {}, (rows) => first.push(rows))
    const before = first[0] || []
    const same = (rows) =>
      rows.length === before.length &&
      rows.every(
        (t, i) =>
          t.id === before[i].id && t.title === before[i].title && t.qualityType === before[i].qualityType
      )
    const cached = await discover('rankId', '16', 1, 'KW')
    const covers = chart.songs.filter((t) => t.cover?.startsWith('light://art/KW-'))
    const widths = []
    for (const row of covers.slice(0, 3)) {
      const img = new Image()
      img.src = row.cover
      await img.decode()
      widths.push(img.naturalWidth)
    }
    const previews = []
    const stale = discover('rankId', '17', 1, 'KW', true, {}, () => previews.push(17)).then(
      () => false,
      () => true
    )
    const latest = await discover('rankId', '93', 1, 'KW', true, {}, () => previews.push(93))
    return {
      previews,
      cancelled: await stale,
      latest: latest.songs.length,
      first: first.length,
      count: before.length,
      covers: covers.length,
      quality: before.filter((t) => t.qualityType).length,
      widths,
      stable:
        same(chart.songs) &&
        same(cached.songs) &&
        cached.songs.every((t, i) => t.cover === chart.songs[i].cover)
    }
  })
  console.log('KW chart', report)
  assert.ok(report.stable && report.first === 1 && report.count && report.quality && report.covers)
  assert.ok(report.widths.length === 3 && report.widths.every((n) => n > 0))
  assert.ok(report.cancelled && report.latest)
  assert.deepEqual(report.previews, [93])
  const results = await page.evaluate(async () => {
    const rows = await window.light.search('晴天', 'KW', 1)
    const sizes = []
    async function width(url) {
      const img = new Image()
      img.src = url
      await img.decode()
      return img.naturalWidth
    }
    for (const row of rows.filter((t) => t.cover).slice(0, 3)) {
      sizes.push([await width(row.cover), await width(row.cover + '?tile'), await width(row.cover + '?large')])
    }
    return sizes
  })
  console.log('KW thumbnail / tile / full (pixels)', results)
  assert.equal(results.length, 3)
  assert.ok(results.every(([a, tile, b]) => a > 0 && tile >= a && b >= a))
  assert.ok(results.some(([a, , b]) => b >= 500 && b > a))
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
