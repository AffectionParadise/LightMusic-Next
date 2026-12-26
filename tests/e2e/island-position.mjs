// Isolated desktop regression. Hidden windows still use real Electron bounds and IPC.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import {
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmdirSync,
  existsSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-island-position-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const file = join(profile.path, 'library.json')
const seed = (island) =>
  writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      data: {},
      lists: [],
      bounds: { island, desktop: { x: 24, y: 13, width: 825, height: 240 } },
      prefs: {
        language: 'zh',
        autoCheckUpdates: false,
        hotSearch: false,
        suggest: false,
        onlineLyrics: false
      }
    })
  )
const saved = () => JSON.parse(readFileSync(file, 'utf8')).bounds.island
const errors = []
let app, main, s, card
const send = (c) => main.evaluate((c) => window.light.send(c), c)
const settings = (action) => send({ type: 'islandPosition', action })
const toggle = () => send({ type: 'island' })
const pos = async (page) => (await app.browserWindow(page)).evaluate((w) => w.getBounds())
const action = (page, name) => page.locator('[data-action="' + name + '"]')
const near = (a, b, eps = 1) =>
  assert.ok(
    Object.keys(b).every((k) => Math.abs(a[k] - b[k]) <= eps),
    JSON.stringify({ actual: a, expected: b })
  )
const event = (page, c) => page.evaluate((c) => window.light.act('position', c), c)
const assertOnly = async (n) =>
  assert.equal(
    await app.evaluate(
      ({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('#island')).length
    ),
    n
  )
async function launch() {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  main = await app.firstWindow()
  main.setDefaultTimeout(5000)
  await main.waitForSelector('main')
  await assertOnly(0)
}
async function open(fn, selector) {
  const created = app.waitForEvent('window', { timeout: 5500 })
  await fn()
  const page = await created
  page.setDefaultTimeout(4700)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.locator(selector).waitFor()
  return page
}
const show = async (fn = toggle) => {
  s = await open(fn, '[data-mode=strip]')
}
const close = async () => {
  await Promise.all([s.waitForEvent('close'), toggle()])
  await assertOnly(0)
}
const expand = async (mode = 'wide', fn = () => action(s, 'expand').click()) => {
  card = await open(fn, '[data-mode=' + mode + ']')
}
const collapse = async () => {
  await Promise.all([card.waitForEvent('close'), action(card, 'collapse').click()])
  await assertOnly(1)
}
const menu = async (page = s, fn = () => page.keyboard.press('Shift+F10')) =>
  open(fn, '.island-position-menu')
const choose = async (m, locator) => {
  await Promise.all([m.waitForEvent('close'), locator.click()])
  await sleep(90)
}
const quick = async (i) => {
  const m = await menu()
  await choose(m, m.locator('.island-grid button').nth(i))
}
const settled = async (page = s) => {
  await page.locator('main:not([data-moving])').waitFor()
  await sleep(100)
}
async function drag(page, selector, dx, dy, { hold = 0, abort = '', back = false } = {}) {
  const b = await page.locator(selector).boundingBox()
  assert.ok(b, selector)
  const start = await pos(page)
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy)
  if (hold) await sleep(hold)
  // Playwright uses client coordinates, so compensate for movement of the native window.
  if (back) {
    await sleep(90)
    const current = await pos(page)
    await page.mouse.move(x + start.x - current.x, y + start.y - current.y)
  }
  if (abort === 'Escape') await page.keyboard.press('Escape')
  if (abort === 'lost')
    await page.locator(selector).evaluate((el) => {
      if (el.hasPointerCapture(1)) el.releasePointerCapture(1)
    })
  if (!abort && (back || Math.hypot(dx, dy) >= 5)) {
    await sleep(110)
    const now = await pos(page)
    await page.mouse.move(x + start.x - now.x + (back ? 0 : dx), y + start.y - now.y + (back ? 0 : dy))
  }
  await page.mouse.up()
  await settled(page)
}
async function gesture(page, dx, dy, id, hold = 0, alt = false) {
  const b = await pos(page),
    x = b.x + 25,
    y = b.y + 15
  await event(page, { kind: 'start', id, x, y, touch: false })
  await event(page, { kind: 'drag', id, x: x + dx, y: y + dy, alt })
  if (hold) await sleep(hold)
  await event(page, { kind: 'end', id, x: x + dx, y: y + dy, alt })
  await settled(page)
}

