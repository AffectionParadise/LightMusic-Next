// Exercise the Chromium picker and real keyboard focus without contacting music sites.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-focus-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const prefs = (patch) => send({ type: 'settings', patch })
  await prefs({ followOS: false, reduce: true, hotSearch: false, suggest: false, rememberSources: false })
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', () => ({ items: [], songs: [], notes: [] }))
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', (_, id, { source, retry }) => ({
      items: [],
      songs: [{ source: 'NC', title: '示例', artist: '歌手', id: 'NC1', duration: 240, format: 'NC' }],
      responded: 1,
      ended: [source],
      more: false,
      failed: retry ? [] : ['XM'],
      issues: retry ? {} : { XM: 'timeout' }
    }))
  })
  const win = await app.browserWindow(w)
  const more = w.locator('.lookup-more select')
  const ring = (el) =>
    el.evaluate(async (e) => {
      await new Promise(requestAnimationFrame)
      await Promise.allSettled(e.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))
      const css = getComputedStyle(e)
      return {
        outline: css.outlineStyle,
        shadow: css.boxShadow,
        radius: parseFloat(css.borderRadius),
        background: css.backgroundColor,
        opacity: css.opacity
      }
    })
  const checkPicker = async (select, label, surface) => {
    await w.mouse.move(4, 4)
    const idle = await ring(surface)
    // Dismissing with the mouse must not leave a ring on either surface.
    await select.click()
    await w.waitForSelector('select:open')
    await w.mouse.click(4, 150)
    await w.waitForSelector('select:open', { state: 'detached' })
    assert.equal((await ring(label)).outline, 'none')
    assert.equal((await ring(surface)).shadow, 'none')
    await select.click()
    await w.waitForSelector('select:open')
    await w.keyboard.press('Escape')
    await w.waitForSelector('select:open', { state: 'detached' })
    await w.mouse.move(4, 4)
    assert(await select.evaluate((e) => document.activeElement === e))
    assert.deepEqual(await ring(surface), idle, 'Picker retained a fill or focus line after Escape and pointer exit')
    assert.equal((await ring(label)).outline, 'none')
    await w.keyboard.press('Tab')
    await w.keyboard.press('Shift+Tab')
    assert(await select.evaluate((e) => e.matches(':focus-visible')))
    const focus = await ring(surface)
    assert.equal(focus.outline, 'none')
    assert(focus.radius > 0 && focus.shadow.includes('inset'))
    await w.keyboard.press('Tab')
    assert.equal((await ring(surface)).shadow, 'none')
  }
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  for (const [appearanceMode, language, width] of [
    ['dark', 'zh', 920],
    ['light', 'en', 710]
  ]) {
    await prefs({ appearanceMode, language })
    await win.evaluate((win, size) => win.setContentSize(size, 620), width)
    await checkPicker(more, w.locator('.lookup-more'), w.locator('.lookup-more > span'))
    console.log('Search picker', appearanceMode, language, width)
  }
  await prefs({ language: 'zh' })
  await w.emulateMedia({ forcedColors: 'active' })
  await more.focus()
  await w.keyboard.press('Shift+Tab')
  await w.keyboard.press('Tab')
  assert.equal((await ring(w.locator('.lookup-more > span'))).outline, 'solid')
  await w.emulateMedia({ forcedColors: 'none' })
  await more.selectOption('programSearch')
  await w.getByLabel('搜索音源', { exact: true }).selectOption('ALL')
  const field = w.locator('.lookup-field input')
  await field.fill('示例')
  await field.press('Enter')
  const retry = w.locator('.lookup-retry')
  await checkPicker(retry.locator('select'), retry, retry)
  await retry.locator('select').selectOption('XM')
  await retry.waitFor({ state: 'detached' })
  assert(await w.locator('.lookup-count').evaluate((el) => el === document.activeElement))
  assert.equal((await ring(w.locator('.lookup-count'))).outline, 'none')
  console.log('Forced colors and retry focus OK')

  const settings = w.getByRole('button', { name: '设置', exact: true }).first()
  await settings.press('Enter')
  const dialog = w.locator('[role="dialog"][tabindex="-1"]').first()
  await dialog.waitFor()
  assert(await dialog.evaluate((el) => el === document.activeElement))
  assert.equal((await ring(dialog)).outline, 'none')
  await w.keyboard.press('Tab')
  assert(await dialog.evaluate((el) => !!el.querySelector(':focus-visible')))
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert(await settings.evaluate((el) => el === document.activeElement))
  console.log('Dialog focus trap and return OK')

  await win.evaluate((win) => win.setContentSize(1100, 700))
  await w.locator('footer .cover-trigger').click()
  const collection = w.locator('.wall-collection')
  await checkPicker(collection.locator('select'), collection, collection)
  console.log('Cover picker OK')

  const ready = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await ready
  await mini.locator('.mini-strip').waitFor()
  await mini.keyboard.press('Tab')
  await mini.locator('.mini :focus-visible').first().waitFor()
  assert.notEqual((await ring(mini.locator('.mini :focus-visible').first())).outline, 'auto')
  assert.deepEqual(errors, [])
  console.log('Mini keyboard focus OK')
} finally {
  await app.close()
  profile.remove()
}
