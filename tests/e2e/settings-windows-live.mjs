// Opt-in interactive Windows run. Reads only taskbar matches and native hit targets.
// No mouse movement, input injection or changes to the shell's configuration.
import { _electron as electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import koffi from 'koffi'

assert.equal(process.platform, 'win32')
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-real-window-'))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    queue: [],
    prefs: {
      reduce: true,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      autoResume: false,
      miniCompatibility: true,
      hideTaskbarIcon: false,
      miniSkipTaskbar: false,
      lock: false,
      miniTop: false,
      deskTop: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const win = koffi.load('user32.dll')
const position = win.func('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
const flags = win.func('int __stdcall GetWindowLongW(intptr_t,int)')
const at = win.func('intptr_t __stdcall WindowFromPoint(int64_t)')
const ancestor = win.func('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
const getRect = win.func('int __stdcall GetWindowRect(intptr_t,void *)')
const find = win.func('intptr_t __stdcall FindWindowW(str16,str16)')
const dpi = win.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const taskbar = find('Shell_TrayWnd', null)
function tab(tag) {
  const script = `
 $ProgressPreference='SilentlyContinue'
 $ErrorActionPreference='Stop'
 Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
 $e=[System.Windows.Automation.AutomationElement]
 $root=$e::FromHandle([IntPtr]${taskbar})
 $items=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
 $hits=@($items|Where-Object{
   $_.Current.ClassName -eq 'Taskbar.TaskListButtonAutomationPeer' -and
   ($_.Current.Name.Contains($env:LM_TEST_TAG) -or $_.Current.AutomationId.Contains($env:LM_TEST_TAG))
 })
 Write-Output $hits.Count
 `
  return execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-OutputFormat',
      'Text',
      '-EncodedCommand',
      Buffer.from(script, 'utf16le').toString('base64')
    ],
    { encoding: 'utf8', env: { ...process.env, LM_TEST_TAG: tag }, windowsHide: true, timeout: 10000 }
  ).trim()
}
function hits(hwnd, under) {
  const prev = dpi(-4n)
  try {
    const r = Buffer.alloc(16)
    assert.ok(getRect(hwnd, r))
    const x = Math.floor((r.readInt32LE() + r.readInt32LE(8)) / 2)
    const y = Math.floor((r.readInt32LE(4) + r.readInt32LE(12)) / 2)
    const root = ancestor(at((BigInt(y) << 32n) | BigInt(x >>> 0)), 2)
    return Number(root) === hwnd ? 'window' : Number(root) === under ? 'under' : 'other'
  } finally {
    dpi(prev)
  }
}
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const main = await app.firstWindow()
  await main.locator('main').waitFor()
  const send = (c) => main.evaluate((c) => window.light.send(c), c)
  const set = (patch) => send({ type: 'settings', patch })
  const handle = async (role, back = false) => {
    const tag = 'LMProbe' + process.pid + role
    const result = await app.evaluate(
      ({ BrowserWindow }, { role, tag, back }) => {
        const target = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().endsWith('#' + role)
        )
        if (!target?.isVisible()) return
        const key = (w) => Number(w.getNativeWindowHandle().readBigUInt64LE())
        // Keep each taskbar button separate from other Electron windows.
        target.setTitle(tag)
        if (!back)
          target.setAppDetails({
            appId: 'org.lightmusic.test.' + tag,
            relaunchCommand: process.execPath,
            relaunchDisplayName: tag
          })
        if (back) {
          const bounds = target.getBounds()
          const receiver = new BrowserWindow({
            ...bounds,
            show: false,
            frame: false,
            focusable: false,
            skipTaskbar: true,
            backgroundColor: '#192437'
          })
          receiver.showInactive()
          globalThis.receiver = receiver
          target.moveTop()
        }
        return { id: key(target), under: back ? key(globalThis.receiver) : 0 }
      },
      { role, tag, back }
    )
    if (result) return { ...result, tag }
  }
  const get = async (role, back = false) => {
    for (let i = 0; i < 40; i++) {
      const data = await handle(role, back)
      if (data) return data
      await delay(100)
    }
    throw Error('window unavailable: ' + role)
  }
  const failures = []
  const check = (ok, label) => {
    if (!ok) failures.push(label)
  }
  async function task(role, pref) {
    const result = []
    for (const value of [false, true, false]) {
      console.log('checking', pref, value)
      await set({ [pref]: value })
      const { id, tag } = await get(role)
      await delay(450)
      assert.ok(id)
      result.push(Number(tab(tag)))
    }
    console.log(pref, JSON.stringify(result))
    check(result[0] === 1 && result[1] === 0 && result[2] === 1, pref)
  }
  async function floating(role, pin, lock) {
    const { id, under } = await get(role, true)
    for (const value of [false, true, false, true]) {
      await set({ [pin]: value })
      await delay(180)
      const actual = !!(flags(id, -20) & 8)
      console.log(pin, value, actual)
      check(actual === value, pin)
    }
    await app.evaluate(({ BrowserWindow }, role) => {
      const target = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#' + role))
      const receiver = globalThis.receiver
      receiver.setBounds(target.getBounds())
      receiver.setAlwaysOnTop(true)
      target.moveTop()
    }, role)
    for (const value of [false, true, false]) {
      await set({ [lock]: value })
      await delay(270)
      // Keep the test receiver immediately behind the real window, without
      // activating either or touching the user's cursor.
      assert.ok(position(under, id, 0, 0, 0, 0, 0x13))
      const target = hits(id, under)
      console.log(lock, value, target, 'transparent', !!(flags(id, -20) & 32))
      check(!!(flags(id, -20) & 32) === value, lock + ' WS_EX_TRANSPARENT')
      check(target === (value ? 'under' : 'window'), lock)
    }
    await app.evaluate(() => {
      globalThis.receiver.destroy()
      delete globalThis.receiver
    })
  }
  const mainWindow = await get('main')
  for (const value of [false,true,false]) {
    await set({ mainTop:value })
    await delay(180)
    check(!!(flags(mainWindow.id,-20) & 8) === value, 'mainTop')
    if (value) {
      await task('main', 'hideTaskbarIcon')
      check(!!(flags(mainWindow.id,-20) & 8), 'pin lost after taskbar change')
    }
    const { prefs } = await main.evaluate(() => window.light.initial())
    assert.equal(prefs.miniTop, false)
    assert.equal(prefs.mainTop, value)
  }
  console.log('mainTop, independent taskbar visibility and miniTop checked')
  await send({ type: 'mini' })
  await get('mini')
  await delay(650)
  await task('mini', 'miniSkipTaskbar')
  await floating('mini', 'miniTop', 'miniClickThrough')
  await send({ type: 'main' })
  await get('main')
  await send({ type: 'desktop' })
  await get('desktop')
  await delay(650)
  await floating('desktop', 'deskTop', 'lock')
  await send({ type: 'desktop' })
  assert.deepEqual(failures, [])
} finally {
  await app.evaluate(() => globalThis.receiver?.destroy()).catch(() => {})
  await app.close()
}
