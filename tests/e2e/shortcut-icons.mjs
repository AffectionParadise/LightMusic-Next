import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const folder = mkdtempDisposableSync(join(tmpdir(), 'lm-shortcut-labels-'))
const profile = folder.path
const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/icon-interactions')
mkdirSync(out, { recursive: true })
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})

const results = []
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  await w.evaluate(() => window.light.send({
    type: 'settings', patch: { reduce: true, hotSearch: false, autoCheckUpdates: false }
  }))
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-side [data-page=shortcuts]').click()
  const entries = w.locator('.shortcut-entry[data-binding]')
  await entries.first().waitFor()
  const ids = await entries.evaluateAll((els) => els.map((el) => el.dataset.binding))
  assert.ok(ids.length > 0)
  assert.equal(new Set(ids).size, ids.length)
  for (const width of [1040, 690]) {
    await app.evaluate(({ BrowserWindow }, width) => {
      const main = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
      main.setContentSize(width, 615)
      main.webContents.setZoomFactor(width === 690 ? 1.25 : 1)
    }, width)
    await w.waitForFunction((narrow) => (window.innerWidth < 700) === narrow, width === 690)
    await w.evaluate(() => document.fonts.ready)
    for (const id of ids) {
      const point = await w.evaluate(async (id) => {
        const entry = document.querySelector('.shortcut-entry[data-binding="' + id + '"]')
        entry.scrollIntoView({ behavior: 'instant', block: 'center' })
        // Rows use content-visibility:auto. Wait for the real label to replace the estimate.
        await new Promise(requestAnimationFrame)
        const field = entry.querySelector('.shortcut-field')
        const glyph = field.querySelector('[data-icon]')
        const r = field.getBoundingClientRect()
        const g = glyph.getBoundingClientRect()
        const x = g.x + g.width / 2
        const y = g.y + g.height / 2
        const style = getComputedStyle(glyph)
        return {
          id, key: glyph.dataset.icon, x, y,
          label: field.querySelector('span').textContent,
          width: Math.round(r.width), height: Math.round(r.height), size: Math.round(g.width),
          inset: Math.min(g.left - r.left, r.right - g.right, g.top - r.top, r.bottom - g.bottom),
          hit: field.contains(document.elementFromPoint(x, y)),
          visible: style.maskImage !== 'none' && style.visibility === 'visible' && +style.opacity > 0,
          overflow: entry.scrollWidth > entry.clientWidth + 1
        }
      }, id)
      assert.ok(point.visible && point.hit && point.size >= 15 && point.inset >= 4.99 && !point.overflow, JSON.stringify(point))
      await w.mouse.move(point.x, point.y)
      const hover = await w.evaluate(({ x, y }) =>
        !!document.elementFromPoint(x, y)?.closest('.shortcut-field:hover'), point)
      assert.ok(hover, 'Hover missed ' + id)
      await w.mouse.down()
      await w.mouse.up()
      const focused = await w.evaluate(() => document.activeElement?.matches('input.hotkey')
        ? document.activeElement.closest('[data-binding]')?.dataset.binding : undefined)
      assert.equal(focused, id, 'Wrong shortcut received focus after clicking ' + id)
      results.push({ ...point, viewport: width, hover, focused })
    }
    console.log('PASS', ids.length, 'shortcut label icons at width', width)
  }
} finally {
  writeFileSync(join(out, 'shortcut-hits.json'), JSON.stringify(results))
  await app.close()
  folder.remove()
}
