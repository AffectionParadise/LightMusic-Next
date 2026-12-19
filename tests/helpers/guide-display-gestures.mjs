import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

// The operator disconnects and reconnects the secondary display. Keep
// scripted motion separate from the native title-bar gesture assertions.
export async function checkDisplayGestures({ app, w, dpi, checkGeometry, help, hotplugOnly }) {
  const probe = await app.evaluateHandle(({ screen, BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    const describe = (d) => ({ id: d.id, area: d.workArea, scale: d.scaleFactor })
    const primary = describe(screen.getPrimaryDisplay())
    const { x, y, width } = primary.area
    win.setBounds({ x: x + width - 924, y: y + 96, width: 900, height: 600 })
    const title = (event) => event.preventDefault()
    win.on('page-title-updated', title)
    win.setTitle('LightMusic G13 · Drag and reconnect')
    const events = []
    let positions
    const messages = new Map([
      [
        0x0231,
        () => {
          positions = new Set()
          events.push({ type: 'start' })
        }
      ],
      [0x0003, (_, value) => positions?.add(value.readUInt32LE(0))], // WM_MOVE
      [
        0x02e0,
        (value) => events.push({ type: 'dpi', value: value.readUInt16LE(0), dragging: !!positions })
      ],
      [
        0x0232,
        () => {
          events.push({ type: 'end', points: positions?.size ?? 0 })
          positions = undefined
        }
      ]
    ])
    for (const id of messages.keys()) if (win.isWindowMessageHooked(id)) throw Error('Native hook in use')
    for (const [id, fn] of messages) win.hookWindowMessage(id, fn)
    const removed = (_, d) => events.push({ type: 'removed', id: d.id })
    const added = (_, d) => events.push({ type: 'added', id: d.id })
    screen.on('display-removed', removed)
    screen.on('display-added', added)
    return {
      read() {
        const bounds = win.getContentBounds()
        const current = describe(screen.getDisplayMatching(bounds))
        const area = current.area
        const inside =
          bounds.x >= area.x - 2 &&
          bounds.y >= area.y - 2 &&
          bounds.x + bounds.width <= area.x + area.width + 2 &&
          bounds.y + bounds.height <= area.y + area.height + 2
        return {
          events,
          primary,
          current,
          inside,
          bounds,
          dragging: !!positions,
          screens: screen.getAllDisplays().map(describe),
          visible: win.isVisible() && !win.isMinimized(),
          minimized: win.isMinimized(),
          zoom: win.webContents.getZoomFactor()
        }
      },
      close() {
        for (const id of messages.keys()) win.unhookWindowMessage(id)
        screen.off('display-removed', removed)
        screen.off('display-added', added)
        win.off('page-title-updated', title)
      }
    }
  })
  const read = () => probe.evaluate((probe) => probe.read())
  const back = w.locator('.qs-player').getByRole('button', { name: '返回提示' })
  const until = Date.now() + 300_000
  const wait = async (label, ready) => {
    console.log('WAIT', label)
    let last = -1
    while (Date.now() < until) {
      const s = await read()
      if (s.events.length !== last && !s.dragging) {
        last = s.events.length
        console.log('Observed', s.current.scale, s.bounds, s.inside, s.events.at(-1)?.type)
      }
      if (!s.dragging && ready(s)) return s
      await delay(150)
    }
    throw Error('Unfinished display scenario: ' + label)
  }
  // The application only expands an inline card again at 868 CSS px.
  // Follow every intermediate resize, including Windows' reconnect sizes.
  const layout = await w.evaluateHandle(() => {
    let compact = innerWidth < 844
    const resize = () => {
      compact = innerWidth < (compact ? 868 : 844)
    }
    window.addEventListener('resize', resize)
    return { read: () => compact, close: () => window.removeEventListener('resize', resize) }
  })
  let sound = false
  const verify = async (label, target) => {
    const clock = await w.evaluate(async () => (await window.light.initial()).time)
    await w.waitForFunction(async (t) => (await window.light.initial()).time > t, clock, { polling: 80 })
    const state = await read()
    console.log('Checking', label, state.visible, state.minimized, state.bounds)
    if (!(await w.locator('.qs-player').count())) {
      console.log(
        'Missing hint',
        await w.evaluate(async () => {
          const s = await window.light.initial()
          return {
            hidden: document.hidden,
            playing: s.playing,
            failed: !!s.error,
            mini: s.mini,
            panel: !!document.querySelector('dialog[open],.popup-menu'),
            full: !!document.querySelector('main.full'),
            focus: document.activeElement?.tagName
          }
        })
      )
    }
    const compact = await layout.evaluate((layout) => layout.read())
    const dpr = await checkGeometry(compact, sound)
    const s = await read()
    console.log(label, s.bounds, 'DPI', dpi(), 'DPR', dpr)
    assert.equal(s.current.id, target.id)
    assert.equal(s.current.scale, target.scale)
    assert.equal(s.zoom, 1)
    assert.ok(s.inside && s.visible, 'Window outside working area or unavailable')
    assert.equal(dpi(), Math.round(96 * target.scale))
    assert.ok(Math.abs(dpr - target.scale) < 0.01)
    assert.ok(
      await (sound ? back : help).evaluate((el) => el === document.activeElement),
      'Guide lost focus'
    )
    console.log('PASS', label)
    return s
  }
  // Move in short steps across the seam and observe the real HWND at each
  // sample. This exercises DPI changes without claiming mouse input.
  const sweep = async (target) => {
    const win = await app.browserWindow(w)
    const start = await read()
    const { x, y } = start.bounds
    const endX = target.area.x + 64
    const endY = target.area.y + 96
    const points = new Set()
    let spanning = false
    try {
      for (let i = 1; i <= 32; i++) {
        await win.evaluate(
          (win, [x, y]) => win.setPosition(x, y),
          [Math.round(x + ((endX - x) * i) / 32), Math.round(y + ((endY - y) * i) / 32)]
        )
        await delay(30)
        const { bounds, screens } = await read()
        points.add(bounds.x + ',' + bounds.y)
        const overlaps = screens.filter(
          ({ area }) =>
            bounds.x < area.x + area.width &&
            bounds.x + bounds.width > area.x &&
            bounds.y < area.y + area.height &&
            bounds.y + bounds.height > area.y
        )
        if (overlaps.length === 2) spanning = true
        assert.ok(await (sound ? back : help).evaluate((el) => el === document.activeElement))
      }
      console.log('Sweep samples', points.size, 'spanned both displays', spanning)
      assert.ok(points.size >= 16 && spanning)
      await w.waitForFunction((scale) => Math.abs(devicePixelRatio - scale) < 0.01, target.scale)
      const landed = await verify('Continuous move', target)
      const changes = landed.events.slice(start.events.length).filter((e) => e.type === 'dpi')
      console.log(
        'Sweep DPI',
        changes.map((e) => e.value)
      )
      assert.equal(changes.at(-1)?.value, dpi())
      return landed
    } finally {
      await win.dispose()
    }
  }
  const drag = async (target, label) => {
    const start = await read()
    assert.notEqual(start.current.id, target.id)
    const s = await wait(
      label,
      (s) =>
        s.current.id === target.id &&
        s.inside &&
        s.events.slice(start.events.length).some((e) => e.type === 'end')
    )
    const events = s.events.slice(start.events.length)
    console.log('Gesture evidence', JSON.stringify(events))
    assert.ok(!events.some((e) => ['removed', 'added'].includes(e.type)), 'Topology changed during drag')
    // A single gesture can cross the seam and reverse before release.
    // Attribute the final DPI to its own complete move loop.
    const at = events.findLastIndex((e) => e.type === 'dpi')
    assert.ok(at > 0 && events[at].dragging, 'DPI did not change during drag')
    assert.equal(events[at].value, Math.round(96 * target.scale))
    const opening = events.slice(0, at).findLast((e) => e.type !== 'dpi')
    assert.equal(opening?.type, 'start', 'Missing WM_ENTERSIZEMOVE')
    assert.ok(
      events[at + 1]?.type === 'end' && events[at + 1].points >= 2,
      'No continuous movement before WM_EXITSIZEMOVE'
    )
    return verify(label, target)
  }
  try {
    const { primary, screens } = await read()
    const second = screens.find((d) => d.id !== primary.id && d.scale !== primary.scale)
    assert.ok(screens.length === 2 && second, 'Need exactly two extended displays at different scales')
    await verify('Initial primary', primary)
    if (!hotplugOnly) {
      await drag(second, 'Drag A to B')
      // On a headless right-hand display, expose a portion of the title
      // bar on A for the operator. B must still own the window before drag.
      if (second.area.x >= primary.area.x + primary.area.width) {
        const win = await app.browserWindow(w)
        try {
          await win.evaluate(
            (win, area) =>
              win.setBounds({
                x: area.x - 320,
                y: area.y + 96,
                width: 900,
                height: 600
              }),
            second.area
          )
        } finally {
          await win.dispose()
        }
        assert.equal((await read()).current.id, second.id)
      }
      await drag(primary, 'Drag B to A')
      console.log('PASS native title-bar drag')
      return
    }
    await sweep(second)
    await sweep(primary)
    await w.keyboard.press('Enter')
    await back.waitFor()
    sound = true
    const before = await sweep(second)
    const removed = await wait(
      'Disconnect B',
      (s) =>
        s.screens.length === 1 &&
        s.events.slice(before.events.length).some((e) => e.type === 'removed' && e.id === second.id)
    )
    await delay(600)
    const detached = await read()
    if (detached.minimized) {
      // Respect the Windows option to minimize on disconnect. Restore like
      // a taskbar activation. Never move or resize an offscreen window here.
      console.log('Windows minimized on disconnect, testing restore')
      const win = await app.browserWindow(w)
      try {
        await win.evaluate((win) => win.restore())
        await w.waitForFunction(() => !document.hidden)
      } finally {
        await win.dispose()
      }
    } else console.log('Automatic relocation after disconnect')
    const recovered = await verify('Recovered on A', primary)
    assert.equal(removed.screens[0].id, primary.id)
    assert.equal(
      recovered.events
        .slice(before.events.length)
        .filter((e) => e.type === 'dpi')
        .at(-1)?.value,
      dpi()
    )
    await wait(
      'Reconnect B',
      (s) =>
        s.screens.length === 2 &&
        s.screens.some(
          (d) =>
            d.id !== primary.id &&
            d.scale === second.scale &&
            s.events.slice(recovered.events.length).some((e) => e.type === 'added' && e.id === d.id)
        )
    )
    await delay(800)
    const connected = await read()
    const next = connected.screens.find((d) => d.id !== primary.id)
    assert.equal(next.scale, second.scale)
    const onA = connected.current.id === primary.id
    const reattached = await verify('Reconnected ' + (onA ? 'on A' : 'on B'), onA ? primary : next)
    if (!onA) {
      const changes = reattached.events.slice(recovered.events.length).filter((e) => e.type === 'dpi')
      console.log(
        'Reconnect DPI',
        changes.map((e) => e.value)
      )
      assert.equal(changes.at(-1)?.value, dpi())
    }
    if (onA) await sweep(next)
    await sweep(primary)
    await w.keyboard.press('Enter')
    await help.waitFor()
    sound = false
    await verify('Return from volume help', primary)
    console.log('PASS display hotplug')
  } finally {
    await layout.evaluate((layout) => layout.close())
    await layout.dispose()
    await probe.evaluate((probe) => probe.close())
    await probe.dispose()
  }
}
