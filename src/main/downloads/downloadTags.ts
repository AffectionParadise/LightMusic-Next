import { constants } from 'node:fs'
import { copyFile, lstat, open, rename, unlink } from 'node:fs/promises'
import { MessageChannelMain, nativeImage, type WebContents } from 'electron'
import type { Local, TagPatch } from '../../shared/model'
import { maxArt } from '../../shared/tags'
import { artworkCandidates, rasterMime } from '../../shared/picture'
import { downloadFields } from '../../shared/download'
import { artwork } from '../../services/search/sourceSearch'
import { responseBytes } from '../../services/media/remote'
import { metadataTask } from '../worker'
import { optionalAsset } from './downloadBody'

// Rewriting moov in a segmented HLS download can invalidate fragment offsets.
// Walk top-level boxes only, skipping the (potentially very large) audio payload.
async function regularM4a(path: string) {
  const file = await open(path, 'r')
  try {
    const end = (await file.stat()).size
    const header = Buffer.alloc(16)
    let offset = 0,
      movie = false,
      audio = false
    for (let i = 0; i < 1024 && offset + 8 <= end; i++) {
      const { bytesRead } = await file.read(header, 0, header.length, offset)
      if (bytesRead < 8) return false
      const size = header.readUInt32BE(0)
      const type = header.toString('ascii', 4, 8)
      if (type === 'moof' || (size === 1 && bytesRead < 16)) return false
      const length = size === 1 ? Number(header.readBigUInt64BE(8)) : size || end - offset
      if (length < (size === 1 ? 16 : 8) || length > end - offset) return false
      if (type === 'moov') movie = true
      if (type === 'mdat') audio = true
      offset += length
    }
    return offset === end && movie && audio
  } finally {
    await file.close()
  }
}

// Bound decoded pixels as well as the HTTP body before asking Electron to decode.
function fitsCover(bytes: Buffer) {
  const type = rasterMime(bytes)
  const fits = (w: number, h: number) => w > 0 && h > 0 && w <= 4096 && h <= 4096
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
  // JPEG dimensions live in the start-of-frame segment, after optional EXIF/ICC data.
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

// Some nativeImage builds only decode PNG/JPEG. Give the main preload a
// single-use reply port and bounded image bytes, never the URL or a file path.
function decodeWebP(contents: WebContents, bytes: Buffer, signal: AbortSignal) {
  return new Promise<Buffer | undefined>((resolve) => {
    if (contents.isDestroyed() || signal.aborted) return resolve(undefined)
    const { port1, port2 } = new MessageChannelMain()
    const stop = () => finish()
    function finish(result?: Buffer) {
      signal.removeEventListener('abort', stop)
      port1.removeAllListeners()
      port1.close()
      resolve(result)
    }
    signal.addEventListener('abort', stop, { once: true })
    port1.once('close', stop)
    port1.once('message', ({ data }) => {
      if (data instanceof ArrayBuffer && data.byteLength <= maxArt) {
        const png = Buffer.from(data)
        if (rasterMime(png) === 'image/png' && fitsCover(png)) return finish(png)
      }
      stop()
    })
    port1.start()
    try {
      contents.postMessage('download-webp', Uint8Array.from(bytes).buffer, [port2])
    } catch {
      port2.close()
      stop()
    }
  })
}

async function coverImage(track: Local, recording: Local, signal: AbortSignal, contents?: WebContents) {
  const urls = new Set<string>()
  for (const item of [track, recording]) {
    for (const value of [item.remote?.albumThumbUrl, item.remote?.coverImgUrl]) {
      const url = artwork(value)
      if (url) for (const candidate of artworkCandidates(url, true)) urls.add(candidate)
    }
  }
  for (const candidate of urls) {
    if (signal.aborted) break
    try {
      const response = await fetch(candidate, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
        redirect: 'error',
        credentials: 'omit'
      })
      if (Number(response.headers.get('content-length')) > maxArt) {
        await response.body?.cancel()
        continue
      }
      const bytes = await responseBytes(response, maxArt)
      if (signal.aborted || !fitsCover(bytes)) continue
      let image = nativeImage.createFromBuffer(bytes)
      if (image.isEmpty() && contents && rasterMime(bytes) === 'image/webp') {
        const decoded = await decodeWebP(contents, bytes, signal)
        if (decoded && !signal.aborted) image = nativeImage.createFromBuffer(decoded)
      }
      if (image.isEmpty()) continue
      const { width, height } = image.getSize()
      const png = (
        Math.max(width, height) > 1200
          ? image.resize(width >= height ? { width: 1200 } : { height: 1200 })
          : image
      ).toPNG()
      if (png.length && png.length <= maxArt) return 'data:image/png;base64,' + png.toString('base64')
    } catch {
      // A missing/invalid cover must leave existing pictures and text tagging intact.
    }
  }
}

// Only publish a verified copy. The complete transfer stays intact on disk even
// if the tag writer crashes, runs out of space, or cannot handle a container.
export async function tagDownload(
  part: string,
  ext: string,
  track: Local,
  control: AbortSignal,
  recording = track,
  contents?: WebContents
) {
  if (!/^\.(mp3|m4a|flac|aiff?|ogg|opus|wav)$/.test(ext)) return
  if (ext === '.m4a' && !(await regularM4a(part).catch(() => false))) return
  const patch = downloadFields(track, recording)
  if (!Object.keys(patch).length) return
  const cover = await optionalAsset(control, 4500, (signal) => coverImage(track, recording, signal, contents))
  if (cover) {
    const tagged = await stagedTags(part, ext, { ...patch, cover }, control)
    if (tagged !== undefined) return tagged
  }
  // Never let an unsupported picture block the text tags. Always retry on a
  // fresh copy of the original bytes, not a partly rewritten container.
  return stagedTags(part, ext, patch, control)
}
async function stagedTags(part: string, ext: string, patch: TagPatch, control: AbortSignal) {
  const staged = part + ext
  let owned = false
  try {
    control.throwIfAborted()
    await copyFile(part, staged, constants.COPYFILE_EXCL)
    owned = true
    const signal = AbortSignal.any([control, AbortSignal.timeout(20000)])
    const written = await metadataTask<string[]>({ files: [staged], patch, download: true }, signal)
    if (written[0] !== staged) return
    const file = await lstat(staged)
    signal.throwIfAborted()
    if (!file.isFile() || file.nlink !== 1 || !file.size) return
    await rename(staged, part)
    owned = false
    return file.size
  } catch {
    control.throwIfAborted()
  } finally {
    if (owned) await unlink(staged).catch(() => {})
  }
}
