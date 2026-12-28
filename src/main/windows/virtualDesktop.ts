import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { backgroundTest } from './testWindow'

// 资源管理器隐藏播放器任务栏窗口后，Windows 仍可能在所有虚拟桌面显示工具窗。尽量遵从系统选择，
// 不切换渲染端显隐或修改用户任务栏偏好。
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

// 工具窗（含两个隐藏任务栏图标选项）未必收到系统隐藏标记。仅在内存保存桌面标识，
// 不分配桌面、不写入资源管理器、不采集其他窗口标题。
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
    // 新 Windows 账号首次按 Win+Ctrl+D 前可能缺这些值。原桌面被删除后采用剩余桌面。
    const desktops = query('VirtualDesktopIDs')?.match(/.{32}/g)
    if (!desktops?.includes(current)) return false
    home ??= desktops[0]
    if (!home || !desktops.includes(home)) home = current
    return current !== home
  }
}

// 托盘菜单可在播放器所在桌面之外打开，记住本次调用的桌面，避免误用播放所在桌面。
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
  // 隐藏事件仅限本进程，只提交实际变化以忽略回传。桌面切换未必伴随焦点变化。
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
  // 切离工具窗可能仅改变前台窗口。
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

// 仅明确的播放器操作可把无任务栏播放器带到本桌面，被动聚焦、恢复或播放事件不得改变其桌面归属。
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
