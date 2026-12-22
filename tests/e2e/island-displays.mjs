// Explicit desktop run only. --window-pointer uses Chromium input in the
// isolated window. Only --native-pointer moves the system mouse.
// The test never installs displays or changes system display configuration.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import koffi from 'koffi'

assert.equal(process.platform, 'win32')
const hotplug = process.argv.includes('--hotplug')
const local = process.argv.includes('--window-pointer')
const native = process.argv.includes('--native-pointer')
assert.equal([hotplug, local, native].filter(Boolean).length, 1, 'Select one desktop test mode')
const pair = process.argv.find((arg) => arg.startsWith('--pair='))?.slice(7)
if (local) assert.ok(pair, 'Choose a pair of adjacent displays')
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-island-display-'))
const file = join(profile.path, 'library.json')
writeFileSync(
  file,
  JSON.stringify({
    version: 1,
    lists: [],
    data: {},
    prefs: { autoCheckUpdates: false, onlineLyrics: false, language: 'zh' }
  })
)
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile.path,
  LIGHTMUSIC_TEST_WINDOWS: local ? 'hidden' : 'visible'
}
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const ds = () =>
    app.evaluate(({ screen }) => {
      const a = screen.getPrimaryDisplay()
      const all = screen.getAllDisplays()
      return [a, ...all.filter((d) => d.id !== a.id)].map((d) => ({
        workArea: d.workArea,
        bounds: d.bounds,
        scaleFactor: d.scaleFactor,
        number: all.findIndex((t) => t.id === d.id) + 1
      }))
    })
  const displays = await ds()
  console.log('Screens', displays)
  const rounds = Number(process.argv.find((arg) => arg.startsWith('--rounds='))?.slice(9) ?? 1)
  assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 10)
  const select = (percent) => {
    const targets = displays.filter((d) => d.scaleFactor * 100 === Number(percent))
    assert.equal(targets.length, 1, 'Each requested scale must identify one monitor')
    return targets[0]
  }
  if (!pair || hotplug) assert.equal(displays.length, 2)
  if (pair) {
    assert.match(pair, /^\d+,\d+$/)
    assert.ok(!hotplug && !process.argv.includes('--focus'), 'use separate runs for topology and focus')
  }
  const [a, b] = pair ? pair.split(',').map(select) : displays
  assert.notEqual(a.scaleFactor, b.scaleFactor)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const create = async (fn, selector) => {
    const promise = app.waitForEvent('window', { timeout: 6000 })
    await fn()
    const page = await promise
    page.setDefaultTimeout(5000)
    await page.locator(selector).waitFor()
    return page
  }
  let s = await create(() => send({ type: 'island' }), '.island-expand')
  let bar = await app.browserWindow(s)
  const get = () => bar.evaluate((w) => w.getBounds())
  const menu = () => create(() => s.keyboard.press('Shift+F10'), '.island-position-menu')
  const choose = async (page, locator) => {
    await Promise.all([page.waitForEvent('close'), locator.click()])
    await sleep(300)
  }
  const center = async () => {
    const m = await menu()
    await choose(m, m.locator('.island-grid button').nth(4))
  }
  const toB = async () => {
    const m = await menu()
    await choose(
      m,
      m
        .locator('button:enabled')
        .filter({ hasText: /移到屏幕/ })
        .first()
    )
  }
  const inside = (r, d) => {
    const a = d.workArea
    assert.ok(
      r.x >= a.x - 1 &&
        r.y >= a.y - 1 &&
        r.x + r.width <= a.x + a.width + 1 &&
        r.y + r.height <= a.y + a.height + 1,
      JSON.stringify({ r, a })
    )
  }
  const saved = () => JSON.parse(readFileSync(file, 'utf8')).bounds.island
  if (pair && a !== displays[0]) {
    const m = await menu()
    await choose(
      m,
      m.locator('button:enabled').filter({ hasText: new RegExp('移到屏幕 ' + a.number + '( |$)') })
    )
    inside(await get(), a)
  }
  await center()
  if (hotplug) {
    const wait = async (count) => {
      console.log('WAIT display count', count)
      const start = Date.now()
      while ((await ds()).length !== count) {
        assert.ok(Date.now() - start < 240000, 'Timed out waiting for desktop change')
        await sleep(350)
      }
      await sleep(1400)
    }
    for (const move of [false, true]) {
      await toB()
      await sleep(750)
      const original = saved()
      inside(await get(), b)
      console.log('B', await get(), move)
      const start = await get()
      const pointer = (kind, extra) =>
        s.evaluate((c) => window.light.act('position', c), {
          kind,
          id: 71,
          x: start.x + 20,
          y: start.y + 15,
          ...extra
        })
      if (!move) {
        await pointer('start', { touch: false })
        await pointer('drag', { x: start.x + 140, alt: false })
        await s.locator('main[data-moving]').waitFor()
      }
      await wait(1)
      if (!move) await pointer('end', { x: start.x + 140, alt: false })
      inside(await get(), a)
      assert.deepEqual(saved(), original)
      if (move) {
        const m = await menu()
        await choose(m, m.locator('.island-grid button').nth(2))
        await sleep(750)
        assert.notDeepEqual(saved(), original)
      }
      const temp = await get()
      await wait(2)
      assert.deepEqual(await get(), temp)
      const back = s.getByText('返回原屏', { exact: true })
      if (!move) {
        await back.click()
        await sleep(600)
        inside(await get(), b)
        assert.deepEqual(saved(), original)
        const m = await menu()
        await choose(
          m,
          m
            .locator('button:enabled')
            .filter({ hasText: /移到屏幕/ })
            .first()
        )
      } else assert.equal(await back.count(), 0)
      console.log('PASS hotplug', move, temp, await get())
    }
  } else {
    const api = koffi.load('user32.dll')
    api.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')(-4)
    const rect = api.func('int __stdcall GetWindowRect(intptr_t,void *)')
    const hit = api.func('intptr_t __stdcall WindowFromPoint(int64_t)')
    const ancestor = api.func('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
    const position = api.func('int __stdcall SetCursorPos(int,int)')
    const cursor = api.func('int __stdcall GetCursorPos(void *)')
    const keyState = api.func('int16_t __stdcall GetAsyncKeyState(int)')
    const button = api.func('void __stdcall mouse_event(uint32,uint32,uint32,uint32,uintptr_t)')
    const monitor = api.func('uintptr_t __stdcall MonitorFromPoint(int64_t,uint32_t)')
    const monitorInfo = api.func('int __stdcall GetMonitorInfoW(uintptr_t,void *)')
    // Electron rounds monitor bounds outwards in DIP. Test adjacency
    // against the physical desktop, independently of the code under test.
    const nativeScreen = (x, y) => {
      const coord = Buffer.alloc(8)
      coord.writeInt32LE(x)
      coord.writeInt32LE(y, 4)
      const handle = monitor(coord.readBigInt64LE(), 0)
      const info = Buffer.alloc(40)
      info.writeUInt32LE(info.length)
      assert.ok(handle && monitorInfo(handle, info))
      return { left: info.readInt32LE(4), top: info.readInt32LE(8), right: info.readInt32LE(12) }
    }
    const handle = () =>
      bar.evaluate((w) => {
        const h = w.getNativeWindowHandle()
        return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
      })
    let hwnd = await handle()
    const data = Buffer.alloc(16),
      point = Buffer.alloc(8),
      old = Buffer.alloc(8)
    const actual = () => {
      assert.ok(rect(hwnd, data))
      return [0, 4, 8, 12].map((i) => data.readInt32LE(i))
    }
    let diverted = false
    const verifyCursor = (x, y) => {
      assert.ok(cursor(point))
      if (point.readInt32LE(0) !== x || point.readInt32LE(4) !== y) {
        diverted = true
        const dx = point.readInt32LE(0) - x
        const dy = point.readInt32LE(4) - y
        throw new Error('Cursor left the test path by ' + dx + ', ' + dy + ' px, releasing the pointer')
      }
    }
    if (native) assert.ok(cursor(old))
    let lastX = old.readInt32LE(0),
      lastY = old.readInt32LE(4)
    if (native) await sleep(800)
    try {
      const legs = Array.from({ length: rounds }, () => [
        [a, b],
        [b, a]
      ]).flat()
      for (const [iLeg, [from, to]] of legs.entries()) {
        const probe = pair && Math.floor(iLeg / 2) % 2 === 0
        console.log('leg', iLeg + 1, from.scaleFactor, to.scaleFactor, probe ? 'stops' : 'continuous')
        if (pair)
          await s.evaluate(() => {
            window.gesture = []
            for (const name of ['pointerdown', 'pointercancel', 'pointerup']) {
              addEventListener(
                name,
                (e) => window.gesture.push([e.type, !!e.target.closest('.island-disc'), e.isTrusted]),
                true
              )
            }
          })
        const start = await get()
        inside(start, from)
        const [l, t, r, bottom] = actual()
        const offset = process.argv.includes('--cover') ? 20 : 174
        const x = offset === 20 ? l + Math.round(offset * from.scaleFactor) : Math.round((l + r) / 2),
          y = Math.round((t + bottom) / 2)
        const target = await app.evaluate(
          ({ screen }, area) =>
            screen.dipToScreenPoint({
              x: Math.round(area.x + area.width / 2),
              y: Math.round(area.y + area.height / 2)
            }),
          to.workArea
        )
        // Chromium takes viewport coordinates. Recompute them on each step
        // because both the native window and its DPI change during the drag.
        const movePointer = async (px, py, delay) => {
          if (local) {
            const dip = await app.evaluate(({ screen }, p) => screen.screenToDipPoint(p), { x: px, y: py })
            const origin = await s.evaluate(() => [window.screenX, window.screenY])
            await s.mouse.move(dip.x - origin[0], dip.y - origin[1])
          } else {
            assert.ok(position(px, py))
          }
          await sleep(delay)
          if (native) verifyCursor(px, py)
        }
        if (native) {
          // Don't take the pointer back if a user intervened between legs.
          verifyCursor(lastX, lastY)
          if ([1, 2, 4].some((key) => keyState(key) < 0)) {
            diverted = true
            throw new Error('Mouse button already held, stopping before drag')
          }
          point.writeInt32LE(x)
          point.writeInt32LE(y, 4)
          assert.equal(Number(ancestor(hit(point.readBigInt64LE()), 2)), hwnd, 'Island obstructed')
        }
        await movePointer(x, y, 90)
        if (native) assert.equal(Number(ancestor(hit(point.readBigInt64LE()), 2)), hwnd)
        const samples = []
        const stops = []
        const checkpoints = []
        const leftIndex = x < target.x ? 0 : 1
        if (pair) {
          const origins = [nativeScreen(x, y), nativeScreen(target.x, target.y)]
          const seam = origins[1 - leftIndex].left
          assert.equal(origins[leftIndex].right, seam, 'choose adjacent monitors')
          assert.equal(origins[0].top, origins[1].top, 'these probes use top-aligned monitors')
          if (probe)
            for (const d of [-300, -150, -32, -3, 3, 32, 150]) {
              const part = (seam + d - x) / (target.x - x)
              assert.ok(part > 0 && part < 1)
              checkpoints.push({ px: seam + d, py: Math.round(y + (target.y - y) * part), part, delta: d })
            }
          checkpoints.sort((first, second) => first.part - second.part)
        }
        if (local) await s.mouse.down()
        else button(2, 0, 0, 0, 0)
        try {
          for (let i = 1; i <= 120; i++) {
            while (checkpoints[0]?.part <= i / 120) {
              const { px, py, delta } = checkpoints.shift()
              await movePointer(px, py, 110)
              const [l, t, r, b] = actual()
              const scale = [from, to][delta < 0 ? leftIndex : 1 - leftIndex].scaleFactor
              stops.push({
                delta,
                x: px - l - Math.round(offset * scale),
                y: py - t - Math.round(20 * scale),
                width: r - l,
                height: b - t,
                scale
              })
            }
            const px = Math.round(x + ((target.x - x) * i) / 120),
              py = Math.round(y + ((target.y - y) * i) / 120)
            await movePointer(px, py, 16)
            if (i % 5 === 0) samples.push({ cursor: [px, py], actual: actual() })
          }
          await s.locator('[data-moving]').waitFor()
          if (local) await movePointer(target.x, target.y, 30)
        } finally {
          if (local) await s.mouse.up()
          else button(4, 0, 0, 0, 0)
        }
        lastX = target.x
        lastY = target.y
        await s.locator('main:not([data-moving])').waitFor()
        await sleep(700)
        const end = await get()
        console.log(
          local ? 'window' : 'native',
          start,
          end,
          'target px',
          target,
          'samples',
          samples.slice(9, 15)
        )
        inside(end, to)
        if (probe) {
          console.log('seam', stops)
          assert.equal(stops.length, 7)
          assert.deepEqual(
            stops.filter(
              (p) => Math.abs(p.width - 348 * p.scale) > 2 || Math.abs(p.height - 40 * p.scale) > 2
            ),
            [],
            'wrong DPI at grip'
          )
          assert.deepEqual(
            stops.filter((p) => Math.abs(p.x) > 4 || Math.abs(p.y) > 4),
            [],
            'grip drift after pausing at the seam'
          )
        }
        const jumps = samples.filter(({ cursor: [x, y], actual: [l, t, r, b] }) => {
          const scale = (r - l) / 348
          return Math.abs(x - l - offset * scale) > 72 || Math.abs(y - (t + b) / 2) > 42
        })
        assert.deepEqual(jumps, [], 'Pointer separated from grip at a display seam')
        assert.ok(
          Math.abs(end.height - 40) <= 1 && Math.abs(end.width - 348) <= 1,
          'strip must retain size'
        )
        assert.ok(Math.abs(end.x + offset - to.workArea.x - to.workArea.width / 2) <= 4)
        assert.ok(Math.abs(end.y + 20 - to.workArea.y - to.workArea.height / 2) <= 4)
        assert.equal(await s.locator('[aria-expanded=true]').count(), 0)
        const record = saved().strip
        assert.deepEqual(record.workArea, to.workArea)
        const projected = {
          x: to.workArea.x + Math.round((to.workArea.width - 348) * record.x.ratio),
          y: to.workArea.y + Math.round((to.workArea.height - 40) * record.y.ratio)
        }
        assert.ok(Math.abs(projected.x - end.x) <= 1 && Math.abs(projected.y - end.y) <= 1)
        console.log('PASS request', projected, 'actual', end)
        if (pair) {
          const cover = process.argv.includes('--cover')
          assert.deepEqual(await s.evaluate(() => window.gesture), [
            ['pointerdown', cover, true],
            ['pointerup', cover, true]
          ])
          assert.equal(await s.evaluate(() => devicePixelRatio), to.scaleFactor)
          const drift = samples.map(({ cursor: [x, y], actual: [l, t, r, b] }) => [
            Math.abs(x - l - (offset * (r - l)) / 348),
            Math.abs(y - (t + b) / 2)
          ])
          console.log('continuous max px', ...[0, 1].map((i) => Math.max(...drift.map((e) => e[i]))))
          await Promise.all([s.waitForEvent('close'), send({ type: 'island' })])
          s = await create(() => send({ type: 'island' }), '.island-expand')
          bar = await app.browserWindow(s)
          hwnd = await handle()
          const restored = await get()
          for (const k of ['x', 'y', 'width', 'height'])
            assert.ok(Math.abs(restored[k] - end[k]) <= 1, JSON.stringify({ restored, end }))
          assert.equal(await s.evaluate(() => devicePixelRatio), to.scaleFactor)
          assert.ok(Math.abs((await s.evaluate(() => innerHeight)) - 40) <= 1, 'wrong restored viewport')
          console.log('PASS reopen', restored)
        }
      }
    } finally {
      if (native && !diverted) position(old.readInt32LE(0), old.readInt32LE(4))
    }
    if (process.argv.includes('--focus')) {
      const card = await create(() => s.locator('.island-expand').click(), '[data-mode=wide]')
      const win = await app.browserWindow(card)
      const bounds = () => win.evaluate((w) => w.getBounds())
      const strip = await get()
      const previous = {}
      for (let i = 0; i < 20; i++) {
        await card.locator('[data-action=portrait]').click()
        const mode = i % 2 ? 'wide' : 'portrait'
        await card.locator('[data-mode=' + mode + ']').waitFor()
        const expected = await bounds()
        previous[mode] ??= expected
        assert.deepEqual(expected, previous[mode])
        await card.locator('[data-action=focus]').click()
        await card.locator('[data-mode=focus]').waitFor()
        await card.locator('[data-action=display]').click()
        await card.waitForFunction((scale) => Math.abs(devicePixelRatio - scale) < 0.01, b.scaleFactor)
        const full = await bounds()
        for (const k of ['x', 'y', 'width', 'height'])
          assert.ok(Math.abs(full[k] - b.bounds[k]) <= 1, JSON.stringify({ full, b }))
        await card.keyboard.press('Escape')
        await card.locator('[data-mode=' + mode + '] [data-action=focus]:focus').waitFor()
        assert.deepEqual(await bounds(), expected)
        assert.deepEqual(await get(), strip)
      }
      console.log('PASS I07 focus across displays x20', previous)
    }
  }
} finally {
  await app?.close()
  profile.remove()
}
