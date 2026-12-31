import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { checkBackgroundMaterials } from '../helpers/background-materials.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-scene-motion-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: {}, lists: [], prefs: {
    autoCheckUpdates: false, hotSearch: false, reduce: false, reduceOverlays: false,
    followSystemMotion: false, language: 'zh', languageSystem: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  const set = patch => w.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-grid nav [data-page=themes]').click()
  await w.locator('.pref-anchors').getByText('背景', { exact: true }).click()
  const scene = value => w.locator('[data-pref=scene] [data-value=' + value + ']')
  const stage = w.locator('.picture-stage')
  const editor = w.locator('.picture-editor')
  await scene('visual').waitFor()
  await w.evaluate(() => {
    window.transitions = []
    const sample = () => {
      for (const name of ['picture-stage', 'picture-editor']) {
        const node = document.querySelector('.' + name)
        if (!node) continue
        const css = getComputedStyle(node)
        const busy = node.getAnimations().some(a => a instanceof CSSTransition)
        if (busy) window.transitions.push([name, node.inert, +css.opacity, node.offsetHeight, node.getAttribute('aria-hidden')])
      }
      requestAnimationFrame(sample)
    }
    sample()
  })
  const reset = () => w.evaluate(() => { window.transitions = [] })
  const idle = async () => {
    await w.evaluate(async () => {
      const frame = () => new Promise(done => requestAnimationFrame(done))
      await frame()
      const elements = [...document.querySelectorAll('.picture-stage, .picture-editor')]
      await Promise.allSettled(elements.flatMap(el => el.getAnimations().map(a => a.finished)))
      await frame()
    })
    return w.evaluate(() => window.transitions)
  }
  const sample = async (name, action, inert) => {
    await reset()
    await action()
    const frames = (await idle()).filter(([key]) => key === name)
    assert(frames.some(([, closing, alpha, height, hidden]) =>
      closing === inert && hidden === String(inert) && alpha > 0 && alpha < 1 && height > 0), JSON.stringify(frames))
    assert(new Set(frames.map(row => row[3])).size > 1)
    console.log('PASS', name, inert ? 'exit' : 'enter', frames.length)
  }
  await idle()
  await sample('picture-stage', () => scene('visual').click(), false)
  await sample('picture-stage', () => scene('home').click(), true)
  await stage.waitFor({ state: 'detached' })
  await scene('visual').click()
  await idle()
  const choice = value => stage.locator('[data-value=' + value + ']')
  await sample('picture-editor', () => choice('common').click(), true)
  await editor.waitFor({ state: 'detached' })
  assert.equal(await w.locator('.backdrop-settings').count(), 1)
  await sample('picture-editor', () => choice('common').press('Home'), false)
  await editor.locator('.picture-preview').waitFor()
  assert.equal(await choice('host').getAttribute('aria-pressed'), 'true')
  // 收起尚未结束时用键盘反向，原选择器应立即复用，不能产生两份焦点或表单。
  await scene('visual').press('Home')
  await scene('home').press('ArrowRight')
  await scene('player').press('ArrowRight')
  await idle()
  assert.equal(await stage.count(), 1)
  assert.equal(await stage.getAttribute('aria-hidden'), 'false')
  assert.equal(await w.locator('.picture-preview').count(), 1)
  assert.equal(await scene('visual').evaluate(el => document.activeElement === el), true)
  console.log('PASS scene reversal and keyboard focus')
  // 窄窗下英文选项需要换行，展开后不能被动画容器裁掉。
  const win = await app.browserWindow(w)
  // 预留 690 × 490 的最小内容尺寸，避免窗口自适应把 150% 降回较小倍率。
  await win.evaluate(b => b.setContentSize(1040, 750))
  await set({ language: 'en', uiZoomEnabled: true, uiZoomStep: 150 })
  await choice('host').getByText('LightMusic', { exact: true }).waitFor()
  await w.waitForFunction(() => innerWidth >= 690 && innerWidth < 700)
  await idle()
  const clipped = await stage.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    const buttons = [...el.querySelectorAll('[data-value]')]
    if (!buttons.length) throw new Error('找不到舞台背景选项')
    return buttons.filter(button => {
      const box = button.getBoundingClientRect()
      return box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
        button.scrollHeight > button.clientHeight + 1 || button.scrollWidth > button.clientWidth + 1
    }).map(node => node.textContent)
  })
  assert.deepEqual(clipped, [])
  console.log('PASS English stage at 150%')
  await win.evaluate(b => b.setContentSize(1120, 805))
  await set({ language: 'zh', uiZoomEnabled: false })
  await w.waitForFunction(() => innerWidth > 1000)
  for (const patch of [{ reduceOverlays: true }, { reduceOverlays: false, reduce: true }, { reduce: false }]) {
    await set(patch)
    if (!patch.reduce && !patch.reduceOverlays) await w.emulateMedia({ reducedMotion: 'reduce' })
    await reset()
    await scene('home').click()
    await stage.waitFor({ state: 'detached' })
    await scene('visual').click()
    await stage.waitFor()
    assert.deepEqual(await idle(), [])
  }
  console.log('PASS reduced overlay, app and system motion')
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.locator('.pref-grid nav [data-page=appearance]').click()
  await w.locator('.pref-page[data-page=appearance][data-ready]').waitFor()
  const row = w.locator('[data-pref=wallSuite]')
  const layout = row.locator('select')
  await row.scrollIntoViewIfNeeded()
  await idle()
  const before = await row.boundingBox()
  await layout.selectOption('radio')
  await w.locator('[data-pref=wallRadioHide]').waitFor()
  await w.locator('[data-pref=wallCard]').waitFor({ state: 'detached' })
  const after = await row.boundingBox()
  assert(Math.abs(after.y - before.y) <= 1, JSON.stringify({ before, after }))
  await layout.selectOption('grid')
  await w.locator('[data-pref=wallRadioHide]').waitFor({ state: 'detached' })
  assert(Math.abs((await row.boundingBox()).y - before.y) <= 1)
  console.log('PASS stable cover layout selector')
  const option = key => w.locator('[data-pref="' + key + '"]')
  const prefs = () => w.evaluate(async () => (await window.light.initial()).prefs)
  await set({ wallLook: 'partial', wallWindows: 5, wallClear: false, wallStyle: 'hatch',
    wallLyrics: true, wallBlur: true, wallTint: 'custom', wallTintAmount: 43 })
  await layout.selectOption('bravais')
  const look = option('wallLook').locator('select')
  await option('wallWindows').waitFor()
  await look.selectOption('solid')
  await option('wallWindows').waitFor({ state: 'detached' })
  await look.selectOption('partial')
  assert.equal(await option('wallWindows').locator('input[type=range]').inputValue(), '5')
  for (const [parent, child] of [['wallClear', 'wallStyle'], ['wallLyrics', 'wallBlur']]) {
    const toggle = option(parent).locator('input[type=checkbox]')
    await option(child).waitFor()
    await toggle.click()
    await option(child).waitFor({ state: 'detached' })
    await toggle.click()
    await option(child).waitFor()
  }
  assert.equal((await prefs()).wallStyle, 'hatch')
  assert.equal((await prefs()).wallBlur, true)
  for (const suite of ['poster', 'radio']) {
    await layout.selectOption(suite)
    const tint = option('wallTint').locator('select')
    await tint.selectOption('none')
    await option('wallTintAmount').waitFor({ state: 'detached' })
    await option('wallColor').waitFor({ state: 'detached' })
    await tint.selectOption('custom')
    await option('wallColor').waitFor()
    assert.equal(await option('wallTintAmount').locator('input[type=range]').inputValue(), '43')
  }
  await layout.selectOption('grid')
  console.log('PASS conditional cover settings and retained values across all four layouts')
  await w.locator('.pref-grid nav [data-page=mini]').click()
  await w.locator('.pref-page[data-page=mini][data-ready]').waitFor()
  const remember = w.locator('[data-pref=islandRemember] input')
  const prompt = w.locator('[aria-labelledby=island-forget]')
  assert(await remember.isChecked())
  await remember.click()
  await prompt.waitFor()
  assert(await prompt.getByText('取消', { exact: true }).evaluate(el => document.activeElement === el))
  await w.keyboard.press('Escape')
  await prompt.waitFor({ state: 'detached' })
  assert(await remember.isChecked())
  assert(await remember.evaluate(el => document.activeElement === el))
  console.log('PASS cancel restores focus without clearing position')
  await checkBackgroundMaterials({ w, win, set })
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
