import { createHash, randomUUID } from 'node:crypto'
import { lstat, open, rename, stat, unlink, writeFile, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'

const maxPicture = 32 * 1024 * 1024
type Picture = { type?: string; data: Uint8Array }

// Trust the image bytes, not the container's optional MIME/type field.
function imageType(data: Buffer) {
  if (data.length < 12) return
  if (data.readUIntBE(0, 3) === 0xffd8ff) return 'jpeg'
  if (data.readUInt32BE(0) === 0x89504e47 && data.readUInt32BE(4) === 0x0d0a1a0a) return 'png'
  const tag = data.toString('ascii', 0, 4)
  if (tag === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  if (tag === 'GIF8') return 'gif'
  if (tag.startsWith('BM')) return 'bmp'
  if (data.toString('ascii', 4, 12) === 'ftypavif') return 'avif'
}
async function save(bytes: Uint8Array, dir: string) {
  if (!bytes?.byteLength || bytes.byteLength > maxPicture) return
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ext = imageType(data)
  if (!ext) return
  const file = createHash('sha256').update(data).digest('hex') + '.' + ext
  const path = join(dir, file)
  // Different tracks often share a cover. Never truncate a file the player is decoding.
  const valid = () =>
    stat(path).then(
      (info) => info.size === data.length,
      () => false
    )
  if (!(await valid())) {
    const temp = join(dir, randomUUID() + '.cover.tmp')
    try {
      await writeFile(temp, data, { flag: 'wx' })
      await rename(temp, path)
    } catch (error) {
      await unlink(temp).catch(() => {})
      if (!(await valid())) throw error
    }
  }
  return 'light://cover/' + file
}

// Some M4A encoders put type 0, BMP, or an incorrect type in covr/data.
// Only descend through the metadata path. Skip the audio payload by offset.
async function appleCover(file: FileHandle, dir: string) {
  const header = Buffer.alloc(16)
  let budget = 4096,
    remaining = maxPicture * 2
  async function boxes(
    start: number,
    end: number,
    parent: string,
    depth: number
  ): Promise<string | undefined> {
    if (depth > 8) return
    while (start + 8 <= end && --budget >= 0) {
      const { bytesRead } = await file.read(header, 0, Math.min(end - start, 16), start)
      if (bytesRead < 8) return
      const kind = header.toString('latin1', 4, 8)
      let length = header.readUInt32BE(0),
        body = start + 8
      if (length === 1) {
        if (bytesRead < 16) return
        length = Number(header.readBigUInt64BE(8))
        body += 8
      } else if (length === 0) length = end - start
      const next = start + length
      if (!Number.isSafeInteger(next) || next < body || next > end) return
      if (parent === 'covr' && kind === 'data') {
        const size = next - body - 8
        if (size >= 12 && size <= maxPicture && size <= remaining) {
          remaining -= size
          const bytes = Buffer.allocUnsafe(size)
          const read = await file.read(bytes, 0, size, body + 8)
          if (read.bytesRead === size) {
            const url = await save(bytes, dir)
            if (url) return url
          }
        }
      } else if (['moov', 'udta', 'meta', 'ilst', 'covr'].includes(kind)) {
        // ISO meta is a FullBox, QuickTime also allows a plain container.
        if (kind === 'meta' && body + 4 <= next) {
          if ((await file.read(header, 0, 4, body)).bytesRead !== 4) return
          if (header[0] === 0 && header.readUInt32BE(0) < 8) body += 4
        }
        const found = await boxes(body, next, kind, depth + 1)
        if (found) return found
      }
      start = next
    }
  }
  return boxes(0, (await file.stat()).size, '', 0)
}

// A sibling image never takes priority over the audio file's own front cover.
export async function folderArtwork(path:string,dir:string){
  const before=await lstat(path)
  if(!before.isFile()||before.nlink!==1)return
  const handle=await open(path,'r')
  try{
    const info=await handle.stat()
    if(before.dev!==info.dev||before.ino!==info.ino||!info.isFile()||info.nlink!==1||!info.size||info.size>maxPicture)return
    const bytes=Buffer.alloc(info.size)
    const {bytesRead}=await handle.read(bytes,0,info.size,0)
    if(bytesRead===info.size)return await save(bytes,dir)
  }finally{await handle.close()}
}

export async function embeddedCover(path: string, dir: string, pictures: Picture[] = []) {
  const front = pictures.find((p) => p.type === 'Cover (front)')
  if (front) {
    const url = await save(front.data, dir)
    if (url) return url
  }
  for (const pic of pictures) {
    if (pic === front) continue
    const url = await save(pic.data, dir)
    if (url) return url
  }
  if (!/\.m4a$/i.test(path)) return
  const file = await open(path, 'r')
  try {
    return await appleCover(file, dir)
  } finally {
    await file.close()
  }
}
