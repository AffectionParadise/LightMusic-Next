import { createHash } from 'node:crypto'
import { checkpointDigest } from './downloadInspection'
import { pipeline } from 'node:stream/promises'
import { constants, createReadStream, createWriteStream } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { renditionChecksums, strongTag, validMediaRange } from '../../services/media/mediaResponse'
import { downloadResolvers, type ResolverFile } from '../../services/media/resolverStream'

type Stamp = {
  tag: string; size: number; digest: string; source: string; bytes: number; segments?: number
  resolver?: ResolverFile
}
export { strongTag }
// 依 RFC 9110 第 8.8.2.2 和 13.1.5 节，仅服务端未发实体标签时才回退到 Last-Modified。
// 两次响应均须有规范 HTTP 日期并留足时钟余量，弱 ETag 不得改作强日期校验。
function httpDate(value: unknown): value is string {
  return typeof value === 'string' && value.length === 29 && new Date(value).toUTCString() === value
}
// 来源用 MD5 或维基共享的 SHA-1 标识文件，身份和权限仍由新 HTTPS 解析确认，
// 本地前缀始终使用 SHA-256。
const commonsTag = (tag: string) => /^file:[0-9a-f]{40}$/.test(tag)
const fileTag = (tag: string) => /^file:[0-9a-f]{32}$/.test(tag) || commonsTag(tag)
function validator(r: Response, httpOnly = false) {
  const tag = r.headers.get('etag')
  const digest = renditionChecksums.get(r)
  // 共享原件的未加引号版本串只能辅助判断，绝不作为 If-Range。续读时重新比对目录原件摘要。
  if (
    !httpOnly &&
    digest &&
    /^[0-9a-f]{40}$/.test(digest) &&
    tag &&
    /^[0-9a-f]{32}$/i.test(tag) &&
    httpDate(r.headers.get('last-modified'))
  )
    return 'file:' + digest
  if (tag !== null && !strongTag(tag)) return
  // ETag 归属单一资源，同版本新地址可能指向其他镜像。优先使用来源的文件标识，接受续传前核验全部字节，
  // 旧检查点仍要求原始 HTTP 校验标识完全相同。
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
const erase = (path: string) => unlink(path).then(
  () => true,
  (error: NodeJS.ErrnoException) => error.code === 'ENOENT'
)

// 检查点存于私有资料目录，不序列化网址、Cookie、用户路径或曲名，实体改变则从头开始。
export class TransferCheckpoint {
  private readonly file: string
  private readonly meta: string
  private checked?: Stamp
  private empty = false
  constructor(
    private root: string,
    key: string
  ) {
    this.file = join(root, createHash('sha256').update(key).digest('hex') + '.partial')
    this.meta = this.file + '.json'
  }
  async clear() {
    // 同一传输中未找到可用断点时已经清理过一次。清理失败或再次落盘后仍须重试。
    if (this.empty) return
    const removed = await Promise.all([erase(this.meta), erase(this.file)])
    this.empty = removed.every(Boolean)
  }
  matches(source: string) {
    return this.checked?.source === source
  }
  get ifRange() {
    const tag = this.checked?.tag
    return tag && !fileTag(tag) ? tag : undefined
  }
  get resolver() {
    const hint = this.checked?.resolver
    if (hint && typeof hint.musicdl === 'boolean' && hint.bytes === this.checked?.size &&
        typeof hint.pathHash === 'string' && /^[0-9a-f]{64}$/.test(hint.pathHash)) return hint
  }
  async verifyRendition(path: string, signal: AbortSignal) {
    const tag = this.checked?.tag
    if (!tag || !fileTag(tag)) return true
    const digest = createHash(commonsTag(tag) ? 'sha1' : 'md5')
    for await (const bytes of createReadStream(path, { signal })) digest.update(bytes)
    return 'file:' + digest.digest('hex') === tag
  }
  async range() {
    // 实例只属于一次队列执行。已清空时重试不再探测同一路径；写入前缀会使空标记失效。
    // 有前缀时每次仍须重新核验元数据、文件内容和来源。
    if (this.empty) {
      this.checked = undefined
      return null
    }
    const stamp = await this.read(
      (v) =>
        typeof v.tag === 'string' &&
        (strongTag(v.tag) || httpDate(v.tag) || fileTag(v.tag)) &&
        v.bytes < v.size &&
        v.segments === undefined
    )
    return stamp ? 'bytes=' + stamp.bytes + '-' : null
  }
  // DASH 音视频轨在重新封装前分开保存，音频传输中断时已完成的视频仍可复用。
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
      this.empty = false
      const info = await lstat(this.meta).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
      })
      if (!info) {
        // 元数据缺失时仅清理可能残留的数据文件。失败时下次尝试仍会重新检查。
        this.empty = await erase(this.file)
        return null
      }
      if (!info.isFile() || info.size > 2048 || Date.now() - info.mtimeMs > 7 * 86400000) throw Error()
      // 两个路径彼此独立。失败时仍等另一侧读完才清理，避免 Windows 上文件句柄尚未释放。
      const [manifest, prefix] = await Promise.allSettled([readFile(this.meta, 'utf8'), lstat(this.file)])
      if (manifest.status === 'rejected' || prefix.status === 'rejected') throw Error()
      const value: Stamp = JSON.parse(manifest.value)
      const part = prefix.value
      if (
        !part.isFile() ||
        !valid(value) ||
        !Number.isSafeInteger(value.size) ||
        part.size !== value.bytes ||
        !value.bytes ||
        value.digest !== (await checkpointDigest(this.file, value.bytes))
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
        ? validator(response) === c.tag
        : validator(response, true) === c.tag) &&
      !response.headers.has('content-encoding') &&
      validMediaRange(response, 'bytes=' + c.bytes + '-') &&
      response.headers.get('content-range')?.endsWith('/' + c.size) === true
    )
  }
  async restore(temp: string, owned: () => void, header?: Buffer) {
    const c = this.checked
    if (!c) throw Error('missing checkpoint')
    await copyFile(this.file, temp, constants.COPYFILE_EXCL)
    owned()
    if ((await checkpointDigest(temp, c.bytes, header)) !== c.digest) throw Error('checkpoint changed')
    return c.bytes
  }
  // 前缀数据与元数据均落盘后才能续传。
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
    return this.persist(temp, { tag, source, size, bytes, resolver: downloadResolvers.get(r) }, written === undefined)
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
  private async persist(temp: string, stamp: Omit<Stamp, 'digest'>, closed = false) {
    const { bytes } = stamp
    await mkdir(this.root, { recursive: true })
    const tmp = join(this.root, crypto.randomUUID() + '.partial')
    try {
      // 已关闭的临时文件可一次复制。实时快照、分轨和分片仍只保留写入器已确认的前缀。
      if (closed) await copyFile(temp, tmp, constants.COPYFILE_EXCL)
      else await pipeline(createReadStream(temp, { end: bytes - 1 }), createWriteStream(tmp, { flags: 'wx' }))
      const digest = await checkpointDigest(tmp, bytes)
      this.empty = false
      await rename(tmp, this.file)
      const data = JSON.stringify({ ...stamp, digest })
      const prepared = this.meta + '.' + crypto.randomUUID()
      await writeFile(prepared, data, { flag: 'wx' })
      try {
        await rename(prepared, this.meta)
      } catch (error) {
        await erase(prepared)
        throw error
      }
      return bytes
    } catch (error) {
      await erase(tmp)
      throw error
    }
  }
}
