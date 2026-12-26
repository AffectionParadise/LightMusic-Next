import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import koffi from 'koffi'

export async function testWindowStack({
  app,
  main,
  mini,
  desk,
  pip,
  send,
  set,
  openTray,
  windowFor,
  pending
}) {
  const user = koffi.load('user32.dll')
  const style = user.func('int32 __stdcall GetWindowLongW(intptr_t, int32)')
  const next = user.func('intptr_t __stdcall GetWindow(intptr_t, uint32)')
  function above(top, other) {
    let current = other
    for (let i = 0; current && i < 2048; ++i) {
      current = Number(next(current, 3)) // GW_HWNDPREV
      if (current === top) return true
    }
    return false
  }
  const check = (ok, label, detail) => {
    console.log(ok ? 'PASS' : 'FAIL', label, detail ?? '')
    if (!ok) pending.push({ label, detail })
  }
  await set({ hideDeskVideo: false, deskTop: true, miniTop: true, reduce: false, minimizeToTray: false })
  await send({ type: 'desktop' })
  const strip = await windowFor(() => send({ type: 'island' }), '[data-mode=strip]')
  const card = await windowFor(() => strip.locator('[data-action=expand]').click(), '[data-mode=wide]')
  const handles = {}
  const windows = {}
  for (const [role, page] of Object.entries({ main, desk, strip, card, pip, mini })) {
    const ref = (windows[role] = await app.browserWindow(page))
    handles[role] = await ref.evaluate((w) => {
      w.events = []
      for (const event of ['minimize', 'restore', 'show', 'hide', 'blur', 'focus'])
        w.on(event, () => w.events.push(event))
      return w.testHandle
    })
  }
  const observers = await app.evaluate(({ screen }) =>
    ['display-metrics-changed', 'display-added', 'display-removed'].map((e) => screen.listenerCount(e))
  )
  check(
    observers.every((n) => n <= 10),
    'bounded screen subscriptions',
    observers
  )
  const witness = await app.evaluate(({ BrowserWindow, screen }) => {
    const { bounds } = screen.getPrimaryDisplay()
    const w = (globalThis.witness = new BrowserWindow({
      show: false,
      frame: false,
      thickFrame: false,
      transparent: true,
      focusable: false,
      skipTaskbar: true,
      ...bounds
    }))
    w.setBounds(bounds)
    w.showInactive()
    return w.testHandle
  })
  const foreground = (hwnd) =>
    app.evaluate((_, id) => {
      globalThis.foregroundProbe = id
    }, hwnd)
  const quiet = () => app.evaluate(() => globalThis.activations.splice(0))
  const visible = (role) => windows[role].evaluate((w) => w.isVisible() && !w.isMinimized())
  const pin = (role) => !!(style(handles[role], -20) & 8)
  const parked = (role) => windows[role].evaluate((w) => w.isMinimized())
  const roles = ['desk', 'strip', 'card', 'pip', 'mini']
  const before = await main.evaluate(async () => (await window.light.initial()).session)
  await foreground(handles.main)
  await send({ type: 'mini' })
  await delay(420)
  for (const role of roles) check((await visible(role)) && pin(role), role + ' coexistence')
  await quiet()
  const layers = (id) => roles.filter((role) => above(handles[role], id))
  for (const kind of ['XamlExplorerHostIslandWindow', 'VirtualDesktopHotkeySwitcher']) {
    await app.evaluate((_, name) => {
      globalThis.shellKind = name
      globalThis.foregroundProbe = globalThis.witness.testHandle
    }, kind)
    await delay(340)
    check(roles.every(pin), kind + ' keeps existing pins')
  }
  await app.evaluate(() => {
    delete globalThis.shellKind
  })
  await foreground(witness)
  await delay(430)
  const covered = layers(witness)
  check(!covered.length, 'yield to fullscreen', covered)
  // Exercise a mixed-DPI pair in physical coordinates, without modifying
  // real outputs. The witness has a real z-order and synthetic monitor edges.
  const left = ['pip', 'strip', 'card']
  const edges = [-1920, -120, 0, 960]
  const topology = async (target, full) => {
    await app.evaluate(
      (_, data) => {
        globalThis.leftPanel = data
      },
      {
        active: witness,
        edges,
        ids: [...left.map((k) => handles[k]), ...(target === 'left' ? [witness] : [])],
        full
      }
    )
    await delay(365)
  }
  const primary = await app.evaluate(({ screen }) => {
    const d = screen.getPrimaryDisplay()
    return [0, 0, Math.round(d.bounds.width * d.scaleFactor), Math.round(d.bounds.height * d.scaleFactor)]
  })
  await topology('right', primary)
  check(
    roles.every((k) => (left.includes(k) ? pin(k) : above(witness, handles[k]))),
    'other output remains pinned'
  )
  await topology('left', edges)
  check(
    roles.every((k) => (left.includes(k) ? above(witness, handles[k]) : pin(k))),
    'fullscreen changes output'
  )
  await topology('left', [-1920, -120, -12, 930])
  check(roles.every(pin), 'windowed game on left output')
  await topology('right', [-1920, -120, primary[2], Math.max(960, primary[3])])
  check(
    roles.every((k) => above(witness, handles[k])),
    'borderless game covering both outputs'
  )
  await app.evaluate(() => {
    delete globalThis.leftPanel
  })
  await delay(310)
  // The focus card itself fills the display. It must yield its layer
  // without changing the user's focus-mode choice or restoring its old bounds.
  await foreground(handles.card)
  await delay(330)
  const focusButton = card.locator('[data-action=focus]')
  await focusButton.click()
  await delay(360)
  const focused = await windows.card.evaluate((w) => w.getBounds())
  await foreground(witness)
  await delay(360)
  const islandOrder = () => ({
    cardAbove: above(handles.card, witness),
    stripAbove: above(handles.strip, witness),
    cardPin: pin('card'),
    stripPin: pin('strip')
  })
  check(
    above(witness, handles.card) && above(witness, handles.strip),
    'focus-mode island yields to fullscreen',
    islandOrder()
  )
  // Window placement can raise a previously yielded surface inside the
  // ordinary Z band without restoring its WS_EX_TOPMOST flag.
  const position = user.func('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
  assert.ok(position(handles.card, 0, 0, 0, 0, 0, 0x613))
  await delay(360)
  check(above(witness, handles.card), 'focus card recovers from normal-band promotion', islandOrder())
  await foreground(0)
  await delay(325)
  check(
    above(witness, handles.card) && above(witness, handles.strip),
    'empty foreground does not promote island during switch',
    islandOrder()
  )
  await foreground(handles.card)
  await delay(365)
  const recovered = await windows.card.evaluate((w) => w.getBounds())
  check(
    pin('card') &&
      Math.abs(focused.width - recovered.width) <= 1 &&
      focused.width > 700 &&
      Math.abs(focused.height - recovered.height) <= 1,
    'focus mode preserved'
  )
  await focusButton.click()
  await foreground(witness)
  await delay(350)
  // An eventual correction alone can conceal a full frame above the
  // other application. Also detect promotion attempts along the way.
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.promotions = []
    for (const win of BrowserWindow.getAllWindows())
      win.on('always-on-top-changed', (_, on) => {
        if (on && globalThis.promotions) globalThis.promotions.push(win.id)
      })
  })
  await set({ deskTop: true, miniTop: true })
  await app.evaluate(({ screen }) =>
    screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['workArea'])
  )
  const flashes = new Set()
  const deadline = performance.now() + 1190
  do {
    for (const role of layers(witness)) flashes.add(role)
    await delay(14)
  } while (performance.now() < deadline)
  const promotions = await app.evaluate(() => {
    const result = globalThis.promotions
    globalThis.promotions = undefined
    return result
  })
  check(!flashes.size && !promotions.length, 'no intermediate fullscreen promotion', [
    [...flashes],
    promotions
  ])
  const leaked = layers(witness)
  check(!leaked.length, 'fullscreen after metrics', leaked)
  await foreground(handles.mini)
  await delay(410)
  const missing = roles.filter((role) => !pin(role))
  check(!missing.length, 'return to pinned layers', missing)
  const calls = await quiet()
  check(!calls.length, 'no activation on passive repair', calls)

  // Simulate the shell minimizing only this test instance. Do not send
  // Win+D to the user's desktop, change the taskbar, or activate a window.
  await foreground(0)
  const positions = async () =>
    Object.fromEntries(
      await Promise.all(roles.map(async (r) => [r, await windows[r].evaluate((w) => w.getBounds())]))
    )
  const original = await positions()
  const minimize = user.func('int __stdcall ShowWindowAsync(intptr_t, int)')
  for (const role of roles) {
    console.log('shell minimize', role)
    assert.ok(minimize(handles[role], 7))
    await delay(55)
  }
  await delay(540)
  const stillMinimized = []
  for (const role of roles) if (await parked(role)) stillMinimized.push(role)
  check((await parked('mini')) && !(await visible('main')), 'player remains minimized', stillMinimized)
  for (const role of ['strip', 'card']) check(await visible(role), role + ' shell recovery')
  for (const role of roles)
    await windows[role].evaluate((w) => {
      if (w.isMinimized()) w.showInactive()
    })
  await delay(440)
  for (const role of roles) check((await visible(role)) && pin(role), role + ' shell return')
  const current = await positions()
  for (const role of roles) {
    const drift = Object.keys(original[role]).map((key) => current[role][key] - original[role][key])
    check(
      drift.every((n) => Math.abs(n) <= 2),
      role + ' round trip geometry',
      drift
    )
  }
  const restoredCalls = await quiet()
  check(!restoredCalls.length, 'no activation on shell return', restoredCalls)

  await send({ type: 'main' })
  await delay(420)
  for (const type of ['mini', 'main', 'mini', 'main']) {
    await send({ type })
    await delay(42)
  }
  await delay(360)
  check((await visible('main')) && !(await visible('mini')), 'rapid handoff')
  assert.ok(minimize(handles.main, 7))
  await delay(230)
  check(await parked('main'), 'main minimize')
  await send({ type: 'main' })
  await delay(320)
  check(await visible('main'), 'explicit main restore')
  await quiet()
  await foreground(handles.strip)
  await app.evaluate(({ app }) => {
    app.once('browser-window-created', () =>
      setImmediate(() => {
        globalThis.foregroundProbe = globalThis.witness.testHandle
      })
    )
  })
  const staleMenu = app.waitForEvent('window')
  await strip.evaluate(() => window.light.act('position', { kind: 'menu' }))
  const late = await staleMenu
  await delay(820)
  const staleCalls = await quiet()
  check(late.isClosed() && !staleCalls.length, 'late island menu relinquishes focus', staleCalls)
  if (!late.isClosed()) await (await app.browserWindow(late)).evaluate((w) => w.emit('blur'))
  await foreground(handles.main)

  const startTray = await app.evaluate(({ BrowserWindow }) => {
    const old = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#tray'))
    old?.destroy()
    const known = new Set(BrowserWindow.getAllWindows())
    globalThis.trayProbe.emit('right-click', {})
    globalThis.foregroundProbe = globalThis.witness.testHandle
    return BrowserWindow.getAllWindows().find((w) => !known.has(w))?.id
  })
  assert.ok(startTray)
  await app.evaluate(async ({ BrowserWindow }, id) => {
    const win = BrowserWindow.fromId(id)
    if (win.webContents.isLoading())
      await new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
  }, startTray)
  await delay(410)
  const showing = () =>
    app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.isVisible(), startTray)
  const trayCalls = await quiet()
  check(!(await showing()) && !trayCalls.length, 'late tray does not steal focus', trayCalls)
  if (await showing()) await openTray()
  await foreground(handles.main)
  await delay(190)
  await openTray()
  await delay(260)
  const tray = await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).testHandle, startTray)
  await foreground(tray)
  await quiet()
  check(await showing(), 'explicit tray reopen')
  for (const role of ['desk', 'strip', 'card', 'pip'])
    await windows[role].evaluate((w) => w.setAlwaysOnTop(false))
  await app.evaluate(({ screen }) =>
    screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['workArea'])
  )
  // Simulate Explorer dropping a reused menu's topmost bit, too.
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).setAlwaysOnTop(false), startTray)
  await delay(1240)
  check(!!(style(tray, -20) & 8) && (await showing()), 'active tray layer restored')
  const obscured = layers(tray).filter((role) => role !== 'mini')
  check(!obscured.length, 'active tray stays above restored widgets', obscured)
  check(!(await quiet()).length, 'tray repair does not reactivate')
  await foreground(handles.main)
  const fading = await app.evaluate(({ BrowserWindow }, id) => {
    const win = BrowserWindow.fromId(id)
    win.emit('blur')
    const visible = win.isVisible()
    globalThis.trayProbe.emit('right-click', {})
    globalThis.foregroundProbe = win.testHandle
    return visible
  }, startTray)
  check(fading, 'ordinary tray dismissal keeps its fade')
  await delay(205)
  check(await showing(), 'rapid reopen cancels pending tray hide')
  await quiet()
  await foreground(witness)
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).emit('blur'), startTray)
  await delay(26)
  check(!(await showing()) || above(witness, tray), 'closing menu yields before fullscreen playback')
  await delay(204)
  check(!(await showing()), 'tray dismiss')
  await foreground(handles.main)
  for (const type of ['mini', 'main']) {
    const role = type
    await send({ type })
    await delay(48)
    assert.ok(minimize(handles[role], 7))
    await delay(340)
    check(
      (await parked(role)) && !(await visible(role === 'main' ? 'mini' : 'main')),
      role + ' minimize during switch'
    )
    await windows[role].evaluate((w) => w.showInactive())
    await delay(320)
    check(
      (await visible(role)) &&
        (await main.evaluate(() => !document.querySelector('main').style.translate)) &&
        (await mini.evaluate(() => getComputedStyle(document.documentElement).opacity === '1')),
      role + ' final animation state'
    )
  }
  await set({ deskTop: false, miniTop: false, miniClickThrough: true, reduce: true })
  await quiet()
  await send({ type: 'mini' })
  await delay(390)
  const clickThrough = await quiet()
  check(!clickThrough.length, 'click-through mini is passive', clickThrough)
  const pinned = ['strip', 'card', 'pip']
  for (const role of roles) await windows[role].evaluate((w) => w.events.splice(0))
  for (let i = 0; i < 3; i++) {
    await foreground(witness)
    await delay(280)
    check(
      pinned.every((role) => above(witness, handles[role])),
      'fullscreen order ' + i
    )
    await foreground(handles.mini)
    await delay(290)
    check(
      pinned.every((role) => pin(role)),
      'return order ' + i
    )
  }
  // DXGI can release a game and leave Windows without a new foreground
  // window. Keep yielding while it covers the display, then restore even
  // if no other application is activated.
  await foreground(witness)
  await delay(330)
  await foreground(0)
  await delay(325)
  check(pinned.every((k) => above(witness, handles[k])), 'still fullscreen during empty foreground')
  await app.evaluate(({ screen }) => {
    const bounds = screen.getPrimaryDisplay().bounds
    globalThis.witness.setBounds({ ...bounds, height: bounds.height - 150 })
  })
  await delay(360)
  check(pinned.every((k) => pin(k)), 'pins recover after interrupted fullscreen with no foreground')
  await app.evaluate(({ screen }) => globalThis.witness.setBounds(screen.getPrimaryDisplay().bounds))
  // The active window itself can leave fullscreen, with no foreground change.
  await foreground(witness)
  await delay(320)
  await app.evaluate(({ screen }) => {
    const area = screen.getPrimaryDisplay().workArea
    globalThis.witness.setBounds({ ...area, height: area.height - 36 })
  })
  await delay(330)
  check(
    pinned.every((role) => pin(role)),
    'leave fullscreen with same foreground'
  )
  for (const role of roles) {
    const events = await windows[role].evaluate((w) => w.events)
    check(events.length === 0, role + ' no hide, show or focus during fullscreen swaps', events)
  }
  check(!(await quiet()).length, 'no activation during repeated swaps')
  check(!pin('mini') && !pin('desk'), 'unpinned windows stay unpinned')
  check(
    (await visible('pip')) &&
      (await main.evaluate(async (id) => {
        const s = await window.light.initial()
        return s.session === id && !s.playing
      }, before)),
    'paused video and session retained'
  )
  // A closed mini surface must not activate the fallback player in
  // front of another application. Only destroy our own test window.
  await quiet()
  await windows.mini.evaluate((w) => w.destroy())
  await delay(420)
  const fallback = await quiet()
  check((await visible('main')) && !fallback.length, 'passive mini failure recovery', fallback)
  await app.evaluate(() => {
    globalThis.foregroundProbe = undefined
    globalThis.witness.destroy()
  })
}
