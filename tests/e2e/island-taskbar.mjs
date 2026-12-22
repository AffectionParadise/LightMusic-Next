import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import koffi from 'koffi'
import { testIslandTransitions } from './island-transitions.mjs'
import { prepareTaskbarSlot } from './island-slot.mjs'

// Opt-in desktop test. Only --autohide temporarily changes the Windows taskbar
// preference. No global shortcuts, desktop switching or power-state changes.
assert.equal(process.platform, 'win32')
const profile = mkdtempDisposableSync(join(tmpdir(), 'LightMusic-taskbar-'))
const shots = resolve('.scratch/runs/island-taskbar')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const user = koffi.load('user32.dll')
const find = user.func('intptr_t __stdcall FindWindowW(str16,str16)')
const position = user.func('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
const at = user.func('intptr_t __stdcall WindowFromPoint(int64_t)')
const rect = user.func('int __stdcall GetWindowRect(intptr_t,void *)')
const root = user.func('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
const foreground = user.func('intptr_t __stdcall GetForegroundWindow()')
const windowThread = user.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t,void *)')
const taskbar = find('Shell_TrayWnd', null)
assert.ok(taskbar, 'Explorer taskbar required')
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main > .ambient[data-art]')
  await app.evaluate(({ BrowserWindow, screen }) => {
    const main = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    const area = screen.getPrimaryDisplay().workArea
    main.hide()
    main.setPosition(area.x, area.y)
  })
  const create = async (action, mode) => {
    const event = app.waitForEvent('window')
    await action()
    const page = await event
    page.setDefaultTimeout(5000)
    await page.locator('[data-mode="' + mode + '"]').waitFor()
    return page
  }
  const toggleIsland = () => w.evaluate(() => window.light.send({ type: 'island' }))
  const openIsland = () => create(toggleIsland, 'strip')
  const strip = await openIsland()
  await prepareTaskbarSlot(app)
  const center = strip.locator('.island-expand')
  const snap = async (name) => {
    await strip.screenshot({ path: join(shots, name + '.png') })
    const styles = await center.evaluate((b) => ({
      active: b.matches(':focus'),
      visible: b.matches(':focus-visible'),
      outline: getComputedStyle(b).outlineStyle,
      tooltip: b.hasAttribute('data-tip') || !!b.querySelector('[data-tip]')
    }))
    assert.equal(styles.outline, 'none', name + ' should not frame the central text')
    assert.equal(styles.tooltip, false, name + ' should not open a rectangular tooltip')
  }
  const open = () => create(() => center.click(), 'wide')
  const collapse = async (card) => {
    const closed = card.waitForEvent('close')
    await card.locator('[data-action="collapse"]').click()
    await closed
    await strip.locator('[data-action="expand"][aria-expanded=false]').waitFor()
  }
  const card = await open()
  await snap('click')
  // Probe in one native coordinate space. Do not send a click to the user's desktop.
  const windowRect = async (page) => {
    const hwnd = await (await app.browserWindow(page)).evaluate((w) => {
      const h = w.getNativeWindowHandle()
      return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
    })
    const b = Buffer.alloc(16)
    assert.ok(rect(hwnd, b))
    return { hwnd, left: b.readInt32LE(), top: b.readInt32LE(4), right: b.readInt32LE(8), bottom: b.readInt32LE(12) }
  }
  const [above, below] = (await Promise.all([windowRect(card), windowRect(strip)])).sort(
    (a, b) => a.top - b.top
  )
  const left = Math.max(above.left, below.left)
  const right = Math.min(above.right, below.right)
  const gap = below.top - above.bottom
  assert.ok(right > left && gap > 1, 'expected separate windows with a clear vertical gap')
  const x = Math.floor((left + right) / 2)
  assert.equal(hit(x, above.bottom - 8), above.hwnd)
  assert.equal(hit(x, below.top + 8), below.hwnd)
  for (const fraction of [0.25, 0.5, 0.75]) {
    const target = hit(Math.round(left + (right - left) * fraction), above.bottom + Math.floor(gap / 2))
    assert.ok(target && target !== above.hwnd && target !== below.hwnd)
  }
  console.log('PASS I06 native gap hit testing', gap)
  const dock = card.locator('[data-action="dock"]')
  assert.ok(await dock.isVisible(), 'A bottom taskbar with space for the strip is required')
  await dock.click()
  await card.locator('[data-action="dock"][aria-pressed=true]').waitFor()
  await collapse(card)
  await snap('collapse')
  const native = await app.evaluate(({ BrowserWindow, screen }) => {
    const bar = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#island'))
    const b = bar.getBounds()
    const d = screen.getPrimaryDisplay()
    const h = bar.getNativeWindowHandle()
    return {
      hwnd: Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE()),
      b,
      bottom: d.workArea.y + d.workArea.height
    }
  })
  assert.ok(native.b.y >= native.bottom - 1)
  const { hwnd } = native
  const area = Buffer.alloc(16)
  assert.ok(rect(hwnd, area))
  const centerX = Math.floor((area.readInt32LE() + area.readInt32LE(8)) / 2)
  const centerY = Math.floor((area.readInt32LE(4) + area.readInt32LE(12)) / 2)
  function hit(x = centerX, y = centerY) {
    const point = Buffer.alloc(8)
    point.writeInt32LE(x)
    point.writeInt32LE(y, 4)
    return Number(root(at(point.readBigInt64LE()), 2))
  }
  async function restored(label) {
    const start = performance.now()
    while (hit() !== hwnd && performance.now() - start < 2700) await sleep(40)
    if (hit() !== hwnd) {
      const style = user.func('int32 __stdcall GetWindowLongW(intptr_t,int)')
      const b = Buffer.alloc(16)
      rect(hwnd, b)
      console.log('Recovery diagnostic', {
        visible: !!(style(hwnd, -16) & 0x10000000),
        topmost: !!(style(hwnd, -20) & 8),
        minimized: !!(style(hwnd, -16) & 0x20000000),
        moved: !area.equals(b),
        behindTaskbar: hit() === Number(taskbar),
        active: foreground() === hwnd,
        stripClosed: strip.isClosed()
      })
    }
    assert.equal(hit(), hwnd, label)
    console.log('PASS', label, Math.round(performance.now() - start), 'ms')
  }
  await restored('initial dock')
  const folded = await create(() => center.press('Enter'), 'wide')
  await collapse(folded)
  await restored('reopen and collapse')
  const dialog = await open()
  await dialog.waitForFunction(() => document.hasFocus())
  await sleep(180)
  await app.evaluate(({ BrowserWindow }) => {
    const bar = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#island'))
    bar.emit('will-move', {}, bar.getBounds())
    bar.hide()
  })
  await restored('drag cancelled without a move event')
  for (let i = 0; i < 12; i++) {
    const previous = foreground()
    assert.ok(position(hwnd, taskbar, 0, 0, 0, 0, 0x13))
    assert.equal(hit(), Number(taskbar), 'precondition: Explorer actually covers the island')
    await restored('behind Explorer ' + (i + 1))
    const active = foreground()
    assert.notEqual(Number(active), hwnd, 'recovery must not take focus')
    const pid = Buffer.alloc(4)
    windowThread(active, pid)
    assert.equal(
      active,
      previous,
      pid.readUInt32LE() === app.process().pid
        ? 'another test window took focus'
        : 'foreground changed outside the isolated test process'
    )
  }
  for (const operation of ['hide', 'lower', 'move', 'metrics']) {
    await app.evaluate(({ BrowserWindow, screen }, op) => {
      const bar = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#island'))
      if (op === 'hide') bar.hide()
      if (op === 'lower') bar.setAlwaysOnTop(false)
      if (op === 'move' || op === 'metrics') bar.setPosition(bar.getBounds().x, bar.getBounds().y - 86)
      if (op === 'metrics')
        screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['workArea'])
    }, operation)
    await restored(operation)
  }
  if (process.argv.includes('--transitions')) {
    await collapse(dialog)
    await testIslandTransitions({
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
    })
    await toggleIsland()
  } else await dialog.locator('[data-action="close"]').click()
  await w.waitForFunction(async () => !(await window.light.initial()).island)
  console.log('PASS visible taskbar, focus preservation, center click and keyboard activation')
} finally {
  await app.close()
  profile.remove()
}
