import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { backgroundTest } from './testWindow'

// Windows may leave tool windows on every virtual desktop even though
// Explorer cloaks the player's taskbar window. Follow the shell's choice when available.
// Do not hide/show a renderer or modify the user's taskbar preferences.
const native = createRequire(import.meta.url)
const shellCloak = 2
const widgets = new Set<BrowserWindow>()
const covered = new Set<BrowserWindow>()
type Player = () => { player?: BrowserWindow; skip: boolean }
let owner: Player | undefined
let recall: (() => void) | undefined
let eventProc: ReturnType<typeof import('koffi').proto> | undefined
let refresh: (() => void) | undefined
let stop: (() => void) | undefined
let timer: NodeJS.Timeout | undefined
let pending: NodeJS.Immediate | undefined

function handle(win: BrowserWindow) {
  const b = win.getNativeWindowHandle()
  return b.length === 8 ? b.readBigUInt64LE() : b.readUInt32LE()
}

// Tool windows (including both "hide taskbar icon" options) do not
// necessarily receive a shell cloak. Keep only the desktop ID in memory.
// Never assign a desktop, write to Explorer or capture other window titles.
function desktopReader(ffi: typeof import('koffi')) {
  const read = ffi
    .load('advapi32.dll')
    .func('uint32 __stdcall RegGetValueW(intptr_t,str16,str16,uint32,void *,void *,void *)')
  const path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops'
  const size = Buffer.alloc(4)
  const data = Buffer.alloc(4096)
  function query(key: string) {
    size.writeUInt32LE(data.length)
    if (read(-2147483647, path, key, 8, null, data, size)) return
    const n = size.readUInt32LE()
    if (n > 0 && n % 16 === 0) return data.toString('hex', 0, n)
  }
  let home = query('CurrentVirtualDesktop')
  return (reset = false) => {
    const current = query('CurrentVirtualDesktop')
    if (current?.length !== 32 || /^0+$/.test(current)) return false
    if (reset) home = current
    if (current === home) return false
    // A fresh Windows account can lack these values before Win+Ctrl+D.
    // If the original desktop was removed, adopt the remaining one.
    const desktops = query('VirtualDesktopIDs')?.match(/.{32}/g)
    if (!desktops?.includes(current)) return false
    home ??= desktops[0]
    if (!home || !desktops.includes(home)) home = current
    return current !== home
  }
}

// A tray menu can be opened on a different desktop from its player.
// Remember the desktop of this invocation, not the one that owns playback.
export function watchMenuDesktop() {
  try {
    return desktopReader(native('koffi'))
  } catch {
    return undefined
  }
}

function start() {
  const ffi = native('koffi') as typeof import('koffi')
  const dwm = ffi.load('dwmapi.dll')
  const read = dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
  const write = dwm.func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
  const value = Buffer.alloc(4)
  const moved = desktopReader(ffi)
  let wasTool = false
  function sync() {
    pending = undefined
    const { player, skip } = owner?.() ?? { player: undefined, skip: false }
    if (player?.isDestroyed()) return
    if (player && read(handle(player), 14, value, 4) !== 0) return
    const hiddenByShell = !!player && !!(value.readUInt32LE() & shellCloak)
    const tool = !!player && (skip || !player.isVisible())
    const elsewhere = tool && moved()
    if (wasTool !== tool) {
      if (!tool && !hiddenByShell) moved(true)
      wasTool = tool
    }
    for (const win of widgets) {
      const away = elsewhere || (hiddenByShell && win !== player)
      if (win.isDestroyed() || covered.has(win) === away) continue
      value.writeUInt32LE(Number(away))
      if (write(handle(win), 13, value, 4) === 0) {
        if (away) covered.add(win)
        else {
          covered.delete(win)
          if (win.isVisible()) win.webContents.invalidate()
        }
      }
    }
  }
  function schedule() {
    pending ??= setImmediate(sync)
  }
  // Scope cloak events to this process and ignore echoes by committing
  // only actual changes. A desktop switch need not involve focus.
  const user = ffi.load('user32.dll')
  const proc = (eventProc ??= ffi.proto(
    'void __stdcall PlayerCloakEvent(intptr_t,uint32,uintptr_t,int32,int32,uint32,uint32)'
  ))
  const hook = user.func(
    'intptr_t __stdcall SetWinEventHook(uint32,uint32,intptr_t,PlayerCloakEvent *,uint32,uint32,uint32)'
  )
  const unhook = user.func('int __stdcall UnhookWinEvent(intptr_t)')
  const callback = ffi.register(schedule, ffi.pointer(proc))
  const id = hook(0x8017, 0x8018, 0, callback, process.pid, 0, 0)
  // Switching away from a tool window may change only the foreground.
  const focus = hook(3, 3, 0, callback, 0, 0, 0)
  let tick = 0
  timer = setInterval(() => {
    if (wasTool || !id || ++tick % 4 === 0) schedule()
  }, 250)
  refresh = schedule
  recall = () => {
    moved(true)
    clearImmediate(pending)
    sync()
  }
  return () => {
    refresh = recall = undefined
    const freed = !id || unhook(id)
    if ((!focus || unhook(focus)) && freed) ffi.unregister(callback)
    clearInterval(timer)
    clearImmediate(pending)
    timer = pending = undefined
  }
}

// Only explicit player actions may bring a taskbar-less player to this
// desktop. Never adopt it on passive focus, restore or playback events.
export function recallPlayer() {
  recall?.()
}

export function playerDesktop(reference: Player) {
  owner = reference
  refresh?.()
}

export function followPlayerDesktop(win: BrowserWindow) {
  if (process.platform !== 'win32' || backgroundTest) return
  try {
    stop ??= start()
  } catch {
    return
  }
  widgets.add(win)
  refresh?.()
  win.once('closed', () => {
    widgets.delete(win)
    covered.delete(win)
    if (widgets.size) return
    stop?.()
    stop = undefined
  })
}

export function onOtherDesktop(win: BrowserWindow) {
  return covered.has(win)
}
