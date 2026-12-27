// Interactive Windows only. Switch between two disposable applications, never
// send a shortcut unless the expected test process owns the foreground.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { _electron as electron } from 'playwright'

if (
  process.platform !== 'win32' ||
  process.arch !== 'x64' ||
  !process.argv.includes('--interactive-windows')
)
  throw Error('Requires opt-in interactive Windows x64 session')
const user = koffi.load('user32.dll')
const fn = (s) => user.func(s)
fn('int __stdcall SetProcessDpiAwarenessContext(intptr_t)')(-4)
const fg = fn('intptr_t __stdcall GetForegroundWindow()')
const activate = fn('int __stdcall SetForegroundWindow(intptr_t)')
const pidOf = fn('uint32 __stdcall GetWindowThreadProcessId(intptr_t,void*)')
const keyState = fn('int16 __stdcall GetAsyncKeyState(int)')
const sendInput = fn('uint32 __stdcall SendInput(uint32,void *,int)')
const minimized = fn('int __stdcall IsIconic(intptr_t)')
const pos = fn('int __stdcall GetCursorPos(void*)')
const move = fn('int __stdcall SetCursorPos(int,int)')
const place = fn('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
const at = fn('intptr_t __stdcall WindowFromPoint(int64_t)')
const root = fn('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
const lastInput = fn('int __stdcall GetLastInputInfo(void *)')
const ticks = koffi.load('kernel32.dll').func('uint32 __stdcall GetTickCount()')
const buf = Buffer.alloc(8)
function cursor() {
  assert.ok(pos(buf))
  return [buf.readInt32LE(), buf.readInt32LE(4)]
}
function under(x, y) {
  buf.writeInt32LE(x)
  buf.writeInt32LE(y, 4)
  return Number(root(at(buf.readBigInt64LE()), 2))
}
const free = () => [1, 2, 4, 9, 16, 17, 18, 91, 92].every((k) => keyState(k) >= 0)
async function until(label, test, ms = 3800) {
  const end = performance.now() + ms
  do {
    if (await test()) return
    await delay(40)
  } while (performance.now() < end)
  throw Error('Missing confirmation for ' + label)
}
const idleDesktop = () =>
  until(
    'idle desktop',
    () => {
      buf.writeUInt32LE(8)
      return free() && lastInput(buf) && (ticks() - buf.readUInt32LE(4)) >>> 0 > 4000
    },
    30000
  )
await idleDesktop()
let last, original
const owns = ({ hwnd, proc, pid }) =>
  proc.exitCode === null && pidOf(hwnd, buf) && buf.readUInt32LE() === pid
const active = (t) => owns(t) && Number(fg()) === t.hwnd
function guard() {
  assert.ok(free(), 'User input in progress')
  assert.deepEqual(cursor(), last, 'Pointer moved outside the test')
}
function point(t, xy) {
  guard()
  assert.ok(owns(t) && !minimized(t.hwnd) && under(...xy) === t.hwnd, 'Test point obscured: ' + t.label)
  assert.ok(move(...xy))
  last = xy
}
async function swap(from, to) {
  guard()
  assert.ok(active(from) && owns(to) && !minimized(to.hwnd), 'Unexpected foreground before Alt+Tab')
  const data = Buffer.alloc(160)
  ;[18, 9, 9, 18].forEach((vk, i) => {
    data.writeUInt32LE(1, i * 40)
    data.writeUInt16LE(vk, i * 40 + 8)
    if (i >= 2) data.writeUInt32LE(2, i * 40 + 12)
  })
  const n = sendInput(4, data, 40)
  if (n > 0 && n < 4) sendInput(2, data.subarray(80), 40)
  assert.equal(n, 4)
  await until('Alt+Tab to ' + to.label, () => active(to))
}
async function target(app, page, label) {
  page.setDefaultTimeout(4500)
  const win = await app.browserWindow(page)
  const hwnd = await win.evaluate((w) => Number(w.getNativeWindowHandle().readBigUInt64LE()))
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await page.evaluate(() => {
    window.changes = []
    for (const type of ['blur', 'focus', 'visibilitychange', 'pointerout'])
      window.addEventListener(type, (e) => {
        if (e.isTrusted && (type !== 'pointerout' || !e.relatedTarget))
          window.changes.push(type === 'visibilitychange' ? document.visibilityState : type)
      })
  })
  const pid = await app.evaluate(() => process.pid)
  const t = { page, win, hwnd, label, proc: app.process(), pid }
  const screenPoint = async ([x, y]) => {
    const client = await win.evaluate(
      (b, [x, y]) => {
        const p = b.getContentBounds()
        const z = b.webContents.getZoomFactor()
        return { x: Math.round(p.x + z * x), y: Math.round(p.y + z * y) }
      },
      [x, y]
    )
    return app.evaluate(({ screen }, p) => {
      const { x, y } = screen.dipToScreenPoint(p)
      return [x, y]
    }, client)
  }
  t.park = async () => screenPoint(await page.evaluate(() => [innerWidth - 72, 118]))
  t.away = async () => screenPoint(await page.evaluate(() => [innerWidth - 50, innerHeight / 2]))
  t.center = async () => screenPoint(await page.evaluate(() => [innerWidth / 2, innerHeight / 2]))
  t.hover = async (el) => {
    const b = await el.boundingBox()
    assert.ok(b)
    point(t, await screenPoint([b.x + b.width / 2, b.y + b.height / 2]))
    await until('hover on ' + label, () => el.evaluate((e) => e.matches(':hover')))
  }
  t.focus = async () => {
    guard()
    assert.ok(owns(t))
    await win.evaluate((b) => {
      if (b.isMinimized()) b.restore()
      b.show()
      b.focus()
    })
    if (!active(t)) activate(hwnd)
    if (label === 'peer' && !active(t)) {
      // Windows can decline SetForegroundWindow. Only the empty witness
      // is eligible for an activation click, never a player control.
      await delay(160)
      if (!active(t)) {
        assert.ok(owns(t))
        assert.ok(place(hwnd, -1, 0, 0, 0, 0, 0x13))
        try {
          await delay(80)
          const blank = await t.center()
          await until('unobstructed witness', () => under(...blank) === hwnd)
          point(t, blank)
          await delay(60)
          guard()
          assert.ok(owns(t) && under(...blank) === hwnd && !minimized(hwnd))
          const click = Buffer.alloc(80)
          click.writeUInt32LE(2, 20)
          click.writeUInt32LE(4, 60)
          assert.equal(sendInput(2, click, 40), 2)
          await delay(80)
        } finally {
          if (owns(t)) place(hwnd, -2, 0, 0, 0, 0, 0x13)
        }
      }
    }
    await until(label + ' activation', () => active(t))
    await until(label + ' web focus', () => page.evaluate(() => document.hasFocus()))
  }
  return t
}
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-hover-native-'))
using other = mkdtempDisposableSync(join(tmpdir(), 'lm-hover-peer-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL
const en = process.env.LIGHTMUSIC_TEST_LANGUAGE === 'en'
const ids = Array.from({ length: 30 }, (_, i) => 'track-' + i)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(
      ids.map((id, i) => [
        id,
        {
          id,
          title: 'Track ' + i,
          artist: 'Artist',
          duration: 90,
          filename: id + '.wav',
          path: join(profile.path, id + '.wav'),
          qualityChecked: true
        }
      ])
    ),
    lists: [
      { id: 'local', kind: 'local', title: 'Local', ids },
      {
        id: 'liked',
        kind: 'collection',
        title: 'Liked',
        ids: process.argv.includes('--rapid') ? [ids[1]] : []
      },
      { id: 'set1', kind: 'local', title: 'List', ids }
    ],
    current: ids[0],
    queue: ids.map((id) => ({ id, key: id })),
    prefs: {
      lock: false,
      miniClickThrough: false,
      miniHide: false,
      languageSystem: false,
      mute: true,
      autoCheckUpdates: false,
      autoResume: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false,
      followOS: false,
      language: en ? 'en' : 'zh',
      appearanceMode: en ? 'light' : 'dark'
    }
  })
)
writeFileSync(
  join(other.path, 'package.json'),
  JSON.stringify({ name: 'lightmusic-test-peer', main: 'main.cjs' })
)
writeFileSync(
  join(other.path, 'main.cjs'),
  `
  const {app,BrowserWindow}=require('electron')
  app.setPath('userData',__dirname)
  app.whenReady().then(()=>{
    const w=new BrowserWindow({backgroundColor:'#273a4d',show:false,autoHideMenuBar:true,webPreferences:{sandbox:true}})
    w.loadURL('data:text/html,<style>body{color:white;font:22px system-ui;padding:40px}</style>LightMusic / Alt%2BTab')
  })
`
)
const state = (el) =>
  el.evaluate((e) => {
    const style = getComputedStyle(e)
    const icon = e.querySelector('.control-icon')
    const play = e.querySelector('.hoverPlay')
    return {
      hover: e.matches(':hover'),
      focus: e.matches(':focus-visible'),
      style: [
        style.backgroundColor,
        style.color,
        style.translate,
        style.textDecorationLine,
        icon && getComputedStyle(icon).translate,
        play && getComputedStyle(play).opacity
      ]
    }
  })
const failures = []
let peer, app
try {
  peer = await electron.launch({
    env: { ...env, LIGHTMUSIC_PROFILE: other.path },
    args: [other.path, '--user-data-dir=' + other.path, '--mute-audio']
  })
  const witness = await target(peer, await peer.firstWindow(), 'peer')
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  const main = await target(app, w, 'main')
  const bounds = await app.evaluate(({ screen }) => {
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea
    return {
      x: x + 20,
      y: y + 20,
      width: Math.min(width - 150, process.env.LIGHTMUSIC_TEST_LANGUAGE === 'en' ? 930 : 1150),
      height: Math.min(height - 40, 730)
    }
  })
  await main.win.evaluate((w, b) => w.setBounds(b), bounds)
  await witness.win.evaluate((w, b) => w.setBounds({ ...b, width: b.width + 120 }), bounds)
  await idleDesktop()
  original = last = cursor()
  await witness.focus()
  await delay(180)
  const away = await witness.away()
  await until('witness edge', () => under(...away) === witness.hwnd)
  point(witness, away)
  await main.focus()
  await delay(360)
  console.log(
    'viewport',
    await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, document.documentElement.lang])
  )
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const side = w.locator('.library > aside')
  const tab = (zh, english) => side.getByRole('button', { name: en ? english : zh, exact: true })
  const queue = tab('播放队列', 'Play queue')
  const history = tab('播放历史', 'History')
  const list = side.locator('.playlist-nav').first()
  async function cycle(label, el, mode, t = main) {
    if (!active(t)) await t.focus()
    const page = t.page
    await el.waitFor()
    await el.scrollIntoViewIfNeeded()
    const xy = t === main ? await t.park() : await t.center()
    point(t, xy)
    await delay(320)
    const idle = await state(el)
    assert.ok(!idle.hover, 'Parking position intersects ' + label)
    await t.hover(el)
    await delay(320)
    const hot = await state(el)
    assert.notDeepEqual(hot.style, idle.style, label + ' no response to pointer')
    await page.evaluate(() => (window.changes.length = 0))
    if (mode === 'alt') await swap(t, witness)
    else if (mode === 'min') {
      await t.win.evaluate((b) => b.minimize())
      await until('native minimize', () => minimized(t.hwnd))
      await until('covered by peer', () => active(witness))
    } else await witness.focus()
    await until('browser blur', () => page.evaluate(() => !document.hasFocus()))
    point(witness, away)
    await delay(240)
    const covered = await state(el)
    if (mode === 'alt') await swap(witness, t)
    else await t.focus()
    await until('browser focus', () => page.evaluate(() => document.hasFocus()))
    await delay(420)
    const after = await state(el)
    const events = await page.evaluate(() => window.changes)
    const pass = !after.hover && JSON.stringify(after.style) === JSON.stringify(idle.style)
    console.log(label, mode, 'coveredHover', covered.hover, events.join(','), pass ? 'PASS' : 'FAIL')
    assert.ok(events.includes('blur') && events.includes('focus'))
    if (!pass) {
      console.log({ idle, hot, covered, after })
      failures.push(label)
    }
  }
  // Force repeated ownership changes. Keep checking the foreground on
  // every hop, including the handoff after a minimize animation.
  async function burst(label, minimize = false) {
    await w.evaluate(() => (window.changes.length = 0))
    const start = performance.now()
    for (let i = 0; i < 3; i++) {
      if (i === 1 && minimize) {
        guard()
        assert.ok(active(main), 'Lost focus before minimize')
        await main.win.evaluate((b) => b.minimize())
        await until('minimized into witness', () => minimized(main.hwnd) && active(witness))
      } else await swap(main, witness)
      await until('witness focus', () => witness.page.evaluate(() => document.hasFocus()))
      await until('player blur', () => w.evaluate(() => !document.hasFocus()))
      if (i === 0) point(witness, away)
      await delay(50)
      if (i === 1 && minimize) await main.focus()
      else await swap(witness, main)
      await until('player focus', () => w.evaluate(() => document.hasFocus()))
      await delay(50)
    }
    const events = await w.evaluate(() => window.changes)
    for (const type of ['blur', 'focus']) assert.ok(events.filter((e) => e === type).length >= 3, label)
    console.log(label, Math.round(performance.now() - start), 'ms', events.join(','))
  }
  if (process.argv.includes('--rapid')) {
    const menu = w.locator('.popup-menu').last()
    const hint = w.locator('.control-hint:popover-open')
    const trigger = w.locator('header button[data-tip="' + (en ? 'Main menu' : '主菜单') + '"]').first()
    await main.hover(trigger)
    await hint.waitFor()
    await burst('header tooltip')
    await hint.waitFor({ state: 'hidden' })
    assert.equal((await state(trigger)).hover, false)
    for (const kind of ['header', 'queue']) {
      if (kind === 'header') await trigger.click()
      else {
        await queue.click()
        await w.locator('.queue-entry').nth(2).click({ button: 'right' })
      }
      await menu.waitFor()
      await delay(250)
      await main.hover(menu.locator('button:enabled').first())
      await until('menu selection', () => menu.evaluate((e) => e.hasAttribute('data-pointing')))
      await burst(kind + ' menu', kind === 'queue')
      await menu.waitFor({ state: 'hidden' })
      assert.equal(await w.locator('.menu-highlight:visible').count(), 0)
    }
    for (const kind of ['command', 'settings']) {
      const isCommand = kind === 'command'
      if (isCommand) await w.keyboard.press('Control+k')
      else {
        await w.locator('header [data-icon=settings]').first().click()
        await w.locator('.pref-search input').fill(en ? 'play' : '播放')
      }
      const rows = w.locator(isCommand ? '.command-list [role=option]' : '.pref-results button')
      const current = () =>
        rows.evaluateAll(
          (els, sel) => els.findIndex((el) => el.matches(sel)),
          isCommand ? '[aria-selected=true]' : '.picked'
        )
      await rows.nth(3).waitFor()
      await w.keyboard.press('ArrowDown')
      await until('keyboard selection', async () => (await current()) === 1)
      await delay(280)
      await main.hover(rows.nth(3))
      await until('pointer preview', async () => (await current()) === 3)
      await burst(kind + ' selection', !isCommand)
      await until('key restored', async () => (await current()) === 1)
      assert.ok(!(await state(rows.nth(3))).hover)
      await w.keyboard.press('Escape')
      if (!isCommand) await w.keyboard.press('Escape')
      await rows.first().waitFor({ state: 'hidden' })
    }
    await w.locator('.effects-trigger:visible').first().click()
    const band = w.locator('.eq-point[data-band="2"]')
    await band.waitFor()
    await band.scrollIntoViewIfNeeded()
    await delay(350)
    await main.hover(band)
    const activeBand = w.locator('.eq [data-band="2"].hot')
    await activeBand.waitFor()
    await burst('equalizer', true)
    await activeBand.waitFor({ state: 'hidden' })
    assert.ok(!(await state(band)).hover)
    await w.keyboard.press('Escape')
    await band.waitFor({ state: 'hidden' })
    await send({ type: 'settings', patch: { style: 'lumiere' } })
    const lyricToast = w.locator('.folia-notice')
    await lyricToast.waitFor()
    await delay(300)
    await main.hover(lyricToast)
    const paused = () =>
      lyricToast.evaluate(
        (el) =>
          el.getAnimations({ subtree: true }).find((a) => a.id === 'folia-countdown')?.playState ===
          'paused'
      )
    await until('lyric pause', paused)
    await burst('lyric style')
    assert.equal(await paused(), false)
    await lyricToast.waitFor({ state: 'detached' })
    const notice = w.locator('.favorite-toast')
    await send({ type: 'favoriteRemove', keys: ['t:' + ids[1]] })
    await notice.locator('button').waitFor()
    await delay(300)
    await main.hover(notice)
    await burst('favorite undo', true)
    assert.equal((await state(notice)).hover, false)
    await notice.waitFor({ state: 'hidden', timeout: 9400 })
    console.log('Rapid recovery PASS')
  } else if (!process.argv.includes('--floats-only')) {
    await cycle('history', history, 'alt')
    await cycle('playlist', list, 'min')
    await queue.click()
    const row = w.locator('.queue-entry').nth(1)
    await cycle('queue', row, 'alt')
    await row.click({ button: 'right' })
    const menu = w.locator('.popup-menu').last()
    await menu.waitFor()
    await main.hover(menu.locator('button:enabled').first())
    await menu.locator('.menu-highlight').waitFor()
    await until('context highlight', () => menu.evaluate((m) => m.hasAttribute('data-pointing')))
    await main.win.evaluate((b) => b.minimize())
    await until('menu minimize', () => minimized(main.hwnd) && active(witness))
    point(witness, away)
    await main.focus()
    await menu.waitFor({ state: 'detached' })
    await delay(320)
    assert.equal(await w.locator('.menu-highlight:visible').count(), 0)
    assert.equal((await state(row)).hover, false)
    console.log('context min PASS')
    await list.click()
    await cycle('song', w.locator('.track.item[data-row]').nth(1), 'min')
    await w
      .getByRole('button', { name: en ? 'Settings' : '设置', exact: true })
      .first()
      .click()
    await w.locator('.pref-search input').fill(en ? 'short' : '快捷')
    await cycle('settings search', w.locator('.pref-search button'), 'alt')
    await w.keyboard.press('Escape')
    await w.keyboard.press('Escape')
    await w.locator('.pref-page').waitFor({ state: 'hidden' })
    await cycle('history', history, 'focus')
    const settings = (patch) => send({ type: 'settings', patch })
    const interrupt = async (label, el, preview) => {
      await el.scrollIntoViewIfNeeded()
      await delay(280)
      await main.hover(el)
      await until(label + ' preview', preview)
      await swap(main, witness)
      await until(
        'preview transfer',
        async () =>
          !(await w.evaluate(() => document.hasFocus())) &&
          (await witness.page.evaluate(() => document.hasFocus()))
      )
      point(witness, away)
      await delay(250)
      await swap(witness, main)
      await until('preview focus', () => w.evaluate(() => document.hasFocus()))
      await until(label + ' restore', async () => !(await preview()))
      assert.ok(!(await el.evaluate((e) => e.matches(':hover'))))
      console.log(label, 'alt PASS')
    }
    await settings({
      annualTabEnabled: true,
      persistentBack: true,
      coverTilt: true,
      coverBounce: false,
      followSystemMotion: false,
      reduce: false,
      memoryMonitor: true,
      memoryInterval: 1,
      memoryLogEnabled: false
    })
    await tab('听歌报告', 'Listening report').click()
    await w.locator('[data-range=week]').click()
    await w.locator('.report-date').click()
    const picker = w.locator('dialog.date-picker[open]')
    await interrupt(
      'week',
      picker.locator('[data-cell]:enabled').nth(13),
      async () => (await picker.locator('[data-preview]').count()) > 0
    )
    await w.keyboard.press('Escape')
    await picker.waitFor({ state: 'detached' })
    const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
    await click(en ? 'Settings' : '设置')
    await click(en ? 'Developer' : '开发者')
    await interrupt('memory', w.locator('.dev-monitor .dev-trend svg').first(), async () =>
      (await w.locator('.dev-monitor .dev-stats small').first().textContent()).includes(':')
    )
    await w.keyboard.press('Escape')
    await w.locator('.pref-page').waitFor({ state: 'hidden' })
    await settings({ cardMode: 'timed', cardSeconds: 2, cardOnHome: true })
    const card = w.locator('.song-card-bounds .song-card')
    await card.waitFor()
    await delay(300)
    await interrupt('song card', card, () => card.evaluate((e) => !e.hasAttribute('data-expired')))
    await settings({ cardMode: 'off' })
    await w.locator('button.open-cover').click()
    const cover = w.locator('.album .cover')
    await cover.waitFor()
    await delay(700)
    await interrupt('cover', cover, () => cover.evaluate((e) => !!e.style.transform))
    await w.locator('button.collapse').click()
    await cover.waitFor({ state: 'hidden' })
  }
  async function open(label, fn, selector) {
    const next = app.waitForEvent('window', { timeout: 6500 })
    await fn()
    const page = await next
    await page.locator(selector).waitFor()
    const t = await target(app, page, label)
    await delay(450)
    return t
  }
  const desk = await open('desk', () => send({ type: 'desktop' }), '.desk-reading')
  const reading = desk.page.locator('.desk-reading')
  const reset = desk.page.locator('.desk-reset-size')
  await desk.hover(reading)
  await desk.page.locator('.desktop.editing').waitFor()
  await desk.hover(reset)
  const text = reset.locator('span')
  await until('desk underline', () =>
    text.evaluate((e) => getComputedStyle(e).textDecorationLine === 'underline')
  )
  await desk.page.keyboard.press('Tab')
  await desk.focus()
  await main.focus()
  point(main, await main.center())
  await until('desk toolbar exit', () =>
    desk.page.evaluate(() => getComputedStyle(document.querySelector('.desk-tools')).opacity === '0')
  )
  console.log('desktop -> main PASS')
  await send({ type: 'desktop' })
  const strip = await open('strip', () => send({ type: 'island' }), '.music-island[data-mode="strip"]')
  const island = await open(
    'island',
    () => strip.page.locator('[data-action="expand"]').click(),
    '.island-cover'
  )
  const coverButton = island.page.locator('.island-cover')
  const artSize = () => coverButton.locator('img').evaluate((e) => getComputedStyle(e).scale)
  const idle = await artSize()
  await island.hover(coverButton)
  await delay(300)
  assert.notEqual(await artSize(), idle)
  await main.focus()
  point(main, await main.center())
  await delay(420)
  if (!island.page.isClosed() && (await island.win.evaluate((b) => b.isVisible()))) {
    assert.equal(await artSize(), idle)
  }
  console.log('island -> main PASS')
  await send({ type: 'island' })
  const mini = await open('mini', () => send({ type: 'mini' }), '.mini-strip')
  await cycle('mini time', mini.page.locator('.progress .time'), 'focus', mini)
  await mini.hover(mini.page.locator('.mini-strip'))
  await mini.page.locator('.mini-strip').click({ button: 'right' })
  await mini.page.locator('.mini-drawer').waitFor()
  const tools = mini.page.locator('.mini-tabs button:enabled').last()
  await tools.waitFor()
  await delay(420)
  assert.ok(active(mini), 'Mini panel lost focus before hover')
  await mini.hover(tools)
  await witness.focus()
  point(witness, away)
  await mini.focus()
  await delay(300)
  assert.equal(await mini.page.locator('.mini-tabs button:hover').count(), 0)
  await mini.page.locator('.mini-drawer').waitFor({ state: 'detached' })
  await mini.page.locator('.mini-art').click()
  await until('main restored', () => main.win.evaluate((b) => b.isVisible()))
  await main.focus()
  console.log('mini drawer -> peer -> main PASS')
  await app.evaluate(({ Tray }) => {
    const original = Tray.prototype.setToolTip
    Tray.prototype.setToolTip = function (tip) {
      globalThis.trayForTest = this
      Tray.prototype.setToolTip = original
      return original.call(this, tip)
    }
  })
  for (const language of en ? ['zh', 'en'] : ['en', 'zh'])
    await send({ type: 'settings', patch: { language } })
  const show = () => app.evaluate(() => globalThis.trayForTest.emit('right-click', {}))
  const tray = await open('tray', show, '.tray-menu')
  const record = tray.page.locator('.tray-open')
  const icon = tray.page.locator('.tray-record > .control-icon')
  const artist = tray.page.locator('.tray-byline .credit-person button').first()
  await tray.hover(artist)
  await until('artist hover', () =>
    artist.evaluate((e) => getComputedStyle(e).textDecorationLine === 'underline')
  )
  await delay(240)
  assert.equal(await icon.evaluate((e) => getComputedStyle(e).translate), 'none', 'artist is not open')
  await artist.press('Home')
  await tray.page.locator('.tray-open:focus-visible').waitFor()
  await until('artist keyboard handoff', () =>
    artist.evaluate((e) => getComputedStyle(e).textDecorationLine === 'none')
  )
  point(tray, await tray.center())
  await tray.hover(record)
  await until('tray hover', () => icon.evaluate((e) => getComputedStyle(e).translate !== 'none'))
  await witness.focus()
  await until('tray close', () => tray.win.evaluate((b) => !b.isVisible()))
  point(witness, away)
  await main.focus()
  point(main, await main.center())
  await show()
  await tray.page.locator('main:not(.closing)').waitFor()
  await delay(350)
  assert.equal((await state(record)).hover, false)
  assert.equal(await icon.evaluate((e) => getComputedStyle(e).translate), 'none')
  console.log('tray -> peer -> reopen PASS')
  await tray.page.keyboard.press('Escape')
  assert.deepEqual(failures, [])
} finally {
  try {
    await app?.close()
  } finally {
    await peer?.close()
    if (last && cursor().every((v, i) => v === last[i]) && free()) move(...original)
  }
}
