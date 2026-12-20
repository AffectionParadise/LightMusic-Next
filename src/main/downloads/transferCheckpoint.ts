import { createHash } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { constants, createReadStream, createWriteStream } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validMediaRange } from '../../services/media/mediaResponse'

type Stamp = { tag: string; size: number; digest: string; source: string; bytes: number }
async function hash(path: string) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk)
  return h.digest('hex')
}
export const strongTag = (tag: string | null) => !!tag && /^"[^"\r\n]{1,250}"$/.test(tag)
export function checkpointProblem(r: Response, size: number) {
  if (!Number.isSafeInteger(size) || size <= 0) return 'size'
  if (r.headers.has('content-encoding')) return 'encoded'
  const tag = r.headers.get('etag')
  if (!tag) return 'noTag'
  if (!strongTag(tag)) return 'weakTag'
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
  async range() {
    try {
      const info = await lstat(this.meta)
      if (!info.isFile() || info.size > 2048 || Date.now() - info.mtimeMs > 7 * 86400000) throw Error()
      const value: Stamp = JSON.parse(await readFile(this.meta, 'utf8'))
      const part = await lstat(this.file)
      if (
        !part.isFile() ||
        !strongTag(value.tag) ||
        !Number.isSafeInteger(value.size) ||
        part.size !== value.bytes ||
        !value.bytes ||
        value.bytes >= value.size ||
        value.digest !== (await hash(this.file))
      )
        throw Error()
      this.checked = value
      return 'bytes=' + value.bytes + '-'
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
      response.headers.get('etag') === c.tag &&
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
    const tag = r.headers.get('etag')
    if (checkpointProblem(r, size)) return
    const bytes = written ?? (await lstat(temp)).size
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes >= size) return
    await mkdir(this.root, { recursive: true })
    const tmp = join(this.root, crypto.randomUUID() + '.partial')
    try {
      // Bound the live snapshot to the prefix acknowledged by the file writer.
      await pipeline(createReadStream(temp, { end: bytes - 1 }), createWriteStream(tmp, { flags: 'wx' }))
      if ((await lstat(tmp)).size !== bytes) throw Error('incomplete checkpoint')
      const digest = await hash(tmp)
      await rename(tmp, this.file)
      const data = JSON.stringify({ tag, source, size, bytes, digest })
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
