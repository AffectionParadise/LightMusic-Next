import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import koffi from 'koffi'

function centerHit(hwnd, hit) {
  const rectangle = koffi.load('user32.dll').func('int __stdcall GetWindowRect(intptr_t,void *)')
  const b = Buffer.alloc(16)
  assert.ok(rectangle(hwnd, b))
  const cx = Math.floor((b.readInt32LE() + b.readInt32LE(8)) / 2)
  const cy = Math.floor((b.readInt32LE(4) + b.readInt32LE(12)) / 2)
  return () => hit(cx, cy)
}

// Exercise the real native windows. Power events are emitted only in the
// isolated Electron instance; never lock or suspend the host running the test.
export async function testIslandTransitions({
  app,
  strip,
  hwnd,
  hit,
  foreground,
  position,
  find,
  restored,
  open,
  collapse,
  toggleIsland,
  openIsland
}) {
  await app.evaluate(({ BrowserWindow }) => {
    const bar = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
    bar.trace = []
    for (const type of ['move', 'show', 'hide', 'focus', 'always-on-top-changed']) {
      bar.on(type, () => bar.trace.push(type))
    }
  })
  const barState = () =>
    app.evaluate(({ BrowserWindow }) => {
      const bar = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
      return {
        visible: bar.isVisible(),
        focusable: bar.isFocusable(),
        at: bar.getBounds(),
        trace: bar.trace.splice(0)
      }
    })
  const failures = []
  async function scenario(label, run) {
    try {
      await run()
      console.log('PASS', label)
    } catch (e) {
      failures.push(label + ': ' + e.message)
      console.error('FAIL', label, e.message)
    }
  }
  const desktop = find('Progman', null)
  const style = koffi.load('user32.dll').func('int32 __stdcall GetWindowLongW(intptr_t,int)')
  const taskbar = Number(find('Shell_TrayWnd', null))
  const initial = await barState()
  await scenario('behind desktop shell', async () => {
    assert.ok(desktop)
    for (let i = 0; i < 6; i++) {
      const prev = foreground()
      assert.ok(position(hwnd, desktop, 0, 0, 0, 0, 0x13))
      assert.notEqual(hit(), hwnd)
      await restored('desktop layer ' + (i + 1))
      assert.ok(style(hwnd, -20) & 8, 'native topmost flag missing after desktop recovery')
      assert.equal(foreground(), prev)
    }
  })
  if (hit() !== hwnd) assert.ok(position(hwnd, -1, 0, 0, 0, 0, 0x13))
  const metrics = () =>
    app.evaluate(({ screen }) => {
      for (let i = 0; i < 10; i++)
        screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['workArea', 'bounds'])
    })
  // Exercise the taskbar on the normal desktop before creating any
  // fullscreen windows that could independently make Explorer retract it.
  if (process.argv.includes('--autohide')) {
    await testAutoHide({ barState, initial, foreground, restored, metrics })
  }
  const full = await app.evaluate(async ({ BrowserWindow, screen }) => {
    const r = screen.getPrimaryDisplay().workArea
    const test = new BrowserWindow({
      frame: false,
      show: false,
      skipTaskbar: true,
      x: r.x + 100,
      y: r.y + 80,
      width: 480,
      height: 320,
      backgroundColor: '#192633',
      webPreferences: { sandbox: true }
    })
    await test.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<title>LightMusic · full screen test</title><body style="background:#192633;color:#eee;display:grid;place-items:center;font:20px system-ui">轻音 · 全屏切换测试</body>'
        )
    )
    test.show()
    test.focus()
    const h = test.getNativeWindowHandle()
    return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
  })
  const fullscreen = (on) =>
    app.evaluate(async ({ BrowserWindow }, enabled) => {
      const test = BrowserWindow.getAllWindows().find(
        (w) => w.getTitle() === 'LightMusic · full screen test'
      )
      if (test.isFullScreen() === enabled) return
      const done = new Promise((resolve) =>
        test.once(enabled ? 'enter-full-screen' : 'leave-full-screen', () => resolve(true))
      )
      test.setFullScreen(enabled)
      await done
    }, on)
  const power = (...events) =>
    app.evaluate(({ powerMonitor }, list) => {
      for (const event of list) powerMonitor.emit(event)
    }, events)
  const hide = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith('#island'))
        .hide()
    )
  await sleep(120)
  assert.equal(Number(foreground()), full, 'fullscreen fixture must be foreground')
  const minimize = koffi.load('user32.dll').func('int __stdcall ShowWindow(intptr_t, int)')
  await scenario('desktop minimize without activation', async () => {
    await barState()
    minimize(hwnd, 7) // SW_SHOWMINNOACTIVE, only the test strip
    assert.notEqual(hit(), hwnd)
    await restored('restore from native minimize')
    assert.equal(Number(foreground()), full)
    assert.deepEqual((await barState()).at, initial.at)
  })
  await scenario('unchanged display metrics', async () => {
    await barState()
    await metrics()
    await sleep(440)
    assert.deepEqual((await barState()).trace, [])
    assert.equal(Number(foreground()), full)
  })
  for (const cover of ['visible', 'hidden']) {
    await scenario('fullscreen transition ' + cover, async () => {
      // Check Explorer independently, just to the right of the strip. Wait
      // for the previous transition to finish before entering fullscreen.
      const box = Buffer.alloc(16)
      assert.ok(koffi.load('user32.dll').func('int __stdcall GetWindowRect(intptr_t,void *)')(hwnd, box))
      const adjacent = () =>
        hit(box.readInt32LE(8) + 12, Math.floor((box.readInt32LE(4) + box.readInt32LE(12)) / 2))
      const start = performance.now()
      while (adjacent() !== taskbar && performance.now() - start < 1000) await sleep(40)
      assert.equal(adjacent(), taskbar, 'taskbar has not returned yet')
      await barState()
      try {
        await fullscreen(true)
        if (cover === 'hidden') await hide()
        await sleep(520)
        assert.equal(Number(foreground()), full, 'fullscreen focus changed')
        const during = await barState()
        console.log('fullscreen', cover, {
          islandAbove: hit() === hwnd,
          taskbarAbove: adjacent() === taskbar,
          events: during.trace
        })
        assert.equal(adjacent(), full, 'Windows taskbar still covers the fullscreen fixture')
        assert.equal(hit(), full, 'island covers fullscreen app')
        assert.deepEqual(during.trace, cover === 'hidden' ? ['hide'] : [], 'window churn during fullscreen')
      } finally {
        await fullscreen(false)
      }
      await restored('return from fullscreen')
      assert.equal(Number(foreground()), full)
      const after = await barState()
      assert.deepEqual(after.at, initial.at)
      assert.deepEqual(
        after.trace,
        cover === 'hidden' ? ['show'] : [],
        'window churn returning from fullscreen'
      )
    })
  }
  for (const [start, end] of [
    ['lock-screen', 'unlock-screen'],
    ['lock-screen lock-screen', 'unlock-screen unlock-screen'],
    ['suspend', 'resume'],
    ['lock-screen suspend', 'resume unlock-screen'],
    ['suspend lock-screen', 'unlock-screen resume']
  ]) {
    await scenario(start, async () => {
      await barState()
      await power(...start.split(' '))
      const wake = end.split(' ')
      try {
        assert.equal(Number(foreground()), full, 'focus changed while entering lock or suspend')
        await hide()
        if (new Set(wake).size > 1) await power(wake.shift())
        await metrics()
        await sleep(560)
        const asleep = await barState()
        assert.equal(asleep.visible, false, 'restored before wake/unlock')
        assert.equal(asleep.focusable, false, 'island could take focus while locked')
      } finally {
        await power(...wake)
      }
      await restored('return from ' + start)
      await sleep(460)
      const after = await barState()
      assert.deepEqual(after.trace, ['show'], 'must show only once with no focus or placement churn')
      assert.equal(after.focusable, true, 'keyboard interaction must work again after unlocking')
      assert.deepEqual(after.at, initial.at)
      assert.equal(Number(foreground()), full, 'focus changed after wake')
    })
  }
  await scenario('switch foreground with card open', async () => {
    const card = await open()
    await card.waitForFunction(() => document.hasFocus())
    const { normal, panel } = await app.evaluate(async ({ BrowserWindow, screen }) => {
      const bar = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
      const panel = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().endsWith('#island-card')
      )
      const area = screen.getPrimaryDisplay().workArea
      const win = new BrowserWindow({
        x: area.x + area.width - 340,
        y: area.y + 60,
        width: 300,
        height: 200,
        frame: false,
        show: false,
        skipTaskbar: true,
        backgroundColor: '#192633'
      })
      await win.loadURL('data:text/html,<title>LightMusic switch test</title>')
      win.show()
      win.focus()
      const id = (w) => {
        const h = w.getNativeWindowHandle()
        return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
      }
      for (const type of ['move', 'show', 'hide', 'focus']) {
        panel.on(type, () => bar.trace.push('card:' + type))
      }
      return { normal: id(win), panel: id(panel) }
    })
    const front = (on) =>
      app.evaluate(({ BrowserWindow }, enabled) => {
        const test = BrowserWindow.getAllWindows().find(
          (w) => w.getTitle() === (enabled ? 'LightMusic · full screen test' : 'LightMusic switch test')
        )
        test.focus()
      }, on)
    const panelHit = centerHit(panel, hit)
    try {
      await sleep(180)
      assert.equal(panelHit(), panel)
      await barState()
      await front(true)
      await fullscreen(true)
      for (let i = 0; i < 4; i++) {
        if (i) await front(true)
        await sleep(400)
        assert.equal(Number(foreground()), full)
        assert.equal(hit(), full, 'strip above active fullscreen window')
        assert.equal(panelHit(), full, 'card above active fullscreen window')
        if (i === 2) {
          await power('lock-screen', 'suspend', 'resume', 'unlock-screen')
          await sleep(360)
          assert.equal(hit(), full, 'strip above fullscreen after unlock')
          assert.equal(panelHit(), full, 'card above fullscreen after unlock')
        }
        await front(false)
        await restored('foreground switch ' + (i + 1))
        assert.equal(Number(foreground()), normal)
        assert.equal(panelHit(), panel)
        assert.deepEqual((await barState()).trace, [], 'unexpected focus, show, hide or move')
      }
    } finally {
      await fullscreen(false)
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.getTitle() === 'LightMusic switch test')
          .destroy()
      )
      await collapse(card)
    }
  })
  await scenario('floating strip after desktop and lock', async () => {
    const card = await open()
    await card.locator('[data-action="dock"][aria-pressed=true]').click()
    await card.locator('[data-action="dock"][aria-pressed=false]').waitFor()
    await collapse(card)
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.getTitle() === 'LightMusic · full screen test')
        .focus()
    )
    await sleep(220)
    const before = await barState()
    assert.ok(before.at.y < initial.at.y)
    const floatingHit = centerHit(hwnd, hit)
    const visible = () => floatingHit() === hwnd
    assert.ok(visible())
    assert.ok(position(hwnd, desktop, 0, 0, 0, 0, 0x13))
    assert.ok(!visible())
    await sleep(560)
    assert.ok(visible())
    await power('lock-screen')
    await hide()
    await power('unlock-screen')
    await sleep(560)
    assert.ok(visible())
    const after = await barState()
    assert.deepEqual(after.at, before.at)
    assert.deepEqual(after.trace, ['hide', 'show'])
    assert.equal(Number(foreground()), full)
  })
  assert.ok(!strip.isClosed())
  await scenario('launch during fullscreen', async () => {
    await toggleIsland()
    await fullscreen(true)
    try {
      assert.equal(Number(foreground()), full, 'fullscreen fixture must be foreground before opening')
      await openIsland()
      await sleep(480)
      const visible = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith('#island'))
          .isVisible()
      )
      assert.equal(Number(foreground()), full, 'launch must not take focus')
      assert.equal(visible, false, 'a new strip should wait until the user leaves full screen')
    } finally {
      await fullscreen(false)
    }
    await sleep(480)
    const id = await app.evaluate(({ BrowserWindow }) => {
      const h = BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith('#island'))
        .getNativeWindowHandle()
      return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
    })
    assert.equal(centerHit(id, hit)(), id, 'new strip should become clickable after fullscreen')
    assert.equal(Number(foreground()), full)
  })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((w) => w.getTitle() === 'LightMusic · full screen test')
      .destroy()
  )
  assert.deepEqual(failures, [])
}

