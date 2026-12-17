import { open, realpath } from 'node:fs/promises'
import { dirname, resolve, isAbsolute, relative } from 'node:path'

// Inspect only bounded, local files. Never follow a URL or a path out of the
// playlist directory to classify a recording, even via a symbolic link.
async function prefix(file: string, maximum: number, whole = false) {
  const handle = await open(file, 'r')
  try {
    const info = await handle.stat()
    if (!info.isFile() || (whole && info.size > maximum)) throw Error()
    const data = Buffer.alloc(Math.min(maximum, info.size))
    const { bytesRead } = await handle.read(data)
    return data.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}
function audioTransport(bytes: Buffer) {
  // Inspect a complete MPEG-TS program map. Unknown or incomplete layouts
  // retain the previous video handling.
  for (let i = 0; i + 188 <= bytes.length; i += 188) {
    if (bytes[i] !== 0x47) return false
    if (!(bytes[i + 1] & 64) || !(bytes[i + 3] & 16)) continue
    let p = i + 4
    if (bytes[i + 3] & 32) p += 1 + bytes[p]
    p += 1 + bytes[p]
    if (p + 12 > i + 188 || bytes[p] !== 2 || (bytes[p + 1] & 0xf0) !== 0xb0) continue
    const end = p + 3 + (bytes.readUInt16BE(p + 1) & 4095) - 4
    if (end > i + 184) continue
    let audio = false
    for (
      let j = p + 12 + (bytes.readUInt16BE(p + 10) & 4095);
      j + 5 <= end;
      j += 5 + (bytes.readUInt16BE(j + 3) & 4095)
    ) {
      if ([1, 2, 16, 27, 36, 66, 234].includes(bytes[j])) return false
      if ([3, 4, 15, 17, 129, 135].includes(bytes[j])) audio = true
    }
    if (audio) return true
  }
  return false
}

export async function localHlsInfo(path: string) {
  const text = (await prefix(path, 1048576, true)).toString('utf8').trim()
  if (!text.startsWith('#EXTM3U') || /#EXT-X-(KEY|SESSION-KEY|DEFINE)|[a-z]+:\/\//i.test(text)) return
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  const files = lines.filter((l) => l && !l.startsWith('#'))
  const duration = lines.reduce((total, l) => total + (Number(l.match(/^#EXTINF:([\d.]+)/)?.[1]) || 0), 0)
  const result = (audio: boolean) => ({
    video: !audio,
    duration: Number.isFinite(duration) && text.includes('#EXT-X-ENDLIST') ? duration : 0
  })
  if (!files.length || files.length > 5000) return
  if (files.every((file) => /\.(aac|mp3)$/i.test(file))) return result(true)
  if (text.includes('#EXT-X-STREAM-INF:')) {
    const variants = lines.filter((l) => l.startsWith('#EXT-X-STREAM-INF:'))
    return result(
      variants.every(
        (l) => !/(?:RESOLUTION|VIDEO)=/.test(l) && /CODECS="(?:mp4a[\w.]*|opus|ac-3|ec-3)"/i.test(l)
      )
    )
  }
  const init = text.match(/#EXT-X-MAP:.*?URI="([^"]+)"/)?.[1] || files[0]
  if (!/\.(mp4|m4s|ts)$/i.test(init) || /[:?#%\\\x00]/.test(init) || isAbsolute(init)) return
  const root = await realpath(dirname(path))
  const dest = await realpath(resolve(root, init))
  const rel = relative(root, dest)
  if (rel.startsWith('..') || isAbsolute(rel) || !/\.(mp4|m4s|ts)$/i.test(dest)) return
  const bytes = await prefix(dest, 256 * 1024)
  if (/\.ts$/i.test(init)) return result(audioTransport(bytes))
  return result(bytes.includes('hdlr') && bytes.includes('soun') && !bytes.includes('vide'))
}
