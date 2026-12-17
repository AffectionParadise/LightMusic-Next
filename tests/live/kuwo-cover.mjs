import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lightmusic-art-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  await page.waitForSelector('main')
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
      sizes.push([await width(row.cover), await width(row.cover + '?large')])
    }
    return sizes
  })
  console.log('KW thumbnail / full (pixels)', results)
  assert.equal(results.length, 3)
  assert.ok(results.every(([a, b]) => a > 0 && b >= a) && results.some(([a, b]) => b >= 500 && b > a))
} finally {
  await app.close()
}
