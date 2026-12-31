// 只在本地 Windows 11 桌面运行。合成后的亮点不会出现在 capturePage() 中。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { release, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { _electron as electron } from 'playwright'
import { desktopProbe } from '../helpers/main-corner-scan.mjs'

const build = Number(release().split('.')[2])
if (process.platform !== 'win32' || build < 22000) process.exit(0)
assert(process.argv.includes('--desktop-pixels'), 'Supply --desktop-pixels on a local desktop')
const user = koffi.load('user32.dll')
const ctx = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const client = user.func('int __stdcall GetClientRect(uintptr_t,void*)')
const origin = user.func('int __stdcall ClientToScreen(uintptr_t,void*)')
const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
const region = user.func('int __stdcall GetWindowRgnBox(uintptr_t,void*)')
const target = user.func('uintptr_t __stdcall WindowFromPoint(int64)')
const ancestor = user.func('uintptr_t __stdcall GetAncestor(uintptr_t,uint32)')
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-corner-pixels-'))
const prefs = {
  playerMaterial: 'follow', material: 'none', shadow: true, autoCheckUpdates: false,
  hotSearch: false, suggest: false, autoResume: false, onlineLyrics: false, reduce: true
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({ version: 1, data: {}, lists: [], prefs }))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  const win = await app.browserWindow(page)
  assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseHighContrastColors), false,
    'Turn off high contrast before checking the hidden border')
  await page.addStyleTag({ content: `
    html::after {
      content: ""; position: fixed; inset: 0 0 auto; height: 40px;
      pointer-events: none; z-index: 2147483647; background: #4b3a1b;
    }` })
  const hwnd = BigInt(await win.evaluate(async (w) => {
    w.setSize(760, 530)
    w.center()
    const { x, y, width } = w.getBounds()
    w.board = new w.constructor({
      show: false, frame: false, focusable: false, skipTaskbar: true, hasShadow: false,
      backgroundColor: '#1d1d1d', x: x - 32, y: y - 32, width: width + 64, height: 120
    })
    await w.board.loadURL('data:text/html,<style>html{background:%231d1d1d}</style>')
    w.board.showInactive()
    w.moveTop()
    const h = w.getNativeWindowHandle()
    return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
  }))
  const send = (cmd) => page.evaluate((cmd) => window.light.send(cmd), cmd)
  const patch = async (patch) => {
    await send({ type: 'settings', patch })
    await page.waitForFunction(async (expected) => {
      const { prefs } = await window.light.initial()
      return Object.entries(expected).every(([key, value]) => prefs[key] === value)
    }, patch)
  }
  const check = async (label, clipped = false) => {
    // 等待系统材质和窗口动画完成后，按实际客户区物理坐标取样。
    await delay(500)
    const old = ctx(-4n)
    const scan = desktopProbe()
    try {
      const box = Buffer.alloc(16)
      const point = Buffer.alloc(8)
      assert(client(hwnd, box) && origin(hwnd, point))
      const width = box.readInt32LE(8)
      const x = point.readInt32LE()
      const y = point.readInt32LE(4)
      const inset = Math.ceil(16 * dpi(hwnd) / 96)
      assert.equal(region(hwnd, box), clipped ? 3 : 0, label)
      for (const dx of [inset, width - 1 - inset]) {
        point.writeInt32LE(x + dx)
        assert.equal(BigInt(ancestor(target(point.readBigInt64LE()), 2)), hwnd, label + ' occluded')
      }
      const { pixels, stride } = scan.read([x, y, width, 3], true)
      for (const side of ['left', 'right']) {
        const rgb = (i, row = 0) => {
          const j = (row * stride + (side === 'left' ? i : width - 1 - i)) * 4
          return [pixels[j + 2], pixels[j + 1], pixels[j]]
        }
        const outside = rgb(0)
        const inside = rgb(inset, 2)
        const name = label + ' ' + side
        // 深灰衬底与棕色实心色块之间的抗锯齿只能混合这两种颜色。允许阴影及色彩管理的小幅偏差。
        assert(outside.every((v) => Math.abs(v - 29) <= 8), name + ' backdrop')
        assert(inside.every((v, k) => Math.abs(v - [75, 58, 27][k]) <= 8), name + ' fill')
        for (let i = 1; i <= inset; i++) {
          const color = rgb(i)
          assert(color.every((v, k) =>
            v >= Math.min(outside[k], inside[k]) - 6 && v <= Math.max(outside[k], inside[k]) + 6
          ), name + ' pixel ' + i + ' RGB ' + color)
        }
      }
      console.log('PASS', label, dpi(hwnd), 'DPI')
    } finally {
      scan.close()
      ctx(old)
    }
  }
  await check('startup')
  for (const material of ['mica', 'acrylic', 'none']) {
    await patch({ material })
    assert.equal(await page.evaluate(async () => (await window.light.initial()).materialActive),
      build >= 22621 && material !== 'none', material)
    await check(material)
  }
  if (build >= 22621) {
    await patch({ playerMaterial: 'acrylic' })
    for (const visible of [true, false]) {
      await page.evaluate((shown) => window.light.playerPage(shown), visible)
      await page.waitForFunction(async (shown) => (await window.light.initial()).materialActive === shown, visible)
      await check(visible ? 'player acrylic' : 'leave player')
    }
  }
  await patch({ shadow: false })
  await check('without shadow')
  await patch({ shadow: true, mainCornerCompatibility: true })
  await check('compatibility', true)
  await patch({ mainCornerCompatibility: false })
  await check('system')
  await send({ type: 'max' })
  await page.waitForFunction(async () => (await window.light.initial()).maximized)
  await send({ type: 'max' })
  await page.waitForFunction(async () => !(await window.light.initial()).maximized)
  await check('unmaximize')
  await win.evaluate((w) => w.board.destroy())
} finally {
  await app.close()
}
