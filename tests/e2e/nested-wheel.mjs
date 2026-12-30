import '../helpers/test-output.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-nested-wheel-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND'], env })
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(6500)
  const win = await app.browserWindow(page)
  await win.evaluate(b => b.setContentSize(1060, 698))
  await page.locator('main').waitFor()
  await page.keyboard.press('Escape')

  const settings = () => page.evaluate(async () => {
    const { volume, wheelStep, cacheLimit, playQuality, offset } = (await window.light.initial()).prefs
    return { volume, wheelStep, cacheLimit, playQuality, offset }
  })
  const original = await settings()
  const y = (area) => area.evaluate(el => el.scrollTop)
  const center = async (control) => {
    await control.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await control.hover()
    await page.waitForTimeout(170)
    assert.ok(await control.evaluate(el => el.matches(':hover')), String(control))
  }
  const roll = async (...deltas) => {
    for (const delta of deltas) await page.mouse.wheel(0, delta)
    await page.waitForTimeout(380)
  }
  const assertFocused = async (field, value) => {
    assert.equal(await field.inputValue(), value)
    assert.ok(await field.evaluate(el => el === document.activeElement), String(field))
    assert.deepEqual(await settings(), original)
  }
  const testField = async (name, field, area, distance) => {
    const value = await field.inputValue()
    for (const delta of [-100, 100, -22, 22]) {
      await center(field)
      const start = await y(area)
      const limit = await area.evaluate(el => el.scrollHeight - el.clientHeight)
      await roll(delta)
      const actual = await y(area) - start
      const intended = Math.abs(delta) > 40 ? Math.sign(delta) * distance : delta
      const expected = Math.min(limit, Math.max(0, start + intended)) - start
      assert.ok(Math.abs(actual - expected) <= 1, JSON.stringify({ name, delta, start, actual, expected }))
      await assertFocused(field, value)
    }
    console.log('PASS', name, 'focus, draft, coarse and fine deltas', value)
  }

  const volume = page.locator('.volume:visible').first()
  await volume.hover()
  await volume.locator('.exact-readout').click()
  const entry = volume.locator('.exact-editor input')
  await entry.fill('101')
  await entry.hover()
  await roll(-100, -100, 100, 18, -18)
  await assertFocused(entry, '101')
  await entry.press('Escape')
  await volume.locator('input[type=range]').hover()
  await page.mouse.wheel(85, -12)
  await page.keyboard.down('Shift')
  await roll(-100)
  await page.keyboard.up('Shift')
  assert.deepEqual(await settings(), original)
  await roll(-100)
  assert.ok((await settings()).volume > original.volume)
  await roll(100)
  assert.deepEqual(await settings(), original)
  console.log('PASS volume editing, horizontal input, Shift and normal volume steps')

  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  const pane = page.locator('.pref-page')
  const open = async (tab) => {
    await page.locator('.pref-side nav [data-page=' + tab + ']').click()
    await page.locator('.pref-page[data-page=' + tab + ']').waitFor()
    await page.waitForTimeout(330)
  }
  await open('appearance')
  const step = pane.locator('[data-pref=wheelStep]')
  const slider = step.locator('input[type=range]')
  await slider.focus()
  await testField('slider', slider, pane, original.wheelStep)
  await center(step.locator('.exact-readout'))
  await step.locator('.exact-readout').click()
  const field = step.locator('.exact-editor input')
  await testField('step editor', field, pane, original.wheelStep)
  await field.press('Escape')

  await open('storage')
  const cache = pane.locator('[data-pref=cacheLimit] input[type=number]')
  await center(cache)
  await cache.click()
  await testField('cache editor', cache, pane, original.wheelStep)
  await cache.press('ArrowUp')
  assert.ok(Number(await cache.inputValue()) > original.cacheLimit)
  await cache.press('ArrowDown')
  await page.waitForTimeout(260)
  await assertFocused(cache, String(original.cacheLimit))

  await open('playback')
  const select = pane.locator('[data-pref=playQuality] select')
  await select.focus()
  await testField('closed picker', select, pane, original.wheelStep)
  await center(select)
  await select.click()
  const picker = pane.locator('select:open')
  await picker.waitFor()
  await picker.locator('option').nth(1).hover()
  const top = await y(pane)
  await roll(110, 110, -110, -110)
  assert.ok(Math.abs(await y(pane) - top) < 1, '下拉框滚动时底层页面移动')
  await picker.press('Escape')
  await assertFocused(select, String(original.playQuality))
  console.log('PASS open picker scroll isolation and cancellation')

  const rail = page.locator('.pref-anchors')
  const position = () => rail.evaluate(el => ({
    x: el.scrollLeft, end: el.scrollWidth - el.clientWidth,
    y: document.getElementById(el.dataset.wheelPage).scrollTop
  }))
  const resize = async (zoom) => {
    await win.evaluate((b, scale) => b.webContents.setZoomFactor(scale), zoom)
    await page.waitForTimeout(350)
  }
  for (const zoom of [1, 1.25, 1.5, 2]) {
    await resize(zoom)
    await pane.evaluate(el => { el.scrollTop = 0 })
    await rail.evaluate(el => { el.scrollLeft = 0 })
    await rail.hover()
    const start = await position()
    await roll(100)
    const after = await position()
    if (start.end > 1) {
      assert.ok(after.x > start.x && after.y === start.y, JSON.stringify({ zoom, start, after }))
      await roll(-100)
      const back = await position()
      assert.ok(back.x < after.x && back.y === start.y)
      await rail.evaluate(el => { el.scrollLeft = el.scrollWidth })
      await roll(100)
    }
    const next = await position()
    assert.ok(next.y > start.y, JSON.stringify({ zoom, start, after, next }))
    assert.deepEqual(await settings(), original)
    console.log('PASS section rail', zoom, start, after, next)
  }
  await resize(1)
  await open('appearance')
  await page.locator('.type-library').getByText('系统字体', { exact: true }).click()
  const fonts = pane.locator('.type-list')
  await fonts.waitFor()
  for (const zoom of [1, 1.25, 1.5, 2]) {
    await resize(zoom)
    await fonts.evaluate(el => { el.scrollTop = el.scrollHeight })
    await center(fonts)
    const end = await y(fonts)
    const outer = await y(pane)
    await roll(100)
    const moved = await y(pane)
    assert.ok(Math.abs(moved - outer - original.wheelStep) < 1 && Math.abs(await y(fonts) - end) < 1,
      JSON.stringify({ zoom, end, outer, moved }))
    if (end > 300) {
      await center(fonts)
      const start = await y(pane)
      await roll(-76, -76, -76, 60, -60)
      assert.ok(await y(fonts) < end - 100)
      assert.ok(Math.abs(await y(pane) - start) < 1)
    }
    console.log('PASS font list bottom and reversal', zoom, end, outer, moved)
  }
  await resize(1)
  await page.getByRole('button', { name: '完成', exact: true }).last().click()
  await page.locator('.settings').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  await page.locator('[data-edit=tempera]').click()
  const editor = page.locator('.fx-parameters iframe[data-ready]')
  await editor.waitFor()
  const frame = await (await editor.elementHandle()).contentFrame()
  const root = frame.locator('.lm-inspector')
  const controls = root.locator('.exact-readout')
  const btn = controls.nth(Math.floor(await controls.count() / 2))
  await center(btn)
  await btn.click()
  await testField('embedded editor', root.locator('.exact-editor input'), root, 100)
} finally {
  await app.close()
}
