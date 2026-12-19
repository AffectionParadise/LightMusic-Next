import koffi from 'koffi'

// Avoid competing with an existing player in the default slot. Native probes
// use the same DPI context, while Electron positions are in logical units.
export async function prepareTaskbarSlot(app) {
  const id = await app.evaluate(({ BrowserWindow }) => {
    const bar = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
    const h = bar.getNativeWindowHandle()
    return Number(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
  })
  const user = koffi.load('user32.dll')
  const find = user.func('intptr_t __stdcall FindWindowW(str16,str16)')
  const rect = user.func('int __stdcall GetWindowRect(intptr_t,void *)')
  const at = user.func('intptr_t __stdcall WindowFromPoint(int64_t)')
  const ancestor = user.func('intptr_t __stdcall GetAncestor(intptr_t,uint32)')
  const name = user.func('int __stdcall GetClassNameW(intptr_t,void *,int)')
  const data = Buffer.alloc(128)
  const probe = Buffer.alloc(16)
  if (!rect(find('Shell_TrayWnd', null), data) || !rect(id, probe)) return
  const point = Buffer.alloc(8)
  point.writeInt32LE(Math.floor((probe.readInt32LE() + probe.readInt32LE(8)) / 2))
  point.writeInt32LE(Math.floor((data.readInt32LE(4) + data.readInt32LE(12)) / 2), 4)
  const hwnd = Number(ancestor(at(point.readBigInt64LE()), 2))
  if (!hwnd || hwnd === id) return
  const n = name(hwnd, data, 64)
  if (data.toString('utf16le', 0, 2 * n) !== 'Chrome_WidgetWin_1' || !rect(hwnd, data)) return
  for (const i of [0, 4]) {
    const width = (b) => b.readInt32LE(i + 8) - b.readInt32LE(i)
    if (Math.abs(width(data) - width(probe)) > 2) return
  }
  await app.evaluate(({ BrowserWindow, screen }) => {
    const bar = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
    const a = screen.getPrimaryDisplay().workArea
    const b = bar.getBounds()
    const x = b.x + b.width + 20
    if (x + b.width > a.x + a.width) throw new Error('Insufficient width for two strips')
    bar.setPosition(x, b.y)
  })
  return hwnd
}