try {
  for (const island of [
    { version: 4, remember: true, privateFuture: 1 },
    {
      version: 1,
      remember: true,
      strip: {
        displayId: 0,
        workArea: { x: 0, y: 0, width: 1200, height: 900 },
        x: { edge: 'start' },
        y: { ratio: 'broken' }
      }
    }
  ]) {
    seed(island)
    await launch()
    await show()
    const area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea)
    near(await pos(s), { x: area.x + 12, y: area.y + area.height - 52 })
    await close()
    await app.close()
    assert.deepEqual(saved(), island)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).bounds.desktop.x, 24)
  }
  console.log('PASS I01 damaged axis, unknown version left intact')
  seed()
  await launch()
  const area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea)
  const first = { x: area.x + 12, y: area.y + area.height - 52 }
  await show()
  near(await pos(s), first)
  console.log('I01 fresh', area, await pos(s))
  // A native move can dispatch close synchronously, before setBounds returns.
  // Keep the IPC handler on this stack so a main-process exception fails the test.
  for (const role of ['strip', 'card']) {
    if (role === 'card') await expand()
    const page = role === 'strip' ? s : card
    const win = await app.browserWindow(page)
    const before = saved()
    await win.evaluate((w) => {
      const web = w.webContents
      const { x, y } = w.getBounds()
      const send = (data) =>
        web.ipc.emit('island-action', { sender: web, senderFrame: web.mainFrame }, 'position', data)
      const origin = { id: 1, x: x + 20, y: y + 15 }
      send({ ...origin, kind: 'start', touch: false })
      const apply = w.setBounds.bind(w)
      w.setBounds = (bounds) => {
        apply(bounds)
        w.destroy()
      }
      send({ ...origin, kind: 'drag', x: x + 130, alt: false })
      if (!w.isDestroyed()) throw new Error('Drag did not exercise destruction during setBounds')
    })
    await assertOnly(role === 'strip' ? 0 : 1)
    if (role === 'strip') await show()
    near(await pos(s), first)
    assert.deepEqual(saved(), before)
  }
  console.log('PASS I05 close during strip and card movement, no stale bounds or save')
  const lyric = '.island-expand',
    disc = '.island-disc'
  await expand()
  await collapse()
  await expand('wide', () => drag(s, lyric, 4, 0))
  await collapse()
  await drag(s, lyric, 5, 0)
  await assertOnly(1)
  await drag(s, lyric, 16, 0, { back: true })
  await assertOnly(1)
  near(await pos(s), first)
  await drag(s, lyric, 100, -103, { hold: 2000, abort: 'Escape' })
  near(await pos(s), first)
  await drag(s, disc, 140, -90, { hold: 150, abort: 'lost' })
  near(await pos(s), first)
  console.log('PASS I03 I05 jitter, threshold, reversal, held Esc and lost capture')
  await drag(s, disc, 129, -107)
  const free = await pos(s)
  console.log('I04 dragged', free)
  assert.ok(free.x > first.x + 100 && free.y < first.y - 90)
  await expand()
  const grip = await card.locator('.island-grip').boundingBox()
  assert.ok(grip.width >= 64 && grip.height >= 28)
  await drag(card, '.island-grip', 240, -110)
  const wide = await pos(card)
  assert.ok(await card.locator('main[data-pinned]').count())
  await action(card, 'portrait').click()
  await card.locator('[data-mode=portrait]').waitFor()
  await drag(card, '.island-grip', -50, -75)
  const portrait = await pos(card)
  await action(card, 'portrait').click()
  await card.locator('[data-mode=wide]').waitFor()
  near(await pos(card), wide)
  await collapse()
  await expand()
  near(await pos(card), wide)
  console.log('PASS I04 I06 pinned', wide, portrait)
  for (let i = 0; i < 20; i++) {
    const mode = i % 2 ? 'wide' : 'portrait'
    await action(card, 'portrait').click()
    await card.locator('[data-mode=' + mode + ']').waitFor()
    await action(card, 'focus').click()
    await card.locator('[data-mode=focus]').waitFor()
    await card.keyboard.press('Escape')
    await card.locator('[data-mode=' + mode + '] [data-action=focus]:focus').waitFor()
    near(await pos(card), i % 2 ? wide : portrait)
    near(await pos(s), free)
  }
  console.log('PASS I07 20 round trips')
  const pm = await menu(card, () => action(card, 'position').click())
  const trigger = await action(card, 'position').boundingBox()
  const panel = await pos(pm)
  const anchor = wide.x + trigger.x + trigger.width / 2
  assert.ok(anchor > panel.x && anchor < panel.x + panel.width, 'popup should align with the ellipsis')
  assert.equal(await action(card, 'position').getAttribute('aria-expanded'), 'true')
  const follow = pm.getByRole('menuitemcheckbox', { name: '卡片跟随播放条' })
  assert.equal(await follow.getAttribute('aria-checked'), 'false')
  await follow.click()
  await card.locator('main:not([data-pinned])').waitFor()
  const adjacent = await pos(card)
  await follow.click()
  await card.locator('main[data-pinned]').waitFor()
  near(await pos(card), adjacent)
  await follow.click()
  await card.locator('main:not([data-pinned])').waitFor()
  const lock = pm.getByRole('menuitemcheckbox', { name: '锁定位置' })
  await lock.click()
  await pm.locator('.island-grid button:disabled').first().waitFor()
  assert.equal(await follow.isDisabled(), true)
  assert.equal(await pm.getByText('找回音乐岛').isEnabled(), true)
  await pm.keyboard.press('Space')
  await pm.locator('.island-grid button:enabled').first().waitFor()
  await Promise.all([pm.waitForEvent('close'), pm.keyboard.down('Escape')])
  await card.keyboard.up('Escape')
  await card.locator('[data-action=position][aria-expanded=false]:focus').waitFor()
  near(await pos(s), free)
  console.log('PASS menu placement, follow, lock, unlock and focus return')
  await collapse()
  for (const index of [-1, 8, 1]) {
    if (index !== -1) await quick(index)
    const start = await pos(s)
    if (index === 8) near(start, { x: area.x + area.width - 360, y: first.y })
    if (index === 1) near(start, { x: area.x + Math.round((area.width - 348) / 2), y: area.y + 12 })
    for (let i = 0; i < 5; i++) {
      await close()
      await show()
      near(await pos(s), start)
    }
    await app.close()
    await launch()
    await show()
    near(await pos(s), start)
    console.log('PASS I02 5 reopens + restart', index, start)
  }
  const before = await pos(s)
  const startKeys = async () => {
    await action(s, 'expand').focus()
    const m = await menu()
    await m.locator('button:focus', { hasText: '移动播放条' }).waitFor()
    await Promise.all([m.waitForEvent('close'), m.keyboard.down('Enter')])
    await s.keyboard.up('Enter')
    await s.locator('main[data-moving]').waitFor()
  }
  await startKeys()
  await s.keyboard.press('ArrowDown')
  await s.keyboard.press('Shift+ArrowRight')
  await sleep(120)
  near(await pos(s), { x: before.x + 1, y: before.y + 8 })
  await s.keyboard.press('Escape')
  await settled()
  near(await pos(s), before)
  await startKeys()
  await s.keyboard.press('ArrowDown')
  await s.keyboard.press('Enter')
  await settled()
  const moved = await pos(s)
  near(moved, { y: before.y + 8 })
  assert.match(await s.locator('.island-live').textContent(), /已移至屏幕/)
  console.log('PASS I13 keyboard', before, moved)
  await settings('lock')
  await drag(s, lyric, 44, 43)
  await assertOnly(1)
  near(await pos(s), moved)
  await expand()
  await settings('find')
  const found = await pos(s)
  near(found, { y: first.y })
  await settings('revert')
  near(await pos(s), moved)
  await settings('reset')
  near(await pos(s), first)
  await settings('undo')
  near(await pos(s), moved)
  await s.locator('main[data-locked]').waitFor()
  await close()
  await show(() => settings('find'))
  near(await pos(s), found)
  await settings('keep')
  await settings('unlock')
  await close()
  await settings('reset')
  await assertOnly(0)
  await show()
  near(await pos(s), first)
  console.log('PASS I11 find when closed, keep, reset, undo, lock')
  await sleep(650)
  // Block the asynchronous snapshot, not the synchronous exit checkpoint.
  const obstacle = file + '.saving'
  assert.ok(!existsSync(obstacle))
  mkdirSync(obstacle)
  try {
    await settings('lock')
    await s.getByText('重试', { exact: true }).waitFor()
  } finally {
    rmdirSync(obstacle)
  }
  await s.getByText('重试', { exact: true }).click()
  await s.getByText('重试', { exact: true }).waitFor({ state: 'hidden' })
  assert.equal(saved().locked, true)
  await settings('unlock')
  await gesture(s, 170, -70, 100)
  const preserved = await pos(s)
  await main.getByRole('button', { name: '设置', exact: true }).first().click()
  const search = main.locator('.pref-search input')
  await search.fill('音乐岛')
  await search.press('Enter')
  const remember = main.locator('[data-pref="islandRemember"] input')
  await remember.click()
  const group = main.locator('[aria-labelledby=island-forget]')
  await group.getByText('取消', { exact: true }).click()
  assert.ok(await remember.isChecked())
  assert.ok(await remember.evaluate((el) => document.activeElement === el))
  await remember.click()
  await group.getByText('关闭并清除', { exact: true }).click()
  await main.keyboard.press('Escape')
  await sleep(700)
  assert.deepEqual(saved(), { version: 1, remember: false })
  near(await pos(s), preserved)
  await close()
  await show()
  near(await pos(s), first)
  await settings('remember')
  console.log('PASS I12 actual write failure, retry, forget and reopen')
  await sleep(700)
  const originalDock = await pos(s)
  await expand()
  const dock = action(card, 'dock')
  if (await dock.isVisible()) {
    await dock.click()
    await card.locator('[data-action=dock][aria-pressed=true]').waitFor()
    const edge = await pos(s)
    await gesture(s, 220, -6, 111)
    near(await pos(s), { x: edge.x + 220, y: edge.y })
    await dock.click()
    await settled()
    near(await pos(s), { x: edge.x + 220, y: originalDock.y })
    await dock.click()
    await gesture(s, 0, -16, 112)
    await card.locator('[data-action=dock][aria-pressed=false]').waitFor()
    await sleep(400)
    near(await pos(s), { y: originalDock.y })
    await settings('reset')
    console.log('PASS I08 horizontal, dock hysteresis, restore, 16 DIP detach')
  }
  await collapse()
  await sleep(600)
  const prior = saved()
  const b = await pos(s),
    x = b.x + 20,
    y = b.y + 16,
    id = 200
  await event(s, { kind: 'start', x, y, id, touch: false })
  const start = performance.now()
  let count = 0
  while (performance.now() - start < 10000) {
    await event(s, {
      kind: 'drag',
      id,
      x: x + 150 + Math.round(120 * Math.sin(count++ / 20)),
      y: y - 110,
      alt: false
    })
    if (count % 20 === 0) assert.deepEqual(saved(), prior)
    await sleep(16)
  }
  await event(s, { kind: 'end', x: x + 130, y: y - 110, id, alt: false })
  await settled()
  const after = await pos(s)
  near(after, { x: b.x + 130, y: b.y - 110 })
  for (const msg of [
    { kind: 'end', id, x: 500, y: 200, alt: false },
    { kind: 'start', id, x, y, touch: false },
    { kind: 'end', id, x: 300, y: 400, alt: true },
    { kind: 'start', id: 300, x: Infinity, y, touch: false },
    { kind: 'preset', index: 2 }
  ]) {
    await event(s, msg)
  }
  await sleep(600)
  near(await pos(s), after)
  assert.notDeepEqual(saved(), prior)
  await event(s, { kind: 'start', id: 302, x: after.x + 10, y: after.y + 10, touch: true })
  await event(s, { kind: 'drag', id: 302, x: after.x + 18, y: after.y + 10, alt: false })
  await sleep(100)
  near(await pos(s), after)
  await event(s, { kind: 'drag', id: 302, x: after.x + 19, y: after.y + 10, alt: false })
  await s.locator('[data-moving]').waitFor()
  await close()
  await app.evaluate(({ powerMonitor }) => powerMonitor.emit('unlock-screen'))
  await sleep(220)
  await assertOnly(0)
  await show()
  near(await pos(s), after)
  const m = await menu(s, () => s.locator('.island-expand').click({ button: 'right' }))
  assert.equal(await m.getByRole('menuitemradio').count(), 9)
  await Promise.all([m.waitForEvent('close'), m.keyboard.down('Escape')])
  await s.keyboard.up('Escape')
  await settled()
  await s.evaluate(() => {
    for (const extra of [{ isComposing: true }, { repeat: true }]) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', ...extra }))
    }
  })
  await assertOnly(1)
  await close()
  assert.deepEqual(errors, [])
  console.log('PASS I16 frames', count, 'stale and invalid moves ignored')
} finally {
  await app?.close()
  profile.remove()
}
