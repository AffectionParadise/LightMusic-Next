import '../helpers/test-output.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-preview-scroll-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(6500)
  const win = await app.browserWindow(page)
  await win.evaluate(b => b.setContentSize(1060, 698))
  await page.locator('main').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  const resize = async (zoom) => {
    await win.evaluate((b, factor) => {
      b.setContentSize(1120, 750)
      b.webContents.setZoomFactor(factor)
    }, zoom)
    await page.waitForTimeout(350)
  }
  for (const mode of ['tempera', 'monet', 'tune', 'machi', 'tilt']) {
    const edit = page.locator('[data-edit="' + mode + '"]')
    await edit.click()
    const editor = page.locator('.fx-parameters iframe[data-ready]')
    await editor.waitFor()
    const host = await (await editor.elementHandle()).contentFrame()
    const root = host.locator('.lm-inspector')
    const groups = root.locator('.st-scroll.grid')
    await groups.first().waitFor()
    for (const zoom of [1, 1.25, 1.5, 2]) {
      await resize(zoom)
      for (const grid of await groups.all()) {
        const label = await grid.getAttribute('aria-label')
        const item = grid.locator('button:is([role=radio],[role=checkbox])').first()
        const read = () => grid.evaluate(el => {
          const pane = el.closest('.lm-inspector')
          return { top: pane.scrollTop, end: pane.scrollHeight - pane.clientHeight,
            inner: el.scrollTop, max: el.scrollHeight - el.clientHeight,
            selected: Array.from(el.querySelectorAll('[aria-checked=true]'), n => n.textContent) }
        })
        // 从预览图发出真实滚轮，滚动后重新命中同一张图，避免第二次落到旁边的表单。
        for (const delta of [96, -22]) {
          await item.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
          await item.hover()
          assert.ok(await item.evaluate(el => el.matches(':hover')), label)
          const start = await read()
          const inner = delta > 0 ? start.inner < start.max - 1 : start.inner > 1
          const sign = inner || (delta > 0 ? start.end - start.top : start.top) > 4 ? 1 : -1
          const amount = sign * delta
          await page.mouse.wheel(0, amount)
          await page.waitForTimeout(260)
          const end = await read()
          const prop = inner ? 'inner' : 'top'
          assert.ok((end[prop] - start[prop]) * Math.sign(amount) > 1,
            JSON.stringify({ mode, zoom, label, start, amount, end }))
          assert.deepEqual(end.selected, start.selected)
          console.log('PASS wheel', mode, zoom, label, amount, prop, start[prop], end[prop])
        }
      }
    }
    await resize(1)
    await page.locator('.fx-back').click()
    await edit.waitFor()
  }
  await page.keyboard.press('Escape')
  await page.locator('.style .dialog').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  await page.locator('.pref-side nav [data-page=appearance]').click()
  await page.locator('.type-library').getByText('系统字体', { exact: true }).click()
  const fonts = page.locator('.type-list')
  await fonts.waitFor()
  const position = () => fonts.evaluate(el => ({
    inner: el.scrollTop, max: el.scrollHeight - el.clientHeight, outer: el.closest('.pref-page').scrollTop
  }))
  for (const zoom of [1, 1.25, 1.5, 2]) {
    await resize(zoom)
    await fonts.evaluate(el => {
      el.scrollTop = 0
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    await fonts.hover()
    const start = await position()
    if (start.max > 1) {
      for (const delta of [100, -100, 22, -22]) {
        const before = await position()
        await page.mouse.wheel(0, delta)
        await page.waitForTimeout(260)
        const after = await position()
        assert.ok(Math.abs(after.outer - start.outer) < 1, JSON.stringify({ zoom, before, after }))
        assert.ok((after.inner - before.inner) * Math.sign(delta) > 0)
      }
    }
    // 内层已回到顶部，再向上滚动时应当由设置页接管。
    await page.mouse.wheel(0, -80)
    await page.waitForTimeout(300)
    const end = await position()
    assert.ok(end.outer < start.outer - 1 && end.inner < 1, JSON.stringify({ zoom, start, end }))
    console.log('PASS font wheel', zoom, start, end)
  }
} finally {
  await app.close()
}
