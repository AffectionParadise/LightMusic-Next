// Explicit desktop run only. Uses the native pointer on the isolated strip.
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
assert.ok(hotplug || process.argv.includes('--native-pointer'), 'Requires explicit desktop opt-in')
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
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const ds = () =>
    app.evaluate(({ screen }) => {
      const a = screen.getPrimaryDisplay()
      return [a, ...screen.getAllDisplays().filter((d) => d.id !== a.id)].map(
        ({ workArea, bounds, scaleFactor }) => ({ workArea, bounds, scaleFactor })
      )
    })
  const displays = await ds()
  console.log('Screens', displays)
  assert.equal(displays.length, 2)
  const [a, b] = displays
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
  const s = await create(() => send({ type: 'island' }), '.island-expand')
  const bar = await app.browserWindow(s)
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
    const button = api.func('void __stdcall mouse_event(uint32,uint32,uint32,uint32,uintptr_t)')
    const hwnd = await bar.evaluate((w) => Number(w.getNativeWindowHandle().readBigUInt64LE()))
    const data = Buffer.alloc(16),
      point = Buffer.alloc(8),
      old = Buffer.alloc(8)
    const actual = () => {
      assert.ok(rect(hwnd, data))
      return [0, 4, 8, 12].map((i) => data.readInt32LE(i))
    }
    assert.ok(cursor(old))
    try {
      for (const [from, to] of [
        [a, b],
        [b, a]
      ]) {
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
        point.writeInt32LE(x)
        point.writeInt32LE(y, 4)
        assert.equal(
          Number(ancestor(hit(point.readBigInt64LE()), 2)),
          hwnd,
          'The island must be unobstructed'
        )
        assert.ok(position(x, y))
        await sleep(90)
        assert.equal(Number(ancestor(hit(point.readBigInt64LE()), 2)), hwnd)
        const samples = []
        button(2, 0, 0, 0, 0)
        try {
          for (let i = 1; i <= 120; i++) {
            const px = Math.round(x + ((target.x - x) * i) / 120),
              py = Math.round(y + ((target.y - y) * i) / 120)
            assert.ok(position(px, py))
            await sleep(16)
            if (i % 5 === 0) samples.push({ cursor: [px, py], actual: actual() })
          }
          await s.locator('[data-moving]').waitFor()
        } finally {
          button(4, 0, 0, 0, 0)
        }
        await s.locator('main:not([data-moving])').waitFor()
        await sleep(700)
        const end = await get()
        console.log('native', start, end, 'target px', target, 'samples', samples.slice(9, 15))
        inside(end, to)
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
      }
    } finally {
      position(old.readInt32LE(0), old.readInt32LE(4))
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
