import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'
import { testTooltipMotion } from './tooltip-motion.mjs'
import { testDisplays } from './tooltip-displays.mjs'

// No network requests or changes to the live profile.
const profile = mkdtempSync(join(tmpdir(), 'LightMusic-hints-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: process.env.LIGHTMUSIC_TEST_WINDOWS || 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const active = w.locator('.control-hint:popover-open')
  const closed = () => active.waitFor({ state: 'detached' })
  const visible = async (text) => {
    await active.filter({ hasText: text }).waitFor()
    assert.equal(await active.count(), 1)
    assert(
      await active.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return (
          r.left >= 0 &&
          r.top >= 0 &&
          r.right <= innerWidth &&
          r.bottom <= innerHeight &&
          e.scrollWidth <= e.clientWidth + 1
        )
      }),
      'tooltip outside the viewport'
    )
  }
  const menu = w.locator('header button[data-tip="主菜单"]')
  await menu.hover()
  await visible('主菜单')
  assert.equal(await active.getAttribute('data-side'), 'bottom')
  const queue = w.locator('footer .queue-trigger')
  await queue.hover()
  await visible('播放队列')
  assert.equal(await active.getAttribute('data-side'), 'top')
  assert.equal(await active.locator('b').innerText(), '0')
  await menu.click()
  const choice = w.locator('.popup-menu button:visible').first()
  await choice.hover()
  await w.waitForTimeout(500)
  await closed()
  await w.keyboard.press('Escape')
  await w.locator('.popup-menu').first().waitFor({ state: 'hidden' })
  assert.equal(await w.locator('main [title], main svg title').count(), 0)
  console.log('PASS toolbar, queue, menu suppression and native title migration')

  // Display positioning and fullscreen transitions have their own desktop suite.
  if (!process.argv.includes('--controls-only')) {
    await testTooltipMotion(app, w)
    await testDisplays(app, w)
  }

  // Exercise geometry and live updates using actual pointer and keyboard
  // events in the application, independent of changing catalogue metadata.
  await w.evaluate(() => {
    const host = document.createElement('div')
    host.id = 'tip-test'
    host.style.cssText =
      'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;gap:16px;-webkit-app-region:no-drag'
    host.innerHTML =
      '<button id="tip-first" data-tip="短提示">A</button><button id="tip-second" style="position:fixed;right:0;bottom:0" aria-describedby="tip-existing" data-tip="Long description">B</button><span id="tip-existing">Existing</span><svg width="80" height="40"><g data-tip="EQ 125 Hz"><rect width="80" height="40"/></g></svg>'
    document.querySelector('main').append(host)
  })
  const first = w.locator('#tip-first'),
    second = w.locator('#tip-second')
  await first.hover()
  await w.waitForTimeout(80)
  await closed()
  await visible('短提示')
  await second.hover()
  await visible('Long description')
  const id = await active.getAttribute('id')
  assert.equal(await second.getAttribute('aria-describedby'), 'tip-existing ' + id)
  const text = 'filename_<strong>text</strong>_' + 'a'.repeat(108)
  await second.evaluate((b, v) => {
    b.dataset.tip = v
  }, text)
  await visible(text)
  assert.equal(await active.locator('strong').count(), 0)
  await w.keyboard.press('Escape')
  await closed()
  assert.equal(await second.getAttribute('aria-describedby'), 'tip-existing')
  await first.focus()
  await w.keyboard.press('Tab')
  await visible(text)
  await w.keyboard.press('Escape')
  await closed()
  assert(await second.evaluate((el) => el === document.activeElement))
  await w.locator('#tip-test rect').hover()
  await visible('EQ 125 Hz')
  await w.locator('#tip-test svg').evaluate((el) => el.remove())
  await closed()
  await first.hover()
  await first.evaluate((el) => el.remove())
  await w.waitForTimeout(480)
  await closed()
  const imported = await w.evaluateHandle(() => {
    const button = document.createElement('button')
    button.title = 'Imported control'
    button.style.cssText = 'position:fixed;inset:30% auto auto 30%;width:55px;height:38px'
    document.querySelector('#tip-test').append(button)
    return button
  })
  await imported.hover()
  await visible('Imported control')
  assert.equal(await imported.getAttribute('title'), null)
  assert.equal(await imported.getAttribute('aria-label'), 'Imported control')
  await imported.evaluate(el=>{el.title='Reused control'})
  await visible('Reused control')
  assert.equal(await imported.getAttribute('aria-label'), 'Reused control')
  await second.focus()
  await w.keyboard.press('Tab')
  assert.equal(await imported.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle), 'solid')
  await checkControls(w, 'toolbar and keyboard focus')

  await w.locator('#tip-test').evaluate((host) => {
    host.insertAdjacentHTML('beforeend',
      '<button id="late-hint">Late</button>' +
      '<button id="icon-hint"><svg width="36" height="36"><title>Audio output</title><rect width="36" height="36"/></svg></button>' +
      '<div role="menu"><button data-tip="Suppressed" role="menuitem">Item</button></div>' +
      '<form lang="en"><input type="email" required /><input required /><textarea></textarea></form>')
  })
  const late = w.locator('#late-hint')
  await late.hover()
  await late.evaluate((el) => { el.title = 'Delayed help' })
  await visible('Delayed help')
  assert.equal(await late.getAttribute('title'), null)
  const icon = w.locator('#icon-hint')
  await icon.hover()
  await visible('Audio output')
  assert.equal(await icon.getAttribute('aria-label'), 'Audio output')
  assert.equal(await icon.locator('svg title').textContent(), '')
  await icon.locator('svg title').evaluate((title) => { title.textContent = 'Headphones' })
  await visible('Headphones')
  assert.equal(await icon.getAttribute('aria-label'), 'Headphones')
  await w.locator('#tip-test [role="menuitem"]').hover()
  await w.waitForTimeout(500)
  await closed()
  const email = w.locator('#tip-test input[type=email]')
  await email.evaluate((field) => {
    field.value = 'private'
    field.form.requestSubmit()
  })
  await visible('Enter a valid email address.')
  assert.ok(await email.evaluate((field) => field === document.activeElement))
  await email.fill('valid@example.org')
  await closed()
  await checkControls(w, 'dynamic and embedded controls')
  console.log('PASS late title, SVG label, embedded menu and first invalid field')
  await w.locator('#tip-test').evaluate((el) => el.remove())
  console.log('PASS keyboard, existing ARIA descriptions, SVG, long text, recycling and Escape')

  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day', reduce: true } })
  )
  await w.locator('main.light.reduce').waitFor()
  const label = process.platform === 'darwin' ? 'Main menu' : 'Close'
  await w.locator('header button[data-tip="' + label + '"]').hover()
  await visible(label)
  assert(await active.evaluate((e) => e.getAnimations().length === 0))
  assert.deepEqual(errors, [])
  console.log('PASS light theme, English and reduced motion')

  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'zh', theme: 'default' } })
  )
  await w.locator('main.dark').waitFor()
  await w.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.locator('[data-edit="monet"]').click()
  const inspector = w.frameLocator('.fx-parameters iframe')
  const parameter = inspector.locator('.lm-inspector [data-tip]:visible').first()
  await parameter.hover()
  const localHint = inspector.locator('.control-hint:popover-open')
  await localHint.waitFor()
  assert.equal(await localHint.textContent(), await parameter.getAttribute('data-tip'))
  await closed()
  assert.equal(await inspector.locator('[title],svg title').count(), 0)
  const switchButton = inspector.locator('[role="switch"][aria-labelledby]').first()
  await switchButton.hover()
  const name = await switchButton.evaluate(
    (el) => document.getElementById(el.getAttribute('aria-labelledby')).textContent
  )
  await localHint.filter({ hasText: name }).waitFor()
  if (process.platform === 'win32') {
    const win = await app.browserWindow(w)
    const bounds = await win.evaluate((b) => b.getBounds())
    const left = await app.evaluate(({ screen }) =>
      Math.min(...screen.getAllDisplays().map((d) => d.bounds.x))
    )
    const panel = await w.locator('.fx-parameters iframe').boundingBox()
    const cut = Math.round(panel.x + panel.width / 4)
    try {
      await win.evaluate((b, x) => b.setPosition(x, b.getBounds().y), left - cut)
      const html = inspector.locator('html')
      await inspector
        .locator('html[data-hint-regions]:not([data-hint-regions=""])')
        .waitFor({ state: 'attached' })
      const regions = JSON.parse(await html.getAttribute('data-hint-regions'))
      assert.ok(Math.abs(regions[0][0] - 0.25) < 0.04, 'frame origin was not projected into the inspector')
      await localHint.waitFor({ state: 'detached' })
      await w.mouse.move(20, 32)
      await switchButton.hover()
      await localHint.waitFor()
      assert(
        await localHint.evaluate(
          (el, x) => el.getBoundingClientRect().left >= x * innerWidth,
          regions[0][0]
        )
      )
    } finally {
      await win.evaluate((b, r) => b.setBounds(r), bounds)
    }
    await inspector.locator('html[data-hint-regions=""]').waitFor({ state: 'attached' })
    console.log('PASS Folia clipping across parent and sandboxed frame')
  }
  const opacity = inspector.locator('.lm-common .exact-readout').first()
  await opacity.click()
  const draft = inspector.locator('.lm-common .exact-editor input')
  await draft.fill('101')
  await localHint.filter({ hasText: '请输入不大于 100 的数值。' }).waitFor()
  assert.ok(await draft.evaluate((el) => el.form.noValidate && el.validity.rangeOverflow))
  await closed()
  await draft.press('Escape')
  await draft.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('PASS Folia parameter hint in its own document')
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
