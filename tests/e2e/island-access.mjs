import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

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
    await capture(pos, 'menu-' + language)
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
  for (let i = 0; i < opened.length; i++)
    assert.equal(opened[i] - closed[i], i < 3 ? 2 : process.platform === 'win32' ? 1 : 0)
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
