// Interactive Windows check. All desktop and power transitions come from the
// person at the keyboard. No global shortcuts, screenshots or injected events.
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import koffi from 'koffi'
import { prepareTaskbarSlot } from './island-slot.mjs'

assert.equal(process.platform, 'win32')
const root = resolve('.scratch/runs')
mkdirSync(root, { recursive: true })
const run = mkdtempSync(join(root, 'island-observe-'))
const log = join(run, 'events.jsonl')
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'LightMusic-observe-')),
  LIGHTMUSIC_TEST_WINDOWS: 'visible'
}
delete env.ELECTRON_RUN_AS_NODE

function nativeReader(island, witness, existing) {
  const user = koffi.load('user32.dll')
  const fg = user.func('intptr_t __stdcall GetForegroundWindow()')
  const style = user.func('int32 __stdcall GetWindowLongW(intptr_t,int)')
  const rect = user.func('int __stdcall GetWindowRect(intptr_t,void *)')
  const at = user.func('intptr_t __stdcall WindowFromPoint(int64_t)')
  const ancestor = user.func('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
  const getName = user.func('int __stdcall GetClassNameW(intptr_t,void *,int)')
  const attribute = koffi
    .load('dwmapi.dll')
    .func('int __stdcall DwmGetWindowAttribute(intptr_t,uint32,void *,uint32)')
  const b = Buffer.alloc(16),
    point = Buffer.alloc(8),
    name = Buffer.alloc(128),
    cloak = Buffer.alloc(4)
  // Label external windows without retaining their titles, classes, PIDs or handles on disk.
  const labels = new Map([
    [island, 'island'],
    [witness, 'reference'],
    [0, 'none']
  ])
  if (existing) labels.set(existing, 'existing')
  let serial = 0
  function label(id) {
    const h = Number(id)
    if (!labels.has(h)) {
      const n = getName(h, name, 64)
      const cls = name.toString('utf16le', 0, n * 2)
      labels.set(
        h,
        /^(Progman|WorkerW|SHELLDLL_DefView)$/.test(cls)
          ? 'desktop'
          : /^Shell_(Secondary)?TrayWnd$/.test(cls)
            ? 'taskbar'
            : 'other-' + ++serial
      )
    }
    return labels.get(h)
  }
  function state(hwnd) {
    if (!rect(hwnd, b)) return { missing: true }
    const box = [0, 4, 8, 12].map((i) => b.readInt32LE(i))
    point.writeInt32LE(Math.floor((box[0] + box[2]) / 2))
    point.writeInt32LE(Math.floor((box[1] + box[3]) / 2), 4)
    const flags = style(hwnd, -16)
    return {
      visible: !!(flags & 0x10000000),
      minimized: !!(flags & 0x20000000),
      topmost: !!(style(hwnd, -20) & 8),
      noActivate: !!(style(hwnd, -20) & 0x08000000),
      cloaked: attribute(hwnd, 14, cloak, 4) === 0 ? cloak.readUInt32LE() : null,
      hit: label(ancestor(at(point.readBigInt64LE()), 2)),
      box
    }
  }
  return () => ({
    ...state(island),
    existing: existing ? state(existing) : undefined,
    foreground: label(fg()),
    referenceMinimized: !!(style(witness, -16) & 0x20000000)
  })
}

const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const main = await app.firstWindow()
  await main.waitForSelector('main > .ambient[data-art]')
  await app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    const a = screen.getPrimaryDisplay().workArea
    w.hide()
    w.setPosition(a.x, a.y)
  })
  const [strip] = await Promise.all([
    app.waitForEvent('window'),
    main.evaluate(() => window.light.send({ type: 'island' }))
  ])
  await strip.locator('.island-expand').waitFor()
  const existing = await prepareTaskbarSlot(app)
  const [card] = await Promise.all([app.waitForEvent('window'), strip.locator('.island-expand').click()])
  await card.locator('[data-action="dock"]').click()
  await card.locator('[data-action="dock"][aria-pressed=true]').waitFor()
  await Promise.all([card.waitForEvent('close'), card.locator('[data-action="collapse"]').click()])
  const observer = await app.evaluateHandle(async ({ BrowserWindow, screen, powerMonitor }) => {
    const island = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
    const a = screen.getPrimaryDisplay().workArea
    const witness = new BrowserWindow({
      title: '轻音 · 音乐岛实测',
      show: false,
      width: 368,
      height: 214,
      x: a.x + a.width - 396,
      y: a.y + a.height - 248,
      autoHideMenuBar: true,
      maximizable: false,
      backgroundColor: '#17222c',
      webPreferences: { sandbox: true, contextIsolation: true }
    })
    await witness.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<title>轻音 · 音乐岛实测</title><style>body{background:#17222c;color:#eff7fc;font:14px/1.65 system-ui;margin:18px 22px}b{color:#7ae0b6}p{margin:8px 0}small{color:#b9ccdc}</style>' +
            '<b>●  正在记录音乐岛窗口状态</b><p>① 按 Win+D，停 3 秒，再按一次还原。<br>② 按 Win+L 锁屏，稍后自行解锁。</p><small>解锁后等 5 秒。关闭此窗口可停止记录。</small>'
        )
    )
    witness.show()
    witness.focus()
    const id = (w) => {
      const h = w.getNativeWindowHandle()
      return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
    }
    const events = []
    const listen = (target, source, types) => {
      for (const event of types) target.on(event, () => events.push({ time: Date.now(), source, event }))
    }
    listen(powerMonitor, 'power', ['lock-screen', 'unlock-screen', 'suspend', 'resume'])
    listen(screen, 'display', ['display-metrics-changed', 'display-added', 'display-removed'])
    for (const [w, source] of [
      [island, 'island'],
      [witness, 'reference']
    ]) {
      listen(w, source, [
        'focus',
        'blur',
        'hide',
        'show',
        'minimize',
        'restore',
        'closed',
        'move',
        'always-on-top-changed'
      ])
    }
    return { ids: [id(island), id(witness)], drain: () => events.splice(0) }
  })
  const [islandId, witnessId] = await observer.evaluate((o) => o.ids)
  const read = nativeReader(islandId, witnessId, existing)
  const start = Date.now()
  function record(row) {
    appendFileSync(log, JSON.stringify(row) + '\n')
    if (row.source !== 'native') console.log(row.time - start, row.source, row.event)
  }
  let previous,
    locked = false,
    suspended = false,
    stopped = false
  const sample = () => {
    if (locked || suspended) return
    const state = read()
    const signature = JSON.stringify(state)
    if (signature === previous) return
    previous = signature
    record({ time: Date.now(), source: 'native', ...state })
  }
  sample()
  console.log('READY', basename(run), previous)
  const timer = setInterval(sample, 16)
  try {
    while (!stopped && Date.now() - start < 600000 && !existsSync(join(run, 'stop'))) {
      await sleep(180)
      for (const row of await observer.evaluate((o) => o.drain())) {
        record(row)
        if (row.source === 'power') {
          if (row.event === 'lock-screen') locked = true
          if (row.event === 'unlock-screen') locked = false
          if (row.event === 'suspend') suspended = true
          if (row.event === 'resume') suspended = false
          previous = undefined
        }
        if (row.event === 'closed') stopped = true
      }
    }
  } finally {
    clearInterval(timer)
    sample()
    record({ time: Date.now(), source: 'observer', event: 'end' })
  }
} finally {
  await app.close()
}
