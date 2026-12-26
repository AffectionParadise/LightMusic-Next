// Explicit, interactive Windows test only. Never invoked by the offline suite.
// Run from the build root after compiling tests/helpers/display-fixture.cpp.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import koffi from 'koffi'

if (
  process.platform !== 'win32' ||
  process.arch !== 'x64' ||
  !process.argv.includes('--interactive-windows')
)
  throw Error('Requires opt-in interactive Windows x64 session')
const output = Number(process.argv.find((a) => a.startsWith('--display='))?.slice(10) ?? '0')
assert.ok(Number.isSafeInteger(output) && output >= 0)
const { sourceOf, probeFrames, displayOf, surf } = await import('../helpers/frame-probe.mjs')
const user = koffi.load('user32.dll')
const fn = (s) => user.func(s)
fn('int __stdcall SetProcessDpiAwarenessContext(intptr_t)')(-4)
const fg = fn('intptr_t __stdcall GetForegroundWindow()')
const activate = fn('int __stdcall SetForegroundWindow(intptr_t)')
const post = fn('int __stdcall PostMessageW(intptr_t,uint32,uintptr_t,intptr_t)')
const keyState = fn('int16 __stdcall GetAsyncKeyState(int)')
const sendInput = fn('uint32 __stdcall SendInput(uint32,void *,int)')
const isWindow = fn('int __stdcall IsWindow(intptr_t)')
const windowPID = fn('uint32 __stdcall GetWindowThreadProcessId(intptr_t,void*)')
const isMin = fn('int __stdcall IsIconic(intptr_t)')
const nameOf = fn('int __stdcall GetClassNameW(intptr_t,void*,int)')
const cloaked = koffi
  .load('dwmapi.dll')
  .func('int32 __stdcall DwmGetWindowAttribute(intptr_t,uint32,void*,uint32)')
