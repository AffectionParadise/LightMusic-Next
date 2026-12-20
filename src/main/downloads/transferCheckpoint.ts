import { createHash } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { constants, createReadStream, createWriteStream } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { renditionChecksums, strongTag, validMediaRange } from '../../services/media/mediaResponse'

type Stamp = { tag: string; size: number; digest: string; source: string; bytes: number; segments?: number }
async function hash(path: string) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk)
  return h.digest('hex')
}
export { strongTag }
// RFC 9110 §§8.8.2.2, 13.1.5. Only fall back to Last-Modified when the
// server sent no entity tag. Require canonical HTTP dates with a generous
// clock margin on BOTH replies. A weak ETag never becomes a strong date.
function httpDate(value: unknown): value is string {
  return typeof value === 'string' && value.length === 29 && new Date(value).toUTCString() === value
}
// These providers identify an exact file using its MD5 checksum. This
// detects changed bytes only. Authentication and permissions still come
// from a fresh HTTPS resolution. The local prefix always uses SHA-256.
const fileTag = (tag: string) => /^file:[0-9a-f]{32}$/.test(tag)
function validator(r: Response, httpOnly = false) {
  const tag = r.headers.get('etag')
  if (tag !== null && !strongTag(tag)) return
  // An ETag belongs to one resource. A new URL for the same rendition
  // can point at a different mirror. Prefer the provider's file identity
  // when available and verify every byte before accepting a resumed file.
  // Older checkpoints still require their exact original HTTP validator.
  const digest = renditionChecksums.get(r)
  if (!httpOnly && digest && fileTag('file:' + digest)) return 'file:' + digest
  if (tag !== null) return tag
  const modified = r.headers.get('last-modified')
  const date = r.headers.get('date')
  if (httpDate(modified) && httpDate(date) && Date.parse(date) - Date.parse(modified) >= 60000)
    return modified
}
export function checkpointProblem(r: Response, size: number) {
  if (!Number.isSafeInteger(size) || size <= 0) return 'size'
  if (r.headers.has('content-encoding')) return 'encoded'
  if (!validator(r)) return r.headers.has('etag') ? 'weakTag' : 'noTag'
}
const erase = (path: string) => unlink(path).catch(() => {})

