import { rasterMime } from '../shared/picture'

// 交给 Electron 解码前，同时限制 HTTP 正文大小和解码后像素数。
export function fitsCover(bytes: Buffer, minimum = 1) {
  const type = rasterMime(bytes)
  const fits = (w: number, h: number) => w >= minimum && h >= minimum && w <= 4096 && h <= 4096
  if (type === 'image/png')
    return bytes.length >= 24 && fits(bytes.readUInt32BE(16), bytes.readUInt32BE(20))
  if (type === 'image/webp' && bytes.length >= 30) {
    switch (bytes.toString('ascii', 12, 16)) {
      case 'VP8X':
        return !(bytes[20] & 2) && fits(1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3))
      case 'VP8L':
        return (
          bytes[20] === 47 &&
          fits(1 + (bytes.readUInt16LE(21) & 16383), 1 + ((bytes.readUInt32LE(21) >>> 14) & 16383))
        )
      case 'VP8 ':
        return fits(bytes.readUInt16LE(26) & 16383, bytes.readUInt16LE(28) & 16383)
    }
  }
  if (type !== 'image/jpeg') return false
  // JPEG 尺寸位于可选 EXIF 或 ICC 数据后的帧起始段。
  for (let pos = 2; pos + 4 <= bytes.length && bytes[pos] === 255;) {
    while (bytes[pos] === 255) pos++
    const marker = bytes[pos++]
    if (pos + 2 > bytes.length || marker === 0xda || marker === 0xd9) break
    const length = bytes.readUInt16BE(pos)
    if (length < 2 || pos + length > bytes.length) break
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return length >= 7 && fits(bytes.readUInt16BE(pos + 5), bytes.readUInt16BE(pos + 3))
    pos += length
  }
  return false
}
