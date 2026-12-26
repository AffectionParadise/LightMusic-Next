// Capture the composited desktop inside this test client's physical bounds.
// No desktop pixels are persisted. DWM shadows and one-pixel borders are
// outside webContents.capturePage(), especially for layered windows.
import assert from 'node:assert/strict'
import koffi from 'koffi'

// BGRA desktop surface. Ignore rounded corners, sparse icons and content.
// Report top, bottom, left, right. Measure the depth of a continuous black
// edge only when it covers the same fraction as the original line detector.
export function edgeBands(pixels, stride, w, h) {
  const luma = (j) => (pixels[j] + 2 * pixels[j + 1] + pixels[j + 2]) / 4
  return [
    [0, 1, w, stride],
    [(h - 1) * stride, 1, w, -stride],
    [0, stride, h, 1],
    [w - 1, stride, h, -1]
  ].map(([start, step, length, inset]) => {
    const count = Math.ceil((length - 64) / 4)
    const percentage = (n) => Math.round((100 * n) / count)
    let bright = 0,
      dark = 0,
      jump = 0,
      board = 0
    for (let k = 32; k < length - 32; k += 4) {
      const i = (start + step * k) * 4
      const v = luma(i)
      if (
        Math.abs(pixels[i] - 80) < 8 &&
        Math.abs(pixels[i + 1] - 207) < 8 &&
        Math.abs(pixels[i + 2] - 39) < 8
      )
        board++
      if (v > 242) bright++
      if (v < 3) dark++
      if (Math.abs(v - luma(i + 4 * inset)) > 85) jump++
    }
    let depth = 0
    if (percentage(dark) > 95) {
      for (depth = 1; depth < 64; depth++) {
        let black = 0
        for (let k = 32; k < length - 32; k += 4) {
          if (luma((start + step * k + depth * inset) * 4) < 3) black++
        }
        if (percentage(black) <= 95) break
      }
    }
    return [percentage(bright), percentage(dark), percentage(jump), depth, percentage(board)]
  })
}

export function desktopProbe() {
  const user = koffi.load('user32.dll')
  const gdi = koffi.load('gdi32.dll')
  const flush = koffi.load('dwmapi.dll').func('int __stdcall DwmFlush()')
  const screen = user.func('uintptr_t __stdcall GetDC(uintptr_t)')
  const release = user.func('int __stdcall ReleaseDC(uintptr_t,uintptr_t)')
  const make = gdi.func('uintptr_t __stdcall CreateCompatibleDC(uintptr_t)')
  const makeBuffer = gdi.func(
    'uintptr_t __stdcall CreateDIBSection(uintptr_t,void*,uint32,_Out_ void **,uintptr_t,uint32)'
  )
  const select = gdi.func('uintptr_t __stdcall SelectObject(uintptr_t,uintptr_t)')
  const dispose = gdi.func('int __stdcall DeleteObject(uintptr_t)')
  const close = gdi.func('int __stdcall DeleteDC(uintptr_t)')
  const blit = gdi.func('int __stdcall BitBlt(uintptr_t,int,int,int,int,uintptr_t,int,int,uint32)')
  const ready = gdi.func('int __stdcall GdiFlush()')
  const pixel = gdi.func('uint32 __stdcall GetPixel(uintptr_t,int,int)')
  const dc = screen(0)
  const target = make(dc)
  let current,
    original,
    pixels,
    stride = 0,
    rows = 0
  function reserve(w, h) {
    if (stride >= w && rows >= h) return
    if (current) {
      select(target, original)
      dispose(current)
      current = 0
    }
    const header = Buffer.alloc(40)
    stride = Math.ceil(w / 256) * 256
    rows = Math.ceil(h / 256) * 256
    header.writeUInt32LE(40)
    header.writeInt32LE(stride, 4)
    header.writeInt32LE(-rows, 8)
    header.writeUInt16LE(1, 12)
    header.writeUInt16LE(32, 14)
    const out = [null]
    current = makeBuffer(dc, header, 0, out, 0, 0)
    assert(current && out[0])
    original = select(target, current)
    pixels = new Uint8Array(koffi.view(out[0], stride * rows * 4))
  }
  return {
    flush() {
      assert.equal(flush(), 0)
    },
    sample([x, y, w, h], wait = true) {
      assert(w > 100 && h > 100)
      reserve(w, h)
      if (wait) assert.equal(flush(), 0)
      assert(blit(target, 0, 0, w, h, dc, x, y, 0x40cc0020) && ready())
      return edgeBands(pixels, stride, w, h)
    },
    // The four points just beyond the client must show the green board,
    // even on systems where GetWindowRect includes non-client grips.
    cleanMargins([x, y, w, h]) {
      return [
        [x - 2, y + 90],
        [x + w + 1, y + 90],
        [x + 90, y + h + 1],
        [x + 90, y - 2]
      ].every(([a, b]) => {
        const c = pixel(dc, a, b)
        return ((c >> 8) & 255) - Math.max(c & 255, (c >> 16) & 255) > 48
      })
    },
    // Read the four curves from the most recent sample on the green board.
    // Allow physical pixel rounding and the system's outer shadow.
    corners([, , w, h], scale) {
      const r = Math.round(8 * scale)
      return [0, 1, 2, 3].map((index) => {
        const board = (i, j) => {
          const x = index & 1 ? w - i - 1 : i
          const y = index & 2 ? h - j - 1 : j
          const offset = (y * stride + x) * 4
          return pixels[offset + 1] - Math.max(pixels[offset], pixels[offset + 2]) > 48
        }
        let error = 0
        for (let j = 0; j < r; j++) {
          let i = 0
          while (i <= r + 2 && board(i, j)) i++
          error = Math.max(error, Math.abs(Math.hypot(r - i, r - j - 0.5) - r))
        }
        return { outside: board(0, 0), inside: !board(r, r), error: Math.round(error * 10) / 10 }
      })
    },
    close() {
      if (current) {
        select(target, original)
        dispose(current)
      }
      close(target)
      release(0, dc)
    }
  }
}