// Checkpoints live under the private profile. No URLs, cookies, user-supplied
// paths or track names are serialized. A changed entity always starts afresh.
export class TransferCheckpoint {
  private readonly file: string
  private readonly meta: string
  private checked?: Stamp
  constructor(
    private root: string,
    key: string
  ) {
    this.file = join(root, createHash('sha256').update(key).digest('hex') + '.partial')
    this.meta = this.file + '.json'
  }
  async clear() {
    await Promise.all([erase(this.meta), erase(this.file)])
  }
  matches(source: string) {
    return this.checked?.source === source
  }
  get ifRange() {
    const tag = this.checked?.tag
    return tag && !fileTag(tag) ? tag : undefined
  }
  async verifyRendition(path: string, signal: AbortSignal) {
    const tag = this.checked?.tag
    if (!tag || !fileTag(tag)) return true
    const digest = createHash('md5')
    for await (const bytes of createReadStream(path, { signal })) digest.update(bytes)
    return 'file:' + digest.digest('hex') === tag
  }
  async range() {
    const stamp = await this.read(
      (v) =>
        typeof v.tag === 'string' &&
        (strongTag(v.tag) || httpDate(v.tag) || fileTag(v.tag)) &&
        v.bytes < v.size &&
        v.segments === undefined
    )
    return stamp ? 'bytes=' + stamp.bytes + '-' : null
  }
  // DASH keeps its video and audio tracks separate until remuxing. A
  // completed video is still useful if the audio transfer was interrupted.
  async dashOffset(source: string, size: number, tag: string) {
    const stamp = await this.read(
      (v) =>
        strongTag(tag) &&
        v.tag === 'dash:' + tag &&
        v.source === source &&
        v.size === size &&
        v.bytes > 0 &&
        v.bytes <= size &&
        v.segments === undefined
    )
    return stamp?.bytes ?? 0
  }
  async saveDash(file: string, source: string, size: number, tag: string, bytes: number) {
    if (
      !strongTag(tag) ||
      !Number.isSafeInteger(size) ||
      !Number.isSafeInteger(bytes) ||
      bytes <= 0 ||
      bytes > size
    )
      return
    return this.persist(file, { tag: 'dash:' + tag, source, size, bytes })
  }
  async nextSegment(source: string, count: number) {
    const stamp = await this.read(
      (v) =>
        v.tag === 'ts' &&
        v.source === source &&
        v.size === count &&
        Number.isSafeInteger(v.segments) &&
        v.segments! > 0 &&
        v.segments! < count &&
        v.bytes % 188 === 0
    )
    return stamp?.segments ?? 0
  }
  private async read(valid: (v: Stamp) => boolean) {
    this.checked = undefined
    try {
      const info = await lstat(this.meta)
      if (!info.isFile() || info.size > 2048 || Date.now() - info.mtimeMs > 7 * 86400000) throw Error()
      const value: Stamp = JSON.parse(await readFile(this.meta, 'utf8'))
      const part = await lstat(this.file)
      if (
        !part.isFile() ||
        !valid(value) ||
        !Number.isSafeInteger(value.size) ||
        part.size !== value.bytes ||
        !value.bytes ||
        value.digest !== (await hash(this.file))
      )
        throw Error()
      this.checked = value
      return value
    } catch {
      await this.clear()
      return null
    }
  }
  accepts(response: Response, source: string) {
    const c = this.checked
    return (
      !!c &&
      response.status === 206 &&
      source === c.source &&
      (fileTag(c.tag)
        ? (!response.headers.has('etag') || strongTag(response.headers.get('etag'))) &&
          'file:' + renditionChecksums.get(response) === c.tag
        : validator(response, true) === c.tag) &&
      !response.headers.has('content-encoding') &&
      validMediaRange(response, 'bytes=' + c.bytes + '-') &&
      response.headers.get('content-range')?.endsWith('/' + c.size) === true
    )
  }
  async restore(temp: string, owned: () => void) {
    const c = this.checked
    if (!c) throw Error('missing checkpoint')
    await copyFile(this.file, temp, constants.COPYFILE_EXCL)
    owned()
    if ((await hash(temp)) !== c.digest) throw Error('checkpoint changed')
    return c.bytes
  }
  // A prefix is resumable only after both its data and metadata are on disk.
  async save(
    temp: string,
    r: Response,
    source: string,
    size: number,
    written?: number
  ): Promise<number | undefined> {
    const tag = validator(r)
    if (!tag || checkpointProblem(r, size)) return
    const bytes = written ?? (await lstat(temp)).size
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes >= size) return
    return this.persist(temp, { tag, source, size, bytes })
  }
  async saveSegments(temp: string, source: string, size: number, segments: number, bytes: number) {
    if (
      !Number.isSafeInteger(segments) ||
      segments < 1 ||
      segments >= size ||
      !Number.isSafeInteger(bytes) ||
      bytes <= 0 ||
      bytes % 188
    )
      return
    return this.persist(temp, { tag: 'ts', source, size, segments, bytes })
  }
  private async persist(temp: string, stamp: Omit<Stamp, 'digest'>) {
    const { bytes } = stamp
    await mkdir(this.root, { recursive: true })
    const tmp = join(this.root, crypto.randomUUID() + '.partial')
    try {
      // Bound the live snapshot to the prefix acknowledged by the file writer.
      await pipeline(createReadStream(temp, { end: bytes - 1 }), createWriteStream(tmp, { flags: 'wx' }))
      if ((await lstat(tmp)).size !== bytes) throw Error('incomplete checkpoint')
      const digest = await hash(tmp)
      await rename(tmp, this.file)
      const data = JSON.stringify({ ...stamp, digest })
      const prepared = this.meta + '.' + crypto.randomUUID()
      await writeFile(prepared, data, { flag: 'wx' })
      try {
        await rename(prepared, this.meta)
        return bytes
      } finally {
        await erase(prepared)
      }
    } finally {
      await erase(tmp)
    }
  }
}
