// Exercise production Electron windows against controlled DIP work areas.
// Only the isolated process sees this topology. No system settings or pointer moves.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { sample } from '../helpers/hls-sample.mjs'
import { mkdtempDisposableSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

if (process.platform !== 'win32') process.exit(0)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-handoff-'))
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const scale = process.env.LIGHTMUSIC_TEST_SCALE
const app = await electron.launch({
  env,
  args: [
    resolve('.'),
    '--mute-audio',
    '--disable-audio-output',
    ...(scale ? ['--force-device-scale-factor=' + scale] : [])
  ]
})
const failures = []
function expect(ok, reason, detail) {
  if (!ok) failures.push([reason, detail])
}
function display(id, x, y, width, height, scaleFactor) {
  return {
    id,
    scaleFactor,
    bounds: { x, y, width, height },
    workArea: { x, y, width, height: height - 40 }
  }
}
const a = display(101, 0, 0, 1024, 960, 1.25),
  b = display(102, 1024, 0, 1000, 900, 1.5)
const small = display(102, 1024, 0, 760, 625, 2)
function install({ screen, Tray }, ds) {
  const native = screen.getPrimaryDisplay()
  const actual = screen
    .getAllDisplays()
    .map(({ bounds, workArea, scaleFactor }) => ({ bounds, workArea, scaleFactor }))
  const set = (next) => {
    globalThis.monitors = next.map((d) => ({ ...native, ...d }))
  }
  globalThis.replaceDisplays = set
  set(ds)
  screen.getAllDisplays = () => globalThis.monitors
  screen.getPrimaryDisplay = () => globalThis.monitors[0]
  const nearest = (rect) => {
    const dist = (d) => {
      const r = d.bounds
      const dx = Math.max(r.x - rect.x, 0, rect.x - r.x - r.width + 1)
      const dy = Math.max(r.y - rect.y, 0, rect.y - r.y - r.height + 1)
      return dx * dx + dy * dy
    }
    return screen.getAllDisplays().reduce((a, b) => (dist(b) < dist(a) ? b : a))
  }
  screen.getDisplayNearestPoint = nearest
  screen.getDisplayMatching = (rect) => {
    const size = ({ bounds: d }) =>
      Math.max(0, Math.min(d.x + d.width, rect.x + rect.width) - Math.max(d.x, rect.x)) *
      Math.max(0, Math.min(d.y + d.height, rect.y + rect.height) - Math.max(d.y, rect.y))
    return screen.getAllDisplays().reduce((a, b) => (size(b) > size(a) ? b : a), nearest(rect))
  }
  globalThis.pointer = { x: 1990, y: 880 }
  screen.getCursorScreenPoint = () => globalThis.pointer
  const old = Tray.prototype.setToolTip
  Tray.prototype.setToolTip = function (...args) {
    globalThis.trayFixture = this
    Tray.prototype.setToolTip = old
    return old.apply(this, args)
  }
  return actual
}
async function change(ds, kind = 'display-metrics-changed') {
  await app.evaluate(
    ({ screen }, { ds, kind }) => {
      const old = screen.getAllDisplays().at(-1)
      globalThis.replaceDisplays(ds)
      screen.emit(kind, {}, kind === 'display-removed' ? old : screen.getAllDisplays().at(-1), [
        'workArea',
        'bounds',
        'scaleFactor'
      ])
    },
    { ds, kind }
  )
}
const pos = (win) => win.evaluate((win) => win.getBounds())
function fits(r, { workArea: d }) {
  return (
    r.x >= d.x - 2 &&
    r.y >= d.y - 2 &&
    r.x + r.width <= d.x + d.width + 2 &&
    r.y + r.height <= d.y + d.height + 2
  )
}
async function create(fn, selector) {
  const next = app.waitForEvent('window', { timeout: 13000 })
  await fn()
  const page = await next
  page.setDefaultTimeout(9000)
  await page.locator(selector).first().waitFor()
  return [page, await app.browserWindow(page)]
}
try {
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  const main = await app.browserWindow(w)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const set = (patch) => send({ type: 'settings', patch })
  const actual = await app.evaluate(install, [a, b])
  console.log('native', JSON.stringify(actual))
  await set({
    autoCheckUpdates: false,
    videoHideMs: 0,
    videoMode: 'repeat',
    reduce: false,
    miniWidth: 461,
    miniHide: false,
    language: 'en'
  })
  await set({ language: 'zh' })
  await main.evaluate((win) => win.setBounds({ x: 1150, y: 105, width: 800, height: 640 }))
  await delay(250)
  const [desk, dw] = await create(() => send({ type: 'desktop' }), '.desk-reading')
  const gesture = (m) => desk.evaluate((m) => window.light.desk(m), m)
  await delay(340)
  const initial = await pos(dw)
  console.log('main/desk', await pos(main), initial)
  const startX = initial.x + Math.round(initial.width / 2),
    startY = initial.y + initial.height - 34
  await gesture({ type: 'move', x: startX, y: startY })
  const frames = []
  for (const x of [1190, 1100, 1030, 1026, 1022, 1018, 960, 840, 650]) {
    if (x === 1030) await change([a, b])
    await gesture({ type: 'drag', x, y: 500 })
    await delay(40)
    frames.push((await pos(dw)).x)
  }
  console.log('desktop seam', frames.join(' '))
  expect(
    Math.abs(frames[3] - frames[4] - 4) <= 2 && Math.abs(frames.at(-1) - 350) <= 3,
    'desk seam',
    frames
  )
  await gesture({ type: 'end' })
  await delay(350)
  expect(fits(await pos(dw), a), 'desk destination', await pos(dw))
  const back = await pos(dw)
  await gesture({ type: 'move', x: back.x + 300, y: back.y + back.height - 32 })
  await gesture({ type: 'drag', x: 1660, y: 365 })
  await gesture({ type: 'end' })
  await delay(320)
  const second = await pos(dw)
  expect(fits(second, b), 'desk return', second)
  const stable = await pos(main)
  for (let i = 0; i < 7; i++) {
    await change([a, b])
    await delay(55)
  }
  const repeat = await pos(main)
  console.log('unchanged primary', stable, repeat)
  expect(
    Math.abs(repeat.width - stable.width) <= 2 && Math.abs(repeat.height - stable.height) <= 2,
    'main drifts',
    [stable, repeat]
  )
  const trayOpen = () => app.evaluate(() => globalThis.trayFixture.emit('right-click', {}))
  const [tray, tw] = await create(trayOpen, '.tray-open')
  await delay(240)
  console.log('tray before', await pos(tw))
  expect(fits(await pos(tw), b), 'tray initial placement', await pos(tw))
  // Interrupt the open tray and a lyric gesture with mixed power events.
  const power = (...events) =>
    app.evaluate(({ powerMonitor }, names) => {
      for (const event of names) powerMonitor.emit(event)
    }, events)
  const visible = (win) => win.evaluate((win) => win.isVisible())
  const lost = (win) =>
    win.evaluate((win) => {
      win.hide()
      win.setPosition(-14000, -9000)
    })
  const near = (rect, expected) =>
    ['x', 'y', 'width', 'height'].every((key) => Math.abs(rect[key] - expected[key]) <= 2)
  const checkWake = async (name, win, original) => {
    const actual = await pos(win)
    const shown = await visible(win)
    console.log('wake', name, shown, actual)
    expect(shown && near(actual, original), name + ' wake', [shown, original, actual])
  }
  await gesture({ type: 'move', x: second.x + 100, y: second.y + 80 })
  await gesture({ type: 'drag', x: 950, y: 245 })
  await power('lock-screen', 'lock-screen', 'suspend')
  await lost(dw)
  await lost(main)
  await change([a], 'display-removed')
  await power('resume')
  await delay(380)
  expect(!(await visible(tw)), 'tray persisted across lock')
  expect(!(await visible(main)) && !(await visible(dw)), 'shown before unlock')
  await change([a, b], 'display-added')
  await power('unlock-screen')
  await delay(360)
  await checkWake('main', main, stable)
  await checkWake('lyrics', dw, second)
  for (const win of [main, dw]) await win.evaluate((win) => win.setPosition(-12000, -8000))
  await delay(1050)
  await checkWake('late main', main, stable)
  await checkWake('late lyrics', dw, second)
  await gesture({ type: 'drag', x: 640, y: 190 })
  await gesture({ type: 'end' })
  await delay(300)
  expect(near(await pos(dw), second), 'stale lyric gesture', await pos(dw))
  await trayOpen()
  await tray.locator('.tray-open').waitFor()
  await change([a, small])
  await delay(540)
  const after = [await pos(main), await pos(tw)]
  console.log('shrink', after)
  expect(fits(after[0], small), 'main area', after[0])
  expect(fits(after[1], small), 'tray area', after[1])
  await tray.locator('.tray-open').hover()
  await change([a], 'display-removed')
  await delay(320)
  expect(!(await tw.evaluate((b) => b.isVisible())), 'tray stays on unplug', await pos(tw))
  expect(fits(await pos(main), a), 'main disconnected', await pos(main))
  const edge = await pos(main)
  for (let i = 0; i < 8; i++) {
    await change([a])
    await delay(50)
  }
  const again = await pos(main)
  console.log('edge repeat', edge, again)
  expect(
    ['width', 'height', 'x', 'y'].every((k) => Math.abs(edge[k] - again[k]) <= 2),
    'edge drift',
    [edge, again]
  )
  await tw.evaluate((b) => b.emit('blur'))
  await delay(260)
  await change([a, b], 'display-added')
  await delay(660)
  await checkWake('main reconnected', main, stable)
  // Keep the same display ID while changing its origin, resolution, work-area
  // inset and DPI. Exercise a notification burst and a full round trip.
  const rotated = display(102, 1038, 38, 856, 980, 1.75)
  rotated.workArea.y += 40
  for (let i = 0; i < 6; i++) {
    await change([a, rotated])
    await delay(45)
  }
  const during = await pos(main)
  expect(fits(during, rotated), 'DPI burst starved main', during)
  await delay(1100)
  expect(fits(await pos(dw), rotated), 'lyrics rotated', await pos(dw))
  await change([a, b])
  await delay(1200)
  await checkWake('main resolution roundtrip', main, stable)
  const returned = await pos(dw)
  console.log('desk reconnected', returned)
  expect(fits(returned, b) && Math.abs(second.x - returned.x) <= 2, 'desk reconnect', returned)
  await change([a], 'display-removed')
  await delay(320)
  const fallback = await pos(dw)
  await gesture({ type: 'move', x: fallback.x + 200, y: fallback.y + 90 })
  await gesture({ type: 'drag', x: 268, y: 255 })
  await gesture({ type: 'end' })
  await delay(340)
  await change([a, b], 'display-added')
  await delay(400)
  expect(fits(await pos(dw), a), 'manual desk move after unplug', await pos(dw))
  await send({ type: 'desktop' })
  await delay(100)
  const tiny = display(102, 1024, 0, 640, 440, 2)
  await main.evaluate((win) => win.setBounds({ x: 1070, y: 105, width: 800, height: 640 }))
  await delay(160)
  await change([a, tiny])
  await delay(300)
  const tinyRect = await pos(main)
  console.log('tiny screen', tinyRect)
  expect(fits(tinyRect, tiny), 'main on small display', tinyRect)
  await change([a, b])
  await delay(250)
  for (const type of ['fullscreen', 'max']) {
    await change([a, b], 'display-added')
    await main.evaluate((win) => win.setBounds({ x: 1140, y: 105, width: 820, height: 645 }))
    await delay(300)
    await send({ type })
    await delay(510)
    const active = await w.evaluate(async () => {
      const s = await window.light.initial()
      return [s.windowing.fullscreen, s.maximized]
    })
    expect(active[type === 'fullscreen' ? 0 : 1], type + ' did not activate', active)
    await change([a], 'display-removed')
    await delay(450)
    await send({ type })
    await delay(530)
    console.log('mode', type, active, await pos(main))
    expect(fits(await pos(main), a), type + ' restore after unplug', await pos(main))
  }
  await change([a, b], 'display-added')
  await delay(380)
  await main.evaluate((win) => win.setBounds({ x: 55, y: 22, width: 800, height: 640 }))
  await delay(240)
  const prior = await pos(main)
  await power('suspend')
  await main.evaluate((win) => win.setPosition(-11000, -8500))
  await power('resume')
  await delay(1180)
  await checkWake('no display notification', main, prior)
  expect(!(await visible(dw)), 'disabled lyrics reopened')
  await main.evaluate((win) => win.hide())
  await power('lock-screen', 'unlock-screen')
  await delay(1160)
  expect(!(await visible(main)), 'intentionally hidden main was revealed')
  await main.evaluate((win) => win.showInactive())
  const [miniPage, mini] = await create(() => send({ type: 'mini' }), '.mini-strip')
  await delay(680)
  const drag = async (win, x, y) => {
    await win.evaluate(
      (win, [x, y]) => {
        win.emit('will-move', {}, { ...win.getBounds(), x, y })
        win.setPosition(x, y)
        win.emit('moved')
      },
      [x, y]
    )
    await delay(430)
  }
  await drag(mini, 1450, 180)
  const docked = await pos(mini)
  expect(fits(docked, b), 'mini move', docked)
  for (const type of ['main', 'mini', 'main', 'mini']) {
    await send({ type })
    await delay(55)
  }
  await delay(440)
  expect(
    (await mini.evaluate((win) => win.isVisible())) && !(await main.evaluate((win) => win.isVisible())),
    'mini reversal'
  )
  await change([a, small])
  await delay(1190)
  expect(fits(await pos(mini), small), 'mini resized', await pos(mini))
  await change([a], 'display-removed')
  await delay(1250)
  expect(fits(await pos(mini), a), 'mini disconnected', await pos(mini))
  await change([a, b], 'display-added')
  await delay(1200)
  const restored = await pos(mini)
  console.log('mini', docked, restored)
  expect(fits(restored, b) && Math.abs(restored.width - docked.width) <= 2, 'mini restored', restored)
  await power('suspend', 'lock-screen')
  await lost(mini)
  await power('unlock-screen')
  await delay(300)
  expect(!(await visible(mini)), 'mini shown while suspended')
  await power('resume')
  await delay(1250)
  await checkWake('mini', mini, restored)
  expect(!(await visible(main)), 'main exposed behind mini')
  await w.evaluate(() => {
    window.offsets = []
    window.stopOffsets = window.light.onPlayerOffset((dy) => window.offsets.push(dy))
  })
  await send({ type: 'main' })
  await w.waitForFunction(
    () => window.offsets.some((dy) => Math.abs(dy) > 0 && Math.abs(dy) < 26),
    undefined,
    { polling: 8, timeout: 2000 }
  )
  await power('suspend', 'lock-screen')
  await delay(75)
  const offsets = await w.evaluate(() => window.offsets.slice())
  console.log('interrupted offsets', offsets)
  expect(offsets.at(-1) === 0, 'residual main displacement', offsets)
  expect(!(await visible(mini)), 'mini still animating while suspended')
  await power('resume', 'unlock-screen')
  await delay(1250)
  expect((await visible(main)) && !(await visible(mini)), 'interrupted mini to main handoff')
  const tail = await w.evaluate((start) => {
    window.stopOffsets()
    return window.offsets.slice(start)
  }, offsets.length)
  expect(
    tail.every((dy) => dy === 0),
    'handoff replayed after wake',
    tail
  )
  expect(
    await miniPage.evaluate(() => getComputedStyle(document.documentElement).opacity === '1'),
    'residual mini opacity'
  )
  // The strip also uses SetWindowPos directly. Synthetic monitors cannot
  // change the physical DPI of its HWND. Keep the real process scale here
  // and exercise all five native scales in separate Electron launches.
  const islandDisplays = (displays) => displays.map((d) => ({ ...d, scaleFactor: actual[0].scaleFactor }))
  await change(islandDisplays([a, b]))
  const [strip, sw] = await create(() => send({ type: 'island' }), '[data-mode=strip]')
  const island = (m) => strip.evaluate((m) => window.light.act('position', m), m)
  await delay(250)
  const from = await pos(sw)
  await island({ kind: 'start', id: 11, x: from.x + 30, y: from.y + 15, touch: false })
  await island({ kind: 'drag', id: 11, x: 1490, y: 340, alt: true })
  await delay(100)
  await island({ kind: 'end', id: 11, x: 1490, y: 340, alt: true })
  await delay(570)
  const moved = await pos(sw)
  console.log('island', from, moved)
  expect(fits(moved, b), 'island cross', moved)
  await island({ kind: 'start', id: 12, x: moved.x + 30, y: moved.y + 15, touch: false })
  await island({ kind: 'drag', id: 12, x: 230, y: 200, alt: true })
  await delay(70)
  await island({ kind: 'cancel', id: 12 })
  await delay(470)
  expect(fits(await pos(sw), b), 'island rollback', await pos(sw))
  const [card, cw] = await create(() => strip.locator('[data-action=expand]').click(), '[data-mode=wide]')
  await delay(440)
  expect(fits(await pos(cw), b), 'island card', await pos(cw))
  const cardBounds = await pos(cw)
  await power('lock-screen', 'suspend')
  await lost(sw)
  await lost(cw)
  await power('resume', 'unlock-screen')
  await delay(320)
  for (const win of [sw, cw]) await win.evaluate((win) => win.setPosition(-14500, -9700))
  await delay(1050)
  await checkWake('strip', sw, moved)
  await checkWake('card', cw, cardBounds)
  await card.locator('[data-action=focus]').click()
  await delay(300)
  await power('lock-screen')
  await lost(cw)
  await power('unlock-screen')
  await delay(1160)
  await checkWake('focused island', cw, b.bounds)
  await card.locator('[data-action=focus]').click()
  await delay(300)
  await checkWake('unfocused island', cw, cardBounds)
  await change(islandDisplays([a, small]))
  await delay(570)
  expect(fits(await pos(sw), small), 'island resize', await pos(sw))
  if (!card.isClosed()) expect(fits(await pos(cw), small), 'island card resize', await pos(cw))
  await change(islandDisplays([a]), 'display-removed')
  await delay(750)
  expect(fits(await pos(sw), a), 'island unplug', await pos(sw))
  await send({ type: 'island' })
  await change([a, b], 'display-added')
  await delay(420)
  sample(profile.path)
  const media = join(profile.path, '跨屏定位样本.mp4')
  renameSync(join(profile.path, 'sample.mp4'), media)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, media)
  assert.match(await send({ type: 'files' }), /已添加/)
  await w.locator('[data-track]').first().dblclick({ timeout: 8000 })
  await w.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.15, undefined, {
    timeout: 10000
  })
  await w.getByRole('button', { name: '暂停', exact: true }).first().click()
  const [pip, pw] = await create(() => w.locator('.video-pip-trigger').click(), '.pip-player')
  await delay(450)
  await drag(pw, 1510, 580)
  // Wait for the native move debounce and the end of the snap animation.
  // A busy compositor may still be on an intermediate frame after 430 ms.
  const deadline = Date.now() + 1800
  let movie = await pos(pw)
  while (Date.now() < deadline && Math.abs(movie.y + movie.height - b.workArea.height) > 2) {
    await delay(30)
    movie = await pos(pw)
  }
  expect(fits(movie, b) && Math.abs(movie.y + movie.height - b.workArea.height) <= 2, 'pip snap', movie)
  const session = await w.evaluate(async () => (await window.light.initial()).session)
  await power('suspend', 'lock-screen')
  await lost(pw)
  await power('unlock-screen')
  await delay(320)
  expect(!(await visible(pw)), 'video visible during suspend')
  await power('resume')
  await delay(1250)
  await checkWake('pip', pw, movie)
  expect(
    await w.evaluate(async (id) => {
      const state = await window.light.initial()
      return state.session === id && !state.playing
    }, session),
    'pip session or pause changed'
  )
  await power('suspend')
  await lost(pw)
  // Transient zero work areas should never become saved geometry.
  await change([display(101, 0, 0, 0, 40, 1)])
  await power('resume')
  await delay(320)
  expect(!(await visible(pw)), 'invalid work area showed pip')
  await change([a, b])
  await delay(1250)
  await checkWake('pip after empty desktop', pw, movie)
  await change([a, small])
  await delay(1200)
  expect(fits(await pos(pw), small), 'pip shrink', await pos(pw))
  await change([a], 'display-removed')
  await delay(1200)
  expect(fits(await pos(pw), a), 'pip unplug', await pos(pw))
  await change([a, b], 'display-added')
  await delay(1300)
  const pipRestored = await pos(pw)
  console.log('picture', movie, pipRestored)
  expect(fits(pipRestored, b), 'pip restored', pipRestored)
  expect((await pip.locator('canvas').count()) > 0, 'pip canvas')
  await change([a], 'display-removed')
  await delay(1200)
  await drag(pw, 116, 104)
  await change([a, b], 'display-added')
  await delay(1200)
  expect(fits(await pos(pw), a), 'manual pip move after unplug', await pos(pw))
  console.log('window failures', JSON.stringify(failures))
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
