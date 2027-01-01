import assert from 'node:assert/strict'
import koffi from 'koffi'

const u = koffi.load('user32.dll')
const sendHit = u.func('intptr_t __stdcall SendMessageW(uintptr_t, uint32_t, uintptr_t, intptr_t)')
const context = u.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const clientRect = u.func('bool __stdcall GetClientRect(uintptr_t,void *)')
const map = u.func('bool __stdcall ClientToScreen(uintptr_t,void *)')
const getWindow = u.func('bool __stdcall GetWindowRect(uintptr_t, void *)')
const gdi = koffi.load('gdi32.dll')
const empty = gdi.func('uintptr_t __stdcall CreateRectRgn(int,int,int,int)')
const pt = gdi.func('bool __stdcall PtInRegion(uintptr_t,int,int)')
const free = gdi.func('bool __stdcall DeleteObject(uintptr_t)')
const get = u.func('int __stdcall GetWindowRgn(uintptr_t,uintptr_t)')

// 保留上一帧的实际裁剪规则，稳定复现新视口已经放大、原生尺寸消息尚未送达的顺序。
// 测试层只改变内容底色，透明度仍由预加载生成的裁剪规则决定。
export async function checkPendingClip(win, page) {
  const previous = await page.evaluate(() => ({
    clip: document.documentElement.style.clipPath, width: innerWidth, height: innerHeight
  }))
  assert.match(previous.clip, /^inset\(/)
  const layer = await win.evaluate((w, clip) => w.webContents.insertCSS(
    'html{clip-path:' + clip + '!important}html::after{content:"";position:fixed;inset:0;' +
    'background:#4b3a1b;z-index:2147483647;pointer-events:none}'), previous.clip)
  try {
    await win.evaluate(w => {
      const [width, height] = w.getSize()
      w.setSize(width + 44, height + 40)
    })
    await page.waitForFunction(old => innerWidth > old.width && innerHeight > old.height &&
      document.documentElement.style.clipPath !== old.clip, previous)
    const edge = await win.evaluate(async w => {
      const img = await w.webContents.capturePage()
      const { width, height } = img.getSize()
      const pixels = img.toBitmap()
      const alpha = (x, y) => pixels[(y * width + x) * 4 + 3]
      return [alpha(width - 1, height >> 1), alpha(width >> 1, height - 1)]
    })
    assert.deepEqual(edge, [255, 255], '旧裁剪尺寸不能在放大后的右边或底边露出桌面')
    console.log('PASS transparent pending resize', edge)
  } finally {
    await win.evaluate((w, key) => w.webContents.removeInsertedCSS(key), layer)
  }
}

export function checkRegion(
  hwnd,
  scale,
  { main = false, native = false, compat, expectedWidth, expectedHeight }
) {
  const previous = context(-4n)
  const region = empty(0, 0, 0, 0)
  try {
    const frame = Buffer.alloc(16),
      client = Buffer.alloc(16),
      point = Buffer.alloc(8)
    assert(
      getWindow(hwnd, frame) &&
        clientRect(hwnd, client) &&
        map(hwnd, point) &&
        (native || get(hwnd, region))
    )
    const left = point.readInt32LE(0),
      top = point.readInt32LE(4)
    const x = left - frame.readInt32LE(0),
      y = top - frame.readInt32LE(4)
    const width = client.readInt32LE(8),
      height = client.readInt32LE(12)
    // getBounds() 含不可见尺寸调整边框，向外取整两次。
    if (!main)
      assert(
        Math.abs(width / scale - expectedWidth) <= 2 && Math.abs(height / scale - expectedHeight) <= 2,
        JSON.stringify({ width, height, scale, expectedWidth, expectedHeight })
      )
    // 四条对角线在栅格边缘一个物理像素内应与预期曲线相交。透明保护区为抗锯齿预留一像素。
    const radius = (main ? 8 : 20) * scale
    if (!native)
      for (const right of [false, true])
        for (const bottom of [false, true]) {
          const inside = (i, j) =>
            pt(region, x + (right ? width - 1 - i : i), y + (bottom ? height - 1 - j : j))
          assert(!inside(0, 0))
          assert(inside(radius, 0) && inside(0, radius))
          for (let j = 0; j < radius; j++) {
            let i = 0
            while (i < radius && !inside(i, j)) i++
            const dist = Math.hypot(radius - i, radius - j - 0.5)
            assert(
              Math.abs(dist - radius) <= (main || compat ? 1 : 2),
              'offset curve ' + JSON.stringify({ scale, compat, right, bottom, i, j, dist })
            )
          }
        }
    const hit = (x, y) => Number(sendHit(hwnd, 0x84, 0, (y << 16) | (x & 65535)))
    const fw = frame.readInt32LE(8) - frame.readInt32LE(0)
    const fh = frame.readInt32LE(12) - frame.readInt32LE(4)
    if (main) {
      const reach = Math.ceil(18 * scale)
      for (const [right, bottom, code] of [
        [0, 0, 13],
        [1, 0, 14],
        [0, 1, 16],
        [1, 1, 17]
      ]) {
        let hits = 0
        for (let j = 0; j < reach && hits < 4; j += 2) {
          for (let i = 0; i < reach && hits < 4; i += 2) {
            const dx = right ? fw - 1 - i : i
            const dy = bottom ? fh - 1 - j : j
            if ((native || pt(region, dx, dy)) && hit(left - x + dx, top - y + dy) === code) hits++
          }
        }
        assert(hits >= 4, 'missing corner resize grip ' + code + ' at ' + scale + 'x (' + hits + ')')
      }
    }
    const edges = [
      [10, (i) => [i, y + (height >> 1)]],
      [11, (i) => [fw - 1 - i, y + (height >> 1)]]
    ]
    if (main) {
      edges.push([12, (i) => [x + (width >> 1), i]], [15, (i) => [x + (width >> 1), fh - 1 - i]])
    }
    for (const [code, point] of edges) {
      let hits = 0
      for (let i = 0; i < 12; i++) {
        const [dx, dy] = point(i)
        if ((native || pt(region, dx, dy)) && hit(left - x + dx, top - y + dy) === code) hits++
      }
      assert(hits >= 4, 'missing resize grip ' + code + ' at ' + scale + 'x (' + hits + ')')
    }
  } finally {
    free(region)
    context(previous)
  }
}
