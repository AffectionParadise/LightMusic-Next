// Explicit, attended Windows desktop test. Uses OS input, not DOM events.
// Only start a gesture on the tested HWND with the expected native hit code.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir, release } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { _electron as electron } from 'playwright'
import { desktopProbe } from '../helpers/main-corner-scan.mjs'

if (process.platform !== 'win32') process.exit(0)
assert(
  process.argv.includes('--native-pointer'),
  'This test moves the desktop mouse. Supply --native-pointer on a reserved desktop.'
)
const { checkRegion } = await import('../helpers/window-region.mjs')
const user = koffi.load('user32.dll')
const ctx = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const get = user.func('int __stdcall GetCursorPos(void*)')
const set = user.func('int __stdcall SetCursorPos(int,int)')
const pressed = user.func('int16 __stdcall GetAsyncKeyState(int)')
const down = user.func('void __stdcall mouse_event(uint32,uint32,uint32,uint32,uintptr_t)')
const foreground = user.func('uintptr_t __stdcall GetForegroundWindow()')
const target = user.func('uintptr_t __stdcall WindowFromPoint(int64)')
const root = user.func('uintptr_t __stdcall GetAncestor(uintptr_t,uint32)')
const send = user.func('intptr_t __stdcall SendMessageW(uintptr_t,uint32,uintptr_t,intptr_t)')
const rect = user.func('int __stdcall GetWindowRect(uintptr_t,void*)')
const client = user.func('int __stdcall GetClientRect(uintptr_t,void*)')
const origin = user.func('int __stdcall ClientToScreen(uintptr_t,void*)')
const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
const region = user.func('int __stdcall GetWindowRgnBox(uintptr_t,void*)')
const monitor = user.func('uintptr_t __stdcall MonitorFromWindow(uintptr_t,uint32)')
const info = user.func('int __stdcall GetMonitorInfoW(uintptr_t,void*)')
const data = Buffer.alloc(16)
const point = Buffer.alloc(8)
const cursor = () => {
  assert(get(point))
  return [point.readInt32LE(), point.readInt32LE(4)]
}
const old = ctx(-4n)
let expected = cursor()
const initial = expected
const verify = () => {
  assert.deepEqual(cursor(), expected, 'Pointer moved outside the test, stopping')
  assert(![2, 4, 16, 17, 18, 27, 91, 92].some((k) => pressed(k) < 0), 'User input detected')
}
const move = (x, y) => {
  verify()
  assert(set(x, y))
  expected = [x, y]
  verify()
}
const scan = desktopProbe()
const failures = []
async function run(mode) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-pointer-'))
  const prefs = {
    playerMaterial: mode === 'transparent' ? 'transparent' : 'follow',
    mainCornerCompatibility: mode === 'compat',
    autoCheckUpdates: false,
    hotSearch: false,
    suggest: false,
    autoResume: false,
    onlineLyrics: false,
    language: 'zh',
    reduce: true
  }
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({ version: 1, data: {}, lists: [], prefs })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  try {
    const page = await app.firstWindow()
    await page.locator('main').waitFor()
    const w = await app.browserWindow(page)
    const displays = await app.evaluate(({ screen }) =>
      screen.getAllDisplays().map((d) => ({
        primary: d.id === screen.getPrimaryDisplay().id,
        scale: d.scaleFactor,
        area: d.workArea
      }))
    )
    const home = displays.find((d) => d.primary)
    const other = displays.find((d) => d.scale !== home.scale)
    if (process.argv.includes('--require-cross-screen'))
      assert(other, 'Need two monitors at different scales')
    const hwnd = Number(
      await w.evaluate(async (b, area) => {
        const h = b.getNativeWindowHandle()
        b.transcript = []
        for (const msg of [0x231, 0x232, 0x2e0])
          b.hookWindowMessage(msg, (wp) => b.transcript.push(msg === 0x2e0 ? wp.readUInt16LE(0) : msg))
        b.setBounds({
          x: area.x + Math.floor((area.width - 760) / 2),
          y: area.y + Math.floor((area.height - 530) / 2),
          width: 760,
          height: 530
        })
        // Put a contrast board behind the isolated HWND so a transparent
        // cutout can be distinguished from an opaque black corner.
        b.board = new b.constructor({
          show: false,
          frame: false,
          focusable: false,
          skipTaskbar: true,
          hasShadow: false,
          backgroundColor: '#27cf50',
          width: 830,
          height: 600
        })
        await b.board.loadURL('data:text/html,<style>html{background:%2327cf50}</style>')
        b.board.setPosition(
          area.x + Math.floor((area.width - 830) / 2),
          area.y + Math.floor((area.height - 600) / 2)
        )
        b.board.setOpacity(1)
        b.board.showInactive()
        b.moveTop()
        b.show()
        b.focus()
        return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
      }, home.area)
    )
    const boardH = Number(
      await w.evaluate((b) => {
        const h = b.board.getNativeWindowHandle()
        return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
      })
    )
    const place = user.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32)')
    assert(place(boardH, hwnd, 0, 0, 0, 0, 0x13))
    const frame = () => {
      assert(rect(hwnd, data))
      const x = data.readInt32LE(),
        y = data.readInt32LE(4)
      return [x, y, data.readInt32LE(8) - x, data.readInt32LE(12) - y]
    }
    const content = () => {
      assert(client(hwnd, data))
      assert(origin(hwnd, point.fill(0)))
      return [point.readInt32LE(), point.readInt32LE(4), data.readInt32LE(8), data.readInt32LE(12)]
    }
    const owner = (x, y) => {
      point.writeInt32LE(x)
      point.writeInt32LE(y, 4)
      return Number(root(target(point.readBigInt64LE()), 2)) === hwnd
    }
    const hit = (x, y) => Number(send(hwnd, 0x84, 0, (y << 16) | (x & 65535)))
    const start = (code) => {
      const [x, y, w, h] = frame()
      const [cx, cy, cw] = content()
      const scale = dpi(hwnd) / 96
      if (code === 2) {
        for (const pct of [0.5, 0.4, 0.3, 0.15, 0.6, 0.1]) {
          const px = cx + Math.floor(cw * pct),
            py = cy + Math.floor(24 * scale)
          if (owner(px, py) && hit(px, py) === code) return [px, py]
        }
      } else {
        const sx = [10, 13, 16].includes(code) ? -1 : [11, 14, 17].includes(code) ? 1 : 0
        const sy = [12, 13, 14].includes(code) ? -1 : [15, 16, 17].includes(code) ? 1 : 0
        for (let i = 2; i <= Math.ceil(scale * 16); i++)
          for (let j = 2; j <= Math.ceil(scale * 16); j++) {
            const px = x + (sx < 0 ? i : sx > 0 ? w - 1 - i : w >> 1)
            const py = y + (sy < 0 ? j : sy > 0 ? h - 1 - j : h >> 1)
            if (owner(px, py) && hit(px, py) === code) return [px, py]
          }
      }
      throw Error(mode + ' missing live hit ' + code + ' at ' + frame())
    }
    const stats = { frames: 0, white: 0, black: 0, seams: 0, stale: 0 }
    const sample = (label) => {
      const box = content()
      const bands = scan.sample(box)
      if (label === 'ready') {
        expect(scan.cleanMargins(box), 'exposed non-client frame')
        const corners = scan.corners(box, dpi(hwnd) / 96)
        console.log('desktop corners', corners)
        for (const corner of corners)
          expect(corner.outside && corner.inside && corner.error <= 2.5, 'corner ' + JSON.stringify(corner))
      }
      if (content().some((v, i) => v !== box[i])) return
      stats.frames++
      if (bands.some(([white]) => white > 95)) {
        stats.white++
        console.log('WHITE', label, box, JSON.stringify(bands))
      }
      if (bands.some(([, dark]) => dark > 95)) {
        stats.black++
        console.log('BLACK', label, box, JSON.stringify(bands))
      }
      if (bands.some(([, , contrast]) => contrast > 95)) {
        if (stats.seams < 4) console.log('seam', label, box, JSON.stringify(bands))
        stats.seams++
      }
      if (region(hwnd, data) === 3) {
        const right = data.readInt32LE(8),
          bottom = data.readInt32LE(12)
        const [x, y] = frame()
        if (right < box[0] - x + box[2] || bottom < box[1] - y + box[3]) {
          stats.stale++
          if (stats.stale <= 3) console.log(mode, label, 'clipped', box, frame(), right, bottom)
        }
      }
    }
    const expect = (value, label) => {
      if (!value) failures.push(mode + ' ' + label)
    }
    const drag = async (code, travel, steps = 8, hold = 0) => {
      const from = start(code)
      const dest = travel(from)
      const label = code === 2 ? 'move' : 'edge ' + code
      const begin = await w.evaluate((b) => b.transcript.length)
      const guard = () => assert.equal(Number(foreground()), hwnd, 'Foreground changed')
      const snapAssist = await w.evaluate((b) => b.isSnapped())
      if (!snapAssist) guard()
      assert(pressed(1) >= 0)
      move(...from)
      await delay(50)
      verify()
      if (!snapAssist) guard()
      assert(pressed(1) >= 0 && owner(...from) && hit(...from) === code, 'Target changed before press')
      down(2, 0, 0, 0, 0)
      try {
        await delay(45)
        for (let step = 1; step <= steps; step++) {
          guard()
          if (pressed(1) >= 0) throw Error('Button released')
          move(...from.map((v, i) => Math.round(v + ((dest[i] - v) * step) / steps)))
          await delay(19)
          sample(label)
        }
        if (hold) await delay(hold)
        verify()
      } finally {
        down(4, 0, 0, 0, 0)
      }
      await delay(hold ? 550 : 135)
      const messages = await w.evaluate((b, n) => b.transcript.slice(n), begin)
      expect(
        messages.includes(0x231) && messages.includes(0x232),
        label + ' missing native drag ' + messages
      )
      sample(label)
      return messages
    }
    await delay(1400)
    verify()
    console.log(
      mode,
      'ready',
      release(),
      frame(),
      content(),
      dpi(hwnd),
      displays.map((d) => d.scale)
    )
    const native = region(hwnd, data) === 0
    if (mode !== 'normal' || Number(release().split('.')[2]) < 22000) assert(!native)
    const validate = () => {
      assert.equal(region(hwnd, data), native ? 0 : 3, 'Unexpected region on a normal frame')
      checkRegion(hwnd, dpi(hwnd) / 96, { main: true, native })
    }
    validate()
    sample('ready')
    await w.evaluate((b) => b.board.destroy())
    await delay(650)
    const sides = [
      [11, 1, 0],
      [15, 0, 1],
      [13, -1, -1],
      [14, 1, -1],
      [10, -1, 0],
      [12, 0, -1],
      [16, -1, 1],
      [17, 1, 1]
    ]
    // Alternate growth and shrinkage to stay clear of work area boundaries.
    for (const [i, [code, sx, sy]] of sides.entries()) {
      const before = frame()
      const magnitude = i === 3 || i === 6 || i === 7 ? -27 : 33
      const dx = sx * magnitude,
        dy = sy * magnitude
      await drag(code, ([x, y]) => [x + dx, y + dy], 5)
      const result = frame()
      const expected = [sx < 0 ? dx : 0, sy < 0 ? dy : 0, sx * dx, sy * dy]
      const error = result.map((v, k) => v - before[k] - expected[k])
      expect(
        error.every((v) => Math.abs(v) <= 2),
        'hit ' + code + ' error ' + error
      )
      validate()
    }
    console.log(mode, '8 directions', stats)
    const notices = []
    if (other) {
      for (const screen of [other, home]) {
        const target = await app.evaluate(
          ({ screen }, a) =>
            screen.dipToScreenPoint({
              x: Math.floor(a.x + a.width / 2),
              y: Math.floor(a.y + a.height * 0.2)
            }),
          screen.area
        )
        notices.push(...(await drag(2, () => [target.x, target.y], 25)))
        assert.equal(dpi(hwnd), Math.round(96 * screen.scale), 'Move did not reach requested screen')
        validate()
      }
      for (const screen of [other, home])
        expect(notices.includes(Math.round(screen.scale * 96)), 'missing DPI change')
      console.log(mode, 'across', notices, stats)
    }
    const area = Buffer.alloc(40)
    area.writeUInt32LE(area.length)
    assert(info(monitor(hwnd, 0), area))
    // Use the outer desktop edge, not the seam between monitors.
    const left = !other || home.area.x < other.area.x
    const x = left ? area.readInt32LE(4) : area.readInt32LE(12) - 1
    const y = Math.floor((area.readInt32LE(8) + area.readInt32LE(16)) / 2)
    await drag(2, () => [x, y], 24, 460)
    const workHeight = area.readInt32LE(32) - area.readInt32LE(24)
    const workWidth = area.readInt32LE(28) - area.readInt32LE(20)
    const snapped = await w.evaluate((b) => b.isSnapped())
    const box = content()
    // Windows respects the minimum size when the work area is narrow.
    const minWidth = await w.evaluate((b) => b.getMinimumSize()[0])
    const tileWidth = Math.max(workWidth / 2, Math.round((minWidth * dpi(hwnd)) / 96))
    const half =
      Math.abs(box[3] - workHeight) < 20 && Math.abs(box[2] - tileWidth) <= Math.ceil((16 * dpi(hwnd)) / 96)
    console.log(mode, 'snap', snapped, box, region(hwnd, data), stats)
    expect(half && snapped, 'shell did not tile the window')
    if (half) {
      expect(region(hwnd, data) === 0, 'region remained after snap')
      if (mode === 'transparent')
        expect(!(await page.evaluate(() => document.documentElement.style.clipPath)), 'clip after snap')
      await delay(430)
      if (Number(foreground()) !== hwnd) {
        await w.evaluate((b) => b.focus())
        await delay(300)
      }
      if (Number(foreground()) !== hwnd) {
        const name = Buffer.alloc(512)
        user.func('int __stdcall GetClassNameW(uintptr_t,void*,int)')(foreground(), name, 256)
        const shell = name.toString('utf16le').split('\0')[0]
        assert(
          ['MultitaskingViewFrame', 'XamlExplorerHostIslandWindow'].includes(shell),
          'Unexpected foreground window'
        )
      }
      await drag(
        2,
        () => [
          Math.round(x + workWidth * (left ? 0.5 : -0.5)),
          Math.round(area.readInt32LE(8) + (y - area.readInt32LE(8)) * 0.5)
        ],
        20
      )
      await delay(200)
      validate()
      expect(!(await w.evaluate((b) => b.isSnapped())), 'not restored from snap')
    }
    console.log(mode, 'result', stats, failures)
    expect(
      stats.frames > 0 && stats.white === 0 && stats.stale === 0 && stats.black === 0 && stats.seams === 0,
      'unexpected desktop pixels or clipping ' + JSON.stringify(stats)
    )
  } finally {
    await app.close()
  }
}
try {
  const only = process.argv.find((s) => s.startsWith('--mode='))?.slice(7)
  const modes = ['compat', 'transparent', 'normal']
  if (only) assert(modes.includes(only))
  for (const mode of only ? [only] : modes) {
    verify()
    assert(pressed(1) >= 0)
    await run(mode)
  }
  assert.deepEqual(failures, [])
} finally {
  if (cursor().every((v, i) => v === expected[i])) set(...initial)
  scan.close()
  ctx(old)
}