const buffer = Buffer.alloc(256)
const same = (a, b) => BigInt(a) === BigInt(b)
const isShell = (h) => {
  const length = nameOf(h, buffer, 128)
  return /^(Progman|WorkerW|Shell_(Secondary)?TrayWnd|SHELLDLL_DefView)$/i.test(
    buffer.toString('utf16le', 0, 2 * length)
  )
}
const cloak = (h) => (cloaked(h, 14, buffer, 4) === 0 ? buffer.readUInt32LE() : -1)
const keys = {
  add: [91, 17, 68],
  remove: [91, 17, 115],
  left: [91, 17, 37],
  right: [91, 17, 39],
  desktop: [91, 68],
  alt: [18, 9]
}
function chord(which) {
  const order = keys[which]
  assert.ok(order)
  assert.ok(
    [16, 17, 18, 91, 92, 1, 2].every((k) => keyState(k) >= 0),
    'Physical modifier or pointer button in use'
  )
  const events = [...order, ...order.toReversed()]
  const data = Buffer.alloc(events.length * 40)
  events.forEach((vk, i) => {
    const off = i * 40
    data.writeUInt32LE(1, off)
    data.writeUInt16LE(vk, off + 8)
    data.writeUInt32LE((i >= order.length ? 2 : 0) | ([91, 37, 39].includes(vk) ? 1 : 0), off + 12)
  })
  const n = sendInput(events.length, data, 40)
  if (n && n < events.length) sendInput(order.length, data.subarray(order.length * 40), 40)
  assert.equal(n, events.length, 'Windows declined shell shortcut')
}
async function until(label, read, ms = 3400, interval = 55) {
  const end = performance.now() + ms
  do {
    const found = await read()
    if (found) return found
    await delay(interval)
  } while (performance.now() < end)
  throw Error('Missing confirmation for ' + label)
}
const helpers = new Set()
async function openHelper(index = 0, overlay = false) {
  const args = ['--lightmusic-display-test', String(index)]
  if (overlay) args.push('--passive-overlay')
  const child = spawn(resolve('display-fixture.exe'), args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit']
  })
  const lines = createInterface({ input: child.stdout })
  let response,
    sequence = 0
  lines.on('line', (line) => {
    response = JSON.parse(line)
    sequence++
  })
  child.on('error', (err) => console.error(err.code))
  const owns = () =>
    !!response &&
    child.exitCode === null &&
    !!windowPID(response.hwnd, buffer) &&
    buffer.readUInt32LE() === child.pid
  const api = {
    owns,
    get hwnd() {
      return response?.hwnd
    },
    async request(command = 'inspect') {
      const old = sequence
      assert.ok(owns(), 'Test window missing')
      const message = { enter: 10, leave: 11, inspect: 12, windowed: 14, borderless: 15, exclusive: 16 }[
        command
      ]
      assert.ok(message && post(response.hwnd, 0x8000 + message, 0, 0))
      return until(command, () => sequence !== old && response, 5500, 3)
    },
    async close() {
      if (owns()) post(response.hwnd, 16, 0, 0)
      await until('test application closed', () => child.exitCode !== null || child.signalCode !== null)
      helpers.delete(api)
    }
  }
  helpers.add(api)
  await until('native witness', () => response)
  return api
}
const at = fn('intptr_t __stdcall WindowFromPoint(int64_t)')
const root = fn('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
const place = fn('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
const showWindow = fn('int __stdcall ShowWindow(intptr_t,int)')
const outputAt = fn('intptr_t __stdcall MonitorFromPoint(int64_t,uint32)')
const movePointer = fn('int __stdcall SetCursorPos(int,int)')
const pointer = fn('int __stdcall GetCursorPos(void*)')
const rect = fn('int __stdcall GetWindowRect(intptr_t,void*)')
const pos = () => {
  assert.ok(pointer(buffer))
  return [buffer.readInt32LE(), buffer.readInt32LE(4)]
}
const center = (h) => {
  assert.ok(rect(h, buffer))
  return [0, 4].map((i) => Math.floor((buffer.readInt32LE(i) + buffer.readInt32LE(i + 8)) / 2))
}
function hit(x, y) {
  buffer.writeInt32LE(x)
  buffer.writeInt32LE(y, 4)
  return root(at(buffer.readBigInt64LE()), 2)
}
// Click only the blank client area of the test program. Never click a
// foreign window or an unknown control, even if the desktop changed.
async function selectHelper(h) {
  assert.ok([...helpers].some((helper) => helper.hwnd === h && helper.owns()) && !isMin(h))
  const old = pos()
  const [x, y] = center(h)
  buffer.writeInt32LE(x)
  buffer.writeInt32LE(y, 4)
  assert.ok(outputAt(buffer.readBigInt64LE(), 0), 'Test window is off screen')
  if (!same(hit(x, y), h)) place(h, -1, 0, 0, 0, 0, 0x13)
  try {
    await delay(60)
    assert.ok(!isMin(h) && same(hit(x, y), h), 'Witness is obstructed')
    assert.ok(movePointer(x, y))
    await delay(40)
    assert.deepEqual(pos(), [x, y])
    assert.ok(same(hit(x, y), h) && keyState(1) >= 0 && !isMin(h), 'Witness covered during activation')
    const input = Buffer.alloc(80)
    input.writeUInt32LE(2, 20)
    input.writeUInt32LE(4, 60)
    assert.equal(sendInput(2, input, 40), 2)
    await delay(65)
  } finally {
    if (pos().every((v, i) => v === [x, y][i])) movePointer(...old)
    place(h, -2, 0, 0, 0, 0, 0x13)
  }
}
const present = async (h) => {
  // A shell overlay or a DXGI interruption can minimize the fixture.
  // Never move the pointer to Windows' minimized-window sentinel.
  assert.ok([...helpers].some((helper) => helper.hwnd === h && helper.owns()))
  if (isMin(h)) {
    showWindow(h, 9) // SW_RESTORE
    await until('test window restored', () => !isMin(h))
  }
  if (!same(fg(), h)) {
    activate(h)
    await delay(140)
    if (!same(fg(), h)) await selectHelper(h)
  }
  await until('foreground', () => same(fg(), h))
}
const known = (d) => d && !/^0+$/.test(d)
const lastInput = fn('int __stdcall GetLastInputInfo(void *)')
const ticks = koffi.load('kernel32.dll').func('uint32 __stdcall GetTickCount()')
await until(
  'idle input before interactive test',
  () => {
    buffer.writeUInt32LE(8)
    return lastInput(buffer) && (ticks() - buffer.readUInt32LE(4)) >>> 0 > 5000
  },
  30000
)
const home = fg()
let original,
  station,
  temporary = false,
  stationId
const reports = []
async function switchDesk(toTest, openMenu) {
  const from = toTest ? original : station
  const to = toTest ? station : original
  assert.ok(
    (await from.request()).current && !(await to.request()).current,
    'Unexpected desktop before switching'
  )
  if (openMenu) await openMenu()
  else await present(from.hwnd)
  chord(toTest ? 'right' : 'left')
  await until('desktop switch', async () => !(await from.request()).current && (await to.request()).current)
  await delay(530)
  assert.equal(cloak(from.hwnd) > 0, true, 'Old desktop still visible')
  assert.equal(cloak(to.hwnd), 0, 'Destination cloaked')
  console.log('PASS virtual desktop', toTest ? 'to test' : 'to original')
}
async function begin() {
  original = await openHelper()
  await delay(260)
  const before = await original.request()
  assert.ok(before.current && known(before.desktop), 'Cannot identify the current virtual desktop')
  assert.ok(output < before.outputs, 'Requested display not connected')
  await present(original.hwnd)
  chord('add')
  await until('temporary desktop', async () => !(await original.request()).current)
  temporary = true
  await delay(560)
  station = await openHelper(output)
  console.log('active output', output, 'of', before.outputs)
  await delay(260)
  const active = await station.request()
  assert.ok(active.current && known(active.desktop) && active.desktop !== before.desktop)
  stationId = active.desktop
  await present(station.hwnd)
  console.log('PASS temporary desktop and independent app')
}
async function cleanup() {
  try {
    if (temporary && stationId) {
      if ((await original.request()).current) await switchDesk(true)
      const active = await station.request()
      assert.ok(
        active.current && active.desktop === stationId && !(await original.request()).current,
        'Refuse to close an unverified desktop'
      )
      if (process.argv.includes('--check-minimized-cleanup') && station.owns()) {
        showWindow(station.hwnd, 6) // SW_MINIMIZE
        await until('minimized witness', () => isMin(station.hwnd))
      }
      await present(station.hwnd)
      const final = await station.request()
      assert.ok(
        final.current && final.desktop === stationId && !isMin(station.hwnd) && same(fg(), station.hwnd),
        'Unexpected desktop or foreground before cleanup'
      )
      chord('remove')
      await until('original desktop', async () => !!(await original.request()).current)
      await delay(550)
      temporary = false
      console.log('PASS original desktop restored')
    }
  } finally {
    for (const helper of helpers)
      await helper.close().catch(() => {
        console.error('fixture close failed')
        process.exitCode = 1
      })
    if (home && isWindow(home) && !temporary && !isMin(home) && !same(fg(), home)) activate(home)
    await delay(300)
    console.log(
      'cleanup',
      JSON.stringify({ temporary, frontReturned: same(home, fg()), remaining: helpers.size })
    )
    if (temporary || helpers.size) process.exitCode = 1
  }
}
try {
  await begin()
  if (process.argv.includes('--preflight')) {
    await switchDesk(false)
    await switchDesk(true)
  } else {
    await exercise()
  }
} finally {
  await cleanup()
}

async function exercise() {
  const { _electron: electron } = await import('playwright')
  const { mkdtempDisposableSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { sample } = await import('../helpers/hls-sample.mjs')
  using profile = mkdtempDisposableSync(resolve(tmpdir(), 'lightmusic-foreground-'))
  sample(profile.path)
  const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'visible', LIGHTMUSIC_PROFILE: profile.path }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const style = fn('int32 __stdcall GetWindowLongW(intptr_t,int)')
  const shown = fn('int __stdcall IsWindowVisible(intptr_t)')
  const ids = { witness: station.hwnd },
    refs = {},
    pages = {}
  const widgets = ['desk', 'strip', 'card', 'pip']
  let role = 'main'
  const playerRoles = () => [role, ...widgets]
  const knownRole = (h) =>
    Object.keys(ids).find((r) => same(ids[r], h)) || (isShell(h) ? 'shell' : h ? 'other' : 'none')
  const box = (h) => (rect(h, buffer) ? [0, 4, 8, 12].map((i) => buffer.readInt32LE(i)) : [])
  const visible = (h) => !!h && !!shown(h) && !isMin(h) && cloak(h) === 0
  const obstruction = (h, target = hit(...center(h))) => {
    if (knownRole(target) !== 'other') return knownRole(target)
    const len = nameOf(target, buffer, 128)
    const kind = buffer.toString('utf16le', 0, len * 2)
    const source = sourceOf(target)
    const bounds = box(target)
    const panel = displayOf(h)
    return {
      source,
      shellClass: source === 'explorer.exe' && /^[\w.-]{1,64}$/.test(kind) ? kind : undefined,
      fullPanel: bounds.length === 4 && bounds.every((v, i) => Math.abs(v - panel[i]) <= 1),
      category:
        /^(VirtualDesktopHotkeySwitcher|Windows\.UI\.Core\.CoreWindow|XamlExplorerHostIslandWindow|ControlCenterWindow|TopLevelWindowForOverflowXamlIsland)$/i.test(
          kind
        )
          ? 'shell-overlay'
          : /^Chrome_WidgetWin/.test(kind)
            ? 'chromium'
            : 'unidentified',
      own: !!windowPID(target, buffer) && buffer.readUInt32LE() === app.process().pid,
      pinned: !!(style(target, -20) & 8)
    }
  }
  const state = (key) => {
    const h = ids[key]
    if (!h || !isWindow(h)) return 'closed'
    if (!shown(h)) return 'hidden'
    if (isMin(h)) return 'min'
    if (cloak(h)) return 'away'
    return (style(h, -20) & 8 ? 'pin/' : 'normal/') + knownRole(hit(...center(h)))
  }
  const check = (ok, tag, data) => {
    if (!ok) reports.push(role + ' ' + tag)
    console.log(ok ? 'PASS' : 'FAIL', role, tag, data ? JSON.stringify(data) : '')
  }
  const label = (tag) => {
    console.log(
      'STATE',
      role,
      tag,
      'front=' + knownRole(fg()),
      Object.keys(ids)
        .map((k) => k + '=' + state(k))
        .join(' ')
    )
    for (const k of playerRoles())
      if (state(k).endsWith('/other')) console.log('obstruction', k, obstruction(ids[k]))
  }
  // Check transient covers between checkpoints too. Only emit the category
  // on a new hit. Do not retain identities of other applications.
  let lastCover, since, observation
  const sampleCover = (h, top, sustained) => {
    const [l, t, r, b] = box(h)
    let points = 0
    for (const x of [0.2, 0.5, 0.8])
      for (const y of [0.2, 0.5, 0.8]) {
        if (same(hit(Math.floor(l + x * (r - l)), Math.floor(t + y * (b - t))), top)) points++
      }
    return {
      ...obstruction(h, top),
      points,
      sustained,
      pipPinned: !!(style(h, -20) & 8),
      foreground: same(top, fg()),
      transparent: !!(style(top, -20) & 32)
    }
  }
  const audit = setInterval(() => {
    const h = ids.pip
    const top = h && isWindow(h) && visible(h) ? hit(...center(h)) : 0
    if (lastCover && !same(lastCover, top)) {
      console.log('PiP cover ended', Math.round(performance.now() - since), top ? knownRole(top) : 'hidden')
      lastCover = observation = undefined
    }
    if (!lastCover && top && knownRole(top) === 'other') {
      lastCover = top
      since = performance.now()
      observation = sampleCover(h, top, false)
      console.log('transient PiP cover', JSON.stringify(observation))
    } else if (lastCover && !observation.sustained && performance.now() - since >= 1000) {
      observation = sampleCover(h, top, true)
      console.log('sustained PiP cover', JSON.stringify(observation))
    }
  }, 32)
  const register = async (key, page) => {
    refs[key] = await app.browserWindow(page)
    pages[key] = page
    ids[key] = await refs[key].evaluate((w) => {
      const b = w.getNativeWindowHandle()
      w.sequence = []
      for (const name of ['focus', 'blur', 'show', 'hide', 'restore', 'minimize'])
        w.on(name, () => w.sequence.push(name))
      return Number(b.length === 8 ? b.readBigUInt64LE() : b.readUInt32LE())
    })
  }
  const create = async (key, action, selector) => {
    const incoming = app.waitForEvent('window', { timeout: 11000 })
    await action()
    const p = await incoming
    await p.locator(selector).first().waitFor({ timeout: 7500 })
    await register(key, p)
    await delay(370)
  }
  const focus = async (key) => {
    await refs[key].evaluate((w) => {
      if (w.isMinimized()) w.restore()
      if (!w.isVisible()) w.show()
      w.focus()
    })
    if (!same(fg(), ids[key])) activate(ids[key])
    await until('focused ' + key, () => same(fg(), ids[key]))
    await delay(160)
  }
  const openTray = async () => {
    const open = () => app.evaluate(() => globalThis.trayFixture.emit('right-click', {}))
    if (!pages.tray || pages.tray.isClosed()) await create('tray', open, '.tray-open')
    else {
      await open()
      await delay(360)
    }
    check(visible(ids.tray) && same(fg(), ids.tray), 'tray opened and focused', state('tray'))
  }
  const openIslandMenu = async () => {
    await create(
      'islandMenu',
      () => pages.card.locator('[data-action=position]').click(),
      '.island-position-menu'
    )
    check(visible(ids.islandMenu) && same(fg(), ids.islandMenu), 'island menu focused', state('islandMenu'))
  }
  const guarded = (key) => {
    const current = knownRole(fg())
    assert.ok(current !== 'other' && current !== 'none', 'Unrelated window in foreground before ' + key)
    chord(key)
  }
  const saved = () => Object.fromEntries(playerRoles().map((k) => [k, box(ids[k])]))
  const validate = (tag, previous) => {
    label(tag)
    const missing = playerRoles().filter((k) => !visible(ids[k]))
    const shifted = playerRoles().filter((k) =>
      box(ids[k]).some((v, i) => Math.abs(previous[k][i] - v) > 3)
    )
    const pinLoss = playerRoles().filter((k) => k !== 'main' && !(style(ids[k], -20) & 8))
    check(!missing.length, tag + ' visible', missing)
    check(!shifted.length, tag + ' placement', shifted)
    check(!pinLoss.length, tag + ' layers', pinLoss)
    check(!visible(ids.tray) && knownRole(fg()) !== 'tray', tag + ' no stale menu focus')
    check(same(hit(...center(ids.pip)), ids.pip), tag + ' PiP center restored', obstruction(ids.pip))
  }
  const trace = async (ms) => {
    let t = performance.now()
    const frames = []
    while (performance.now() - t < ms) {
      frames.push({
        t: Math.round(performance.now() - t),
        front: knownRole(fg()),
        ...Object.fromEntries(playerRoles().map((k) => [k, state(k)]))
      })
      await delay(12)
    }
    return frames
  }
  const changes = (frames, key) =>
    frames.filter((f, i) => !i || f[key] !== frames[i - 1][key]).map((f) => f.t + '=' + f[key])
  const desktop = async (withTray) => {
    await focus(role)
    const initial = saved()
    if (withTray) await openTray()
    guarded('desktop')
    const off = await trace(970)
    label('Win+D')
    check(isMin(ids.witness) && isShell(fg()), 'Win+D reached shell', changes(off, 'front'))
    check(!visible(ids.tray), 'menu dismissed on desktop')
    for (const k of ['desk', 'pip', 'strip', 'card'])
      check(visible(ids[k]) && same(hit(...center(ids[k])), ids[k]), k + ' above desktop', changes(off, k))
    if (!isShell(fg())) throw Error('Desktop was not foreground before restoration')
    chord('desktop')
    const on = await trace(1200)
    check(!isMin(ids.witness), 'Win+D restored reference', changes(on, 'front'))
    console.log('island samples', changes(on, 'strip'), changes(on, 'card'))
    validate('Win+D return', initial)
  }
  const alt = async () => {
    await present(station.hwnd)
    await focus(role)
    const initial = saved()
    guarded('alt')
    const off = await trace(800)
    check(same(fg(), station.hwnd), 'Alt+Tab to external', changes(off, 'front'))
    if (same(fg(), station.hwnd)) {
      guarded('alt')
      const on = await trace(900)
      check(same(fg(), ids[role]), 'Alt+Tab to player', changes(on, 'front'))
    }
    validate('Alt+Tab return', initial)
  }
  const virtual = async (withTray = false, withIsland = false) => {
    await focus(role)
    const initial = saved()
    const events = async () =>
      await Promise.all(playerRoles().map((k) => refs[k].evaluate((w) => w.sequence.splice(0))))
    if (withIsland) await focus('card')
    await events()
    await switchDesk(false, withTray ? openTray : withIsland ? openIslandMenu : undefined)
    label('other virtual desktop')
    console.log(
      'cloaking',
      JSON.stringify(Object.fromEntries(Object.keys(ids).map((k) => [k, cloak(ids[k])])))
    )
    if (withIsland)
      check(!visible(ids.islandMenu), 'virtual desktop dismissed island menu', state('islandMenu'))
    if (withTray) check(!visible(ids.tray), 'virtual desktop dismissed tray', state('tray'))
    if (withIsland || withTray)
      check(!['tray', 'islandMenu'].includes(knownRole(fg())), 'no menu foreground on other desktop')
    const visibleElsewhere = playerRoles().filter((k) => visible(ids[k]))
    check(!visibleElsewhere.length, 'not visible on other desktop', visibleElsewhere)
    await switchDesk(true)
    await delay(540)
    validate('virtual return', initial)
    const lifecycle = (await events()).map((row) =>
      row.filter((event) => event === 'hide' || event === 'show')
    )
    check(!lifecycle.some((row) => row.length), 'no visibility churn on desktop change', lifecycle)
    check(!widgets.some((k) => same(fg(), ids[k])), 'virtual return passive')
  }
  async function trayAlt() {
    await present(station.hwnd)
    await focus(role)
    await openTray()
    guarded('alt')
    const samples = await trace(800)
    check(
      !visible(ids.tray) && knownRole(fg()) !== 'tray',
      'Alt+Tab dismissed menu',
      changes(samples, 'front')
    )
    // Emulate an activation request which loses the foreground to another program.
    await present(station.hwnd)
    await app.evaluate(() => globalThis.trayFixture.emit('right-click', {}))
    await delay(400)
    const activated = same(fg(), ids.tray)
    if (activated) await present(station.hwnd)
    await delay(350)
    check(!visible(ids.tray), 'no abandoned background menu', { activated, state: state('tray') })
  }
  const exclusive = async (useAlt) => {
    await focus(role)
    const initial = saved()
    await present(station.hwnd)
    playerRoles().forEach((k, i) => assert.ok(post(station.hwnd, 0x8000 + 13, i, ids[k])))
    const start = await station.request('enter')
    const samples = await trace(1370)
    const status = await station.request()
    const stats = {
      entered: start.exclusive,
      result: start.hr,
      fullscreen: status.exclusive,
      frames: status.frames,
      present: status.hr,
      overlap: status.overlap,
      foreign: status.foreign,
      lost: status.lost
    }
    label('DXGI')
    const full = start.exclusive && status.exclusive && status.frames > 0 && status.hr === '00000000'
    check(full, 'DXGI exclusive and presenting', stats)
    if (full) {
      const [x, y, r, b] = displayOf(station.hwnd)
      const local = playerRoles().filter((k) => {
        const [a, c] = center(ids[k])
        return a >= x && a < r && c >= y && c < b
      })
      const blocked = local.filter((k) => !same(hit(...center(ids[k])), station.hwnd))
      check(
        local.length > 0 && status.overlap === 0 && status.lost === 0,
        'all successful Presents retained fullscreen',
        stats
      )
      check(status.foreign === 0, 'external obstruction during Present', status.foreign)
      for (const k of playerRoles().filter((k) => k !== 'main' && !local.includes(k)))
        check(same(hit(...center(ids[k])), ids[k]), k + ' unaffected on other monitor', obstruction(ids[k]))
      check(!blocked.length, 'fullscreen unobscured', blocked)
      const flicker = {}
      for (const key of playerRoles()) {
        const history = changes(samples, key)
        if (history.length > 1) flicker[key] = history
      }
      console.log('DXGI layer changes', JSON.stringify(flicker))
      check(
        samples.every((f) => f.front === 'witness'),
        'fullscreen foreground retained',
        changes(samples, 'front')
      )
      if (useAlt && same(fg(), station.hwnd)) {
        chord('alt')
        await delay(940)
        const after = await station.request()
        check(!after.exclusive && same(fg(), ids[role]), 'Alt+Tab out of exclusive', knownRole(fg()))
      }
    }
    const ended = await station.request('leave')
    check(!ended.exclusive, 'released fullscreen')
    await delay(850)
    validate('DXGI return', initial)
  }
  try {
    const main = await app.firstWindow()
    await main.locator('main').waitFor({ timeout: 13000 })
    await register('main', main)
    const send = (c) => main.evaluate((c) => window.light.send(c), c)
    const set = (patch) => send({ type: 'settings', patch })
    await app.evaluate(
      ({ dialog, Tray }, path) => {
        const old = Tray.prototype.setToolTip
        Tray.prototype.setToolTip = function (...args) {
          globalThis.trayFixture = this
          Tray.prototype.setToolTip = old
          return old.apply(this, args)
        }
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
      },
      resolve(profile.path, 'sample.mp4')
    )
    await set({
      language: 'en',
      hideDeskVideo: false,
      deskTop: true,
      miniTop: true,
      miniHide: false,
      miniSkipTaskbar: false,
      autoCheckUpdates: false,
      videoMode: 'repeat',
      videoHideMs: 0,
      reduce: false,
      minimizeToTray: false,
      hideTaskbarIcon: false
    })
    await set({ language: 'zh' })
    assert.match(await send({ type: 'files' }), /已添加/)
    await main.locator('[data-track]').first().dblclick({ timeout: 8000 })
    await main.waitForFunction(
      () => document.querySelector('.video video')?.currentTime > 0.15,
      undefined,
      { timeout: 10000 }
    )
    await main.getByRole('button', { name: '暂停', exact: true }).first().click()
    await create('pip', () => main.locator('.video-pip-trigger').click(), '.pip-player')
    // Keep the other surfaces on their initial monitor when testing an
    // exclusive swap chain on a secondary output.
    const [x, y, r, b] = displayOf(station.hwnd)
    if (String(displayOf(ids.pip)) !== String([x, y, r, b])) {
      const dest = await app.evaluate(
        ({ screen }, point) => {
          const d = screen.getDisplayNearestPoint(screen.screenToDipPoint(point))
          return { x: d.workArea.x + 32, y: d.workArea.y + 32 }
        },
        { x: Math.floor((x + r) / 2), y: Math.floor((y + b) / 2) }
      )
      await refs.pip.evaluate((w, p) => w.setPosition(p.x, p.y), dest)
      await delay(460)
      assert.deepEqual(displayOf(ids.pip), [x, y, r, b], 'PiP must be on selected DXGI output')
    }
    await create('desk', () => send({ type: 'desktop' }), '.desk-reading')
    await create('strip', () => send({ type: 'island' }), '[data-mode=strip]')
    await create('card', () => pages.strip.locator('[data-action=expand]').click(), '[data-mode=wide]')
    const session = await main.evaluate(async () => (await window.light.initial()).session)
    const nativeGame = process.argv.includes('--native-game')
    const modes = nativeGame && process.argv.includes('--mini-only') ? ['mini'] : ['main', 'mini']
    for (const mode of modes) {
      role = mode
      if (role === 'mini') await create('mini', () => send({ type: 'mini' }), '.mini-strip')
      label('initial')
      if (nativeGame || process.argv.includes('--frames') || process.argv.includes('--surf')) {
        const api = {
          ids,
          station,
          role,
          playerRoles,
          focus,
          saved,
          validate,
          box,
          center,
          hit,
          same,
          fg,
          knownRole,
          check,
          present,
          place,
          guarded,
          until,
          obstruction,
          openTray,
          visible
        }
        if (nativeGame) {
          const { gameModes } = await import('../helpers/game-modes.mjs')
          await gameModes({
            ...api,
            post,
            style,
            activate,
            sampleCover,
            coverProbe: () => observation,
            openOverlay: () => openHelper(output, true)
          })
        } else {
          await virtual(true)
          await probeFrames(api)
          await exclusive(role === 'mini')
          if (process.argv.includes('--surf')) await surf(api)
        }
      } else {
        await desktop(false)
        await alt()
        await virtual()
        await desktop(true)
        await exclusive(role === 'mini')
        await trayAlt()
        const hide = role === 'mini' ? 'miniSkipTaskbar' : 'hideTaskbarIcon'
        await set({ [hide]: true })
        await delay(300)
        await virtual(true)
        await set({ [hide]: false })
        if (role === 'main') await virtual(false, true)
      }
      check(
        await main.evaluate(async (id) => {
          const state = await window.light.initial()
          return state.session === id && !state.playing
        }, session),
        'paused video and original session'
      )
    }
    await send({ type: 'main' })
    await delay(450)
    check(visible(ids.main) && !visible(ids.mini), 'main restored alone')
  } finally {
    clearInterval(audit)
    await app.close()
  }
  assert.deepEqual(reports, [])
}
