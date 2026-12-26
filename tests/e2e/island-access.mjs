import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { checkSurface } from './dialog-surfaces.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-island-access-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const dir = resolve('.scratch/runs/island-access')
mkdirSync(dir, { recursive: true })
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    prefs: { language: 'zh', autoCheckUpdates: false, onlineLyrics: false }
  })
)
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-renderer-accessibility']
})
const errors = []
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const open = async (fn, selector) => {
    const ready = app.waitForEvent('window', { timeout: 6000 })
    await fn()
    const page = await ready
    page.setDefaultTimeout(5000)
    page.on('pageerror', (err) => errors.push(err.message))
    await page.locator(selector).waitFor()
    await checkControls(page, selector)
    return page
  }
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const s = await open(() => send({ type: 'island' }), '.island-expand')
  const center = s.locator('.island-expand')
  const snapshot = () =>
    s.evaluate(
      () =>
        new Promise((resolve) => {
          const unwatch = window.light.watch(
            (data) => {
              unwatch()
              resolve(data)
            },
            () => {},
            () => {}
          )
        })
    )
  const counts = () =>
    app.evaluate(({ screen, powerMonitor }) => [
      screen.listenerCount('display-added'),
      screen.listenerCount('display-removed'),
      screen.listenerCount('display-metrics-changed'),
      powerMonitor.listenerCount('suspend'),
      powerMonitor.listenerCount('lock-screen')
    ])
  const opened = await counts()
  const capture = async (page, label) => {
    await sleep(230)
    const dimensions = await page.locator('.island-position-menu').evaluateAll((menus) =>
      menus.map((menu) => {
        const cells = [...menu.querySelectorAll('.island-grid button')]
        const heights = cells.map((b) => b.getBoundingClientRect().height)
        const clipped = [...menu.querySelectorAll('button > span, .menu-heading')].some(
          (el) => el.scrollWidth > el.clientWidth + 1
        )
        return {
          equal: Math.max(...heights) - Math.min(...heights) < 1 && Math.min(...heights) >= 28,
          clipped,
          overflow: menu.scrollHeight > menu.clientHeight + 1 || menu.scrollWidth > menu.clientWidth + 1
        }
      })
    )
    if (dimensions.length)
      assert.deepEqual(dimensions, [{ equal: true, clipped: false, overflow: false }], label)
    const issues = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'main, .island-tools, .island-grip, .island-expand, .island-action, .island-feedback button'
        )
      ].flatMap((el) => {
        const b = el.getBoundingClientRect()
        if (!b.width) return []
        if (
          b.left < -1 ||
          b.right > innerWidth + 1 ||
          b.top < -1 ||
          b.bottom > innerHeight + 1 ||
          (el.matches('.island-grip') && (b.width < 64 || b.height < 28))
        )
          return [[el.className, b.toJSON()]]
        return []
      })
    )
    assert.deepEqual(issues, [], label)
    const hiddenIcons = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.island-grid button[aria-checked=true] .control-icon,.island-tools button:not([data-action=dock]) .control-icon'
        )
      ]
        .filter((el) => !el.getBoundingClientRect().width)
        .map((el) => el.dataset.icon)
    )
    assert.deepEqual(hiddenIcons, [])
    await page.screenshot({ path: join(dir, label + '.png') })
  }
  await capture(s, 'strip')
  await center.focus()
  const m = await open(() => s.keyboard.press('Shift+F10'), '.island-position-menu')
  assert.equal(await m.getByRole('menuitemradio').count(), 9)
  await m.locator('button:focus', { hasText: '移动播放条' }).waitFor()
  await capture(m, 'positions')
  const here = m.locator('.island-grid [aria-checked=true]')
  const original = await here.getAttribute('aria-label')
  const start = await (await app.browserWindow(s)).evaluate((w) => w.getBounds())
  await m.keyboard.press('ArrowDown')
  await m.keyboard.press('ArrowRight')
  await m.keyboard.press('ArrowDown')
  await m.locator('.island-grid button[aria-label=居中]:focus').waitFor()
  await m.locator('.menu-heading [data-preview]').waitFor()
  await m.keyboard.press('ArrowLeft')
  await m.locator('.island-grid button[aria-label=左侧居中]:focus').waitFor()
  await m.locator('.island-grid button').last().hover()
  await m.locator('.menu-heading [data-preview]', { hasText: '右下' }).waitFor()
  assert.equal(await here.getAttribute('aria-label'), original)
  assert.deepEqual(await (await app.browserWindow(s)).evaluate((w) => w.getBounds()), start)
  await m.keyboard.press('Home')
  await m.locator('button:focus', { hasText: '移动播放条' }).waitFor()
  // Windows may report VK_PROCESSKEY without isComposing on a boundary keystroke.
  const consumed = await m.evaluate(() => {
    const first = document.activeElement
    return ['ArrowDown', 'PageDown', 'Home', 'Tab', 'Escape'].filter((key) => {
      const event = new KeyboardEvent('keydown', { key, keyCode: 229, bubbles: true, cancelable: true })
      first.dispatchEvent(event)
      return event.defaultPrevented || document.activeElement !== first
    })
  })
  assert.deepEqual(consumed, [], 'the IME owns VK_PROCESSKEY while the position menu has focus')
  await Promise.all([m.waitForEvent('close'), m.keyboard.down('Enter')])
  await s.keyboard.up('Enter')
  await s.locator('main[data-moving]').waitFor()
  const before = await (await app.browserWindow(s)).evaluate((w) => w.getBounds())
  for (const key of ['ArrowDown', 'Enter', 'Escape', 'Tab'])
    await s.evaluate(
      (key) =>
        document.activeElement.dispatchEvent(
          new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true, cancelable: true })
        ),
      key
    )
  await s.locator('main[data-moving]').waitFor()
  const intercepted = await s.evaluate(() => {
    const editor = document.createElement('div')
    editor.contentEditable = 'plaintext-only'
    document.body.append(editor)
    editor.focus()
    const result = ['ArrowRight', 'Enter', 'Escape'].filter(
      (key) => !editor.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    )
    editor.remove()
    return result
  })
  assert.deepEqual(intercepted, [], 'a plain text editable keeps its keys during movement')
  await center.focus()
  await s.keyboard.press('ArrowUp')
  await s.keyboard.press('Tab')
  await s.locator('main:not([data-moving])').waitFor()
  assert.deepEqual(await (await app.browserWindow(s)).evaluate((w) => w.getBounds()), before)
  // A transient editable test surface drives an actual Chromium composition;
  // no system input method settings or global keystrokes are touched.
  await s.evaluate(() => {
    const el = document.createElement('input')
    el.id = 'compose'
    el.addEventListener('compositionstart', () => (el.dataset.started = 'yes'))
    document.body.append(el)
    el.focus()
  })
  const cdp = await s.context().newCDPSession(s)
  await cdp.send('Input.imeSetComposition', { text: '拼音', selectionStart: 2, selectionEnd: 2 })
  await s.locator('#compose[data-started=yes]').waitFor({ state: 'attached' })
  await s.keyboard.press('Shift+F10')
  await s.keyboard.press('Escape')
  await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 })
  await cdp.detach()
  await s.evaluate(() => document.querySelector('#compose').remove())
  await sleep(200)
  assert.equal(app.windows().filter((pg) => pg.url().endsWith('#island-menu')).length, 0)
  console.log('PASS I13 composing, editable guard, Tab rollback, named preset grid')
  const card = await open(() => center.click(), '[data-mode=wide]')
  await capture(card, 'wide')
  const menu = await open(() => card.locator('[data-action=position]').click(), '.island-position-menu')
  await checkSurface(menu, '.island-position-menu')
  await capture(menu, 'menu-card')
  assert.equal(await menu.locator('.menu-highlight').evaluate((el) => getComputedStyle(el).opacity), '0')
  await menu.keyboard.press('ArrowRight')
  await menu.locator('button:focus', { hasText: '移动卡片' }).waitFor()
  await menu.keyboard.press('ArrowDown')
  await menu.locator('.island-grid button[aria-label=右上]:focus').waitFor()
  await capture(menu, 'menu-preview')
  // Replay the palette-only state used when the OS supplies the window material.
  const plain = {
    ...(await snapshot()),
    dialog: undefined,
    menuColors: { base: '#f4f2ef', fg: '#202124', accent: '#624188' }
  }
  await (await app.browserWindow(menu)).evaluate((w, data) => w.webContents.send('island-state', data), plain)
  await menu.locator('main.light .island-position-menu').waitFor()
  await menu.waitForFunction(() => !document.documentElement.style.getPropertyValue('--dialog-art'))
  assert.equal(await menu.locator('main').evaluate((el) => el.style.getPropertyValue('--accent')), '#624188')
  await capture(menu, 'menu-plain')
  await Promise.all([menu.waitForEvent('close'), menu.keyboard.down('Escape')])
  await card.keyboard.up('Escape')
  const trigger = card.locator('[data-action=position]')
  const windowCount = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  const baseline = await windowCount()
  for (const blur of [false, true]) {
    const again = await open(() => trigger.click(), '.island-position-menu')
    await card.locator('[data-action=position][aria-expanded=true]').waitFor()
    if (!blur) {
      const lock = again.getByRole('menuitemcheckbox', { name: '锁定位置' })
      await lock.click()
      await again.locator('.menu-heading', { hasText: '已锁定' }).waitFor()
      await capture(again, 'menu-locked')
      const tint = () => lock.evaluate((el) => getComputedStyle(el).backgroundColor)
      const active = await tint()
      await again.mouse.move(2, 2)
      await sleep(220)
      assert.equal(await tint(), active, 'hover preserves the selected row tint')
      await lock.click()
      await again.locator('.island-grid button:enabled').first().waitFor()
    }
    const closed = again.waitForEvent('close')
    await trigger.hover()
    await card.mouse.down()
    // Native focus may leave the flyout before the button receives its click.
    if (blur) await (await app.browserWindow(again)).evaluate((w) => w.emit('blur'))
    await card.mouse.up()
    await closed
    await card.locator('[data-action=position][aria-expanded=false]').waitFor()
    assert.equal(await windowCount(), baseline)
  }
  console.log('PASS ellipsis toggles the same menu, including blur between press and release')
  const source = card.locator('.island-source span')
  if (await source.count()) {
    assert.equal(await source.innerText(), 'LightMusic')
    assert.ok(await source.evaluate((el) => el.scrollWidth <= el.clientWidth), 'default player name fits')
  }
  await card.locator('[data-action=portrait]').click()
  await card.locator('[data-mode=portrait]').waitFor()
  await capture(card, 'portrait')
  if (process.platform === 'win32') {
    // Exercise the actual custom image loader using only the built-in sample.
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, resolve('resources/theme/images/autumn.jpg'))
    const art = () => card.evaluate(() => document.documentElement.style.getPropertyValue('--dialog-art'))
    const previous = await art()
    await send({ type: 'wallpaper', id: 'dialog' })
    const scene = (await snapshot()).dialog
    assert.equal(scene.settings.source, 'custom')
    assert.ok(scene.url.startsWith('light://theme/'))
    await card.waitForFunction((before) => {
      const value = document.documentElement.style.getPropertyValue('--dialog-art')
      return value.includes('data:image/') && value !== before
    }, previous)
    await card.locator('[data-action=source]').click()
    await card.locator('.island-picker[open]').waitFor()
    await capture(card, 'custom')
    await card.keyboard.press('Escape')
    await card.locator('[data-action=source]:focus').waitFor()
    console.log('PASS I15 custom dialog background and focus return')
  }
  for (const [language, theme, forcedColors] of [
    ['en', 'day', 'none'],
    ['zh', 'night', 'active']
  ]) {
    await send({ type: 'settings', patch: { language, theme, reduce: true } })
    await card.locator('html[lang^=' + language + '] main.reduce').waitFor()
    await card.emulateMedia({ forcedColors, reducedMotion: 'reduce' })
    const data = await snapshot()
    // Deliberately use synthetic metadata. No outside media session is controlled here.
    const model = {
      ...data,
      track: { title: '音樂島 Music Island '.repeat(25), artist: '创作人', album: 'Demo' },
      liveFm: true,
      available: true,
      media: {
        players: [],
        pin: 0,
        status: 'connected',
        player: { id: 0, name: 'Long player name '.repeat(30) },
        online: false,
        previous: false,
        next: false,
        seek: false
      }
    }
    const win = await app.browserWindow(card)
    await win.evaluate((w, data) => w.webContents.send('island-state', data), model)
    await card.locator('.island-cover strong', { hasText: '音樂島' }).waitFor()
    await capture(card, 'long-' + language)
    const pos = await open(() => card.locator('[data-action=position]').click(), '.island-position-menu')
    await pos.emulateMedia({ forcedColors, reducedMotion: 'reduce' })
    if (forcedColors === 'none') await checkSurface(pos, '.island-position-menu')
    await capture(pos, 'menu-' + language)
    const duration = await pos.locator('.island-position-menu').evaluate((el) => getComputedStyle(el).transitionDuration)
    assert.equal(duration, '0s')
    await Promise.all([pos.waitForEvent('close'), pos.keyboard.down('Escape')])
    await card.keyboard.up('Escape')
  }
  await send({ type: 'islandPosition', action: 'find' })
  await capture(s, 'find')
  await send({ type: 'island' })
  await sleep(250)
  const closed = await counts()
  // Both surfaces also register their own hint-region listeners. Compare with
  // a fresh complete lifecycle, rather than inferring counts just from the manager.
  const second = await open(() => send({ type: 'island' }), '.island-expand')
  assert.deepEqual(await counts(), opened)
  await Promise.all([second.waitForEvent('close'), send({ type: 'island' })])
  await sleep(250)
  assert.deepEqual(await counts(), closed)
  // The island and its hint region own display subscriptions. All roles now
  // share the power observer already registered for the main window.
  assert.deepEqual(opened.map((count, index) => count - closed[index]), [2, 2, 2, 0, 0])
  assert.deepEqual(errors, [])
  console.log(
    'PASS I15 I16 long synthetic live metadata, forced colors, reduced motion, cleanup',
    opened,
    closed
  )
} finally {
  await app.close()
  profile.remove()
}