// Only requested explicitly with --transitions --autohide on a primary display
// with a non-hidden bottom taskbar. Restore the exact original state on errors.
async function testAutoHide({ barState, initial, foreground, restored, metrics }) {
  const api = koffi.load('shell32.dll').func('uintptr_t __stdcall SHAppBarMessage(uint32,void *)')
  const data = Buffer.alloc(process.arch === 'ia32' ? 36 : 48)
  data.writeUInt32LE(data.length)
  const read = () => Number(api(4, data))
  const set = (flags) => {
    data.writeUInt32LE(flags, data.length === 36 ? 32 : 40)
    api(10, data)
  }
  const original = read()
  assert.equal(original & 1, 0)
  assert.ok(api(5, data), 'no primary taskbar')
  assert.equal(data.readUInt32LE(data.length === 36 ? 12 : 20), 3, 'requires bottom taskbar')
  const previous = foreground()
  await barState()
  try {
    set(original | 1)
    assert.equal(read() & 1, 1, 'Windows did not enable auto-hide')
    await sleep(950)
    const above = await barState()
    console.log('auto-hide', { original: initial.at, above })
    assert.ok(above.visible && above.at.y + above.at.height < initial.at.y)
    assert.deepEqual(above.trace, ['move'], 'single move above the taskbar')
    await metrics()
    await sleep(550)
    const stable = await barState()
    assert.deepEqual(stable.at, above.at)
    assert.deepEqual(stable.trace, [])
    assert.equal(foreground(), previous)
  } finally {
    set(original)
    assert.equal(read(), original, 'restore original taskbar state')
  }
  await restored('return from auto-hide')
  await sleep(470)
  const end = await barState()
  assert.deepEqual(end.at, initial.at)
  assert.deepEqual(end.trace, ['move'])
  assert.equal(foreground(), previous)
  console.log('PASS auto-hide taskbar and restore original preference')
}
