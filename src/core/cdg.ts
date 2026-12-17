// CD+G carries 300 24-byte packets per second. Keep an indexed framebuffer
// so palette updates affect tiles already on screen, including XOR highlights.
export class CdgDecoder {
  private pixels = new Uint8Array(300 * 216)
  private palette = new Uint8Array(16 * 3)
  private index = 0
  private x = 0
  private y = 0
  private transparent = -1
  constructor(private readonly packets: Uint8Array) {}
  advance(seconds: number, rgba: Uint8ClampedArray) {
    const target = Math.min(this.packets.length, Math.max(0, Math.floor(seconds * 300) * 24))
    let changed = this.index === 0
    if (target < this.index) {
      this.pixels.fill(0)
      this.palette.fill(0)
      this.x = this.y = this.index = 0
      this.transparent = -1
      changed = true
    }
    for (; this.index + 24 <= target; this.index += 24) {
      if ((this.packets[this.index] & 63) !== 9) continue
      const cmd = this.packets[this.index + 1] & 63
      const d = this.packets.subarray(this.index + 4, this.index + 20)
      const color = d[0] & 15
      if (cmd === 1 && !(d[1] & 15)) this.pixels.fill(color)
      else if (cmd === 2) {
        for (let y = 0; y < 216; y++) {
          const row = y * 300
          if (y < 12 || y >= 204) this.pixels.fill(color, row, row + 300)
          else {
            this.pixels.fill(color, row, row + 6)
            this.pixels.fill(color, row + 294, row + 300)
          }
        }
      } else if (cmd === 6 || cmd === 38) {
        const left = (d[3] & 63) * 6,
          top = (d[2] & 31) * 12
        if (left >= 300 || top >= 216) continue
        for (let y = 0; y < 12; y++)
          for (let x = 0; x < 6; x++) {
            const pos = (y + top) * 300 + left + x
            const ink = d[(d[4 + y] >> (5 - x)) & 1] & 15
            this.pixels[pos] = cmd === 6 ? ink : this.pixels[pos] ^ ink
          }
      } else if (cmd === 30 || cmd === 31) {
        for (let i = 0; i < 8; i++) {
          const rgb = ((d[i * 2] & 63) << 6) | (d[i * 2 + 1] & 63)
          const offset = (cmd === 30 ? 0 : 24) + i * 3
          this.palette[offset] = (rgb >> 8) * 17
          this.palette[offset + 1] = ((rgb >> 4) & 15) * 17
          this.palette[offset + 2] = (rgb & 15) * 17
        }
      } else if (cmd === 28) this.transparent = color
      else if (cmd === 20 || cmd === 24) {
        this.x = Math.min(5, d[1] & 7)
        this.y = Math.min(11, d[2] & 15)
        const dx = [0, 6, -6, 0][(d[1] >> 4) & 3],
          dy = [0, 12, -12, 0][(d[2] >> 4) & 3]
        if (dx || dy) {
          const old = this.pixels.slice()
          for (let y = 0; y < 216; y++)
            for (let x = 0; x < 300; x++) {
              const u = x - dx,
                v = y - dy
              this.pixels[y * 300 + x] =
                cmd === 20 && (u < 0 || u >= 300 || v < 0 || v >= 216)
                  ? color
                  : old[((v + 216) % 216) * 300 + ((u + 300) % 300)]
            }
        }
      } else continue
      changed = true
    }
    if (!changed) return false
    for (let y = 0, p = 0; y < 192; y++)
      for (let x = 0; x < 288; x++) {
        const color = this.pixels[(y + this.y + 12) * 300 + x + this.x + 6]
        rgba[p++] = this.palette[color * 3]
        rgba[p++] = this.palette[color * 3 + 1]
        rgba[p++] = this.palette[color * 3 + 2]
        rgba[p++] = color === this.transparent ? 0 : 255
      }
    return true
  }
}
