// 在加载真正的主入口之前监听，连首帧之前的显示和刚打开就销毁的窗口也要检查。
import { app } from 'electron'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import koffi from 'koffi'

if (!process.env.LIGHTMUSIC_PROFILE) throw Error('窗口回归需要独立资料')
app.setAppPath(process.cwd())
const audit = { created: 0, shown: 0, failures: [] }
globalThis.backgroundAudit = audit
const user = process.platform === 'win32' && koffi.load('user32.dll')
const style = user && user.func('uint32 __stdcall GetWindowLongW(uintptr_t, int32)')
if (user) {
  // Windows 可在 Electron 没有收到 focus 时激活透明窗口。只订阅本进程的前台事件。
  const proc = koffi.proto('void __stdcall BackgroundEvent(intptr_t,uint32,uintptr_t,int32,int32,uint32,uint32)')
  const subscribe = user.func(
    'intptr_t __stdcall SetWinEventHook(uint32,uint32,intptr_t,BackgroundEvent *,uint32,uint32,uint32)'
  )
  const unsubscribe = user.func('int __stdcall UnhookWinEvent(intptr_t)')
  const callback = koffi.register(() => audit.failures.push({ reason: 'native foreground' }), koffi.pointer(proc))
  const hook = subscribe(3, 3, 0, callback, process.pid, 0, 0)
  if (!hook) throw Error('无法监听本次测试的前台窗口事件')
  app.once('will-quit', () => {
    if (unsubscribe(hook)) koffi.unregister(callback)
  })
}

app.on('browser-window-created', (_, win) => {
  ++audit.created
  const id = win.id
  const fail = reason => audit.failures.push({ id, reason })
  win.on('focus', () => fail('focus'))
  win.on('always-on-top-changed', (_, top) => { if (top) fail('top') })
  const check = () => {
    if (win.isFocused() || win.isFocusable() || win.isAlwaysOnTop()) fail('active')
    if (!win.isVisible()) return
    if (process.platform === 'linux' || win.getOpacity() !== 0) fail('visible')
    if (style) {
      const handle = win.getNativeWindowHandle()
      const flags = style(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE(), -20)
      // WS_EX_NOACTIVATE 防止激活，WS_EX_APPWINDOW 会强制添加任务栏按钮。
      if (!(flags & 0x08000000) || flags & 0x00040000) fail('style ' + flags.toString(16))
    }
  }
  win.on('show', () => { ++audit.shown; check() })
  win.on('restore', check)
  check()
})

await import(pathToFileURL(resolve('out/main/index.js')).href)
