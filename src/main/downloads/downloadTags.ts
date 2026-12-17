import { constants } from 'node:fs'
import { copyFile, lstat, open, rename, unlink } from 'node:fs/promises'
import { nativeImage } from 'electron'
import type { Local, TagPatch } from '../../shared/model'
import { maxArt } from '../../shared/tags'
import { artworkCandidates, rasterMime } from '../../shared/picture'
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

async function coverImage(track: Local, signal: AbortSignal) {
  const url = artwork(track.remote?.albumThumbUrl)
  if (!url) return
  for (const candidate of artworkCandidates(url, true)) {
    if (signal.aborted) break
    try {
      const response = await fetch(candidate, { signal, redirect: 'error', credentials: 'omit' })
      if (Number(response.headers.get('content-length')) > maxArt) {
        await response.body?.cancel()
        continue
      }
      const bytes = await responseBytes(response, maxArt)
      if (signal.aborted || !fitsCover(bytes)) continue
      const image = nativeImage.createFromBuffer(bytes)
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
export async function tagDownload(part: string, ext: string, track: Local, control: AbortSignal) {
  if (!/^\.(mp3|m4a|flac|aiff?|ogg|opus|wav)$/.test(ext)) return
  const staged = part + ext
  let owned = false
  try {
    control.throwIfAborted()
    if (ext === '.m4a' && !(await regularM4a(part))) return
    const patch: TagPatch = { title: track.title, artist: track.artist, album: track.album }
    const cover = await optionalAsset(control, 4000, (signal) => coverImage(track, signal))
    if (cover) patch.cover = cover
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
