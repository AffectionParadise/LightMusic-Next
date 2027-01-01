import { constants } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { copyFile, lstat, open, rename, unlink } from 'node:fs/promises'
import { MessageChannelMain, nativeImage, type WebContents } from 'electron'
import type { Local, TagPatch } from '../../shared/model'
import { maxArt } from '../../shared/tags'
import { artworkCandidates, rasterMime } from '../../shared/picture'
import { fetchArtwork } from '../fetchArtwork'
import { fitsCover } from '../coverSize'
import { downloadFields } from '../../shared/download'
import { artwork } from '../../services/search/sourceSearch'
import { responseBytes } from '../../services/media/remote'
import { metadataTask } from '../worker'
import { optionalAsset } from './downloadBody'

// 重写分段 HLS 文件中的 moov 可使分片偏移失效。仅遍历顶层容器，跳过可能很大的音频数据。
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

// 部分 nativeImage 仅支持 PNG 和 JPEG。主窗口预加载仅接收一次性回复端口和限长图片数据，不提供网址或路径。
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

export async function coverImage(
  track: Local,
  recording: Local,
  signal: AbortSignal,
  contents?: WebContents
) {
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
      const response = await fetchArtwork(candidate, AbortSignal.any([signal, AbortSignal.timeout(2000)]))
      // 原尺寸 JPEG 缩小前可能超过嵌入标签预算，仍须限制像素数并对结果应用 maxArt。
      const jpeg = /^image\/jpeg(?:;|$)/i.test(response.headers.get('content-type') || '')
      const inputLimit = jpeg ? 8 * 1024 * 1024 : maxArt
      if (Number(response.headers.get('content-length')) > inputLimit) {
        await response.body?.cancel()
        continue
      }
      const bytes = await responseBytes(response, inputLimit)
      if (bytes.length > maxArt && rasterMime(bytes) !== 'image/jpeg') continue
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
      // 缺失或无效封面不得破坏原图和文字标签。
    }
  }
}

// 仅发布验证通过的副本。标签写入器崩溃、空间不足或不支持容器时，磁盘仍保留完整下载。
export async function tagDownload(
  part: string,
  ext: string,
  track: Local,
  control: AbortSignal,
  recording = track,
  contents?: WebContents,
  mode: 'all' | 'tags' | 'cover' | 'withoutCover' = 'all',
  lyric?: { text: string; written: boolean }
) {
  if (!/^\.(mp3|m4a|mp4|flac|aiff?|ogg|opus|wav)$/.test(ext)) return
  if ((ext === '.m4a' || ext === '.mp4') && !(await regularM4a(part).catch(() => false))) return
  const patch = downloadFields(track, recording)
  if (!Object.keys(patch).length) return
  if (mode === 'tags') return stagedTags(part, ext, patch, control)
  // 首张封面各尺寸都停滞时，也要为替代封面留时间。
  const fallback = recording !== track && !!(recording.remote?.albumThumbUrl || recording.remote?.coverImgUrl)
  const deadline = Date.now() + 4500
  // 跳过嵌图时不请求主封面或备用封面，歌词与文字标签仍可独立写入。
  let cover = mode === 'withoutCover' ? undefined : await optionalAsset(control, fallback ? 3000 : 4500, (signal) =>
    coverImage(track, track, signal, contents)
  )
  if (mode !== 'withoutCover' && !cover && fallback && deadline > Date.now())
    cover = await optionalAsset(control, Math.max(1, deadline - Date.now()), (signal) =>
      coverImage(recording, recording, signal, contents)
    )
  if (mode === 'cover') return cover ? stagedTags(part, ext, { cover }, control) : undefined
  if (lyric?.text) {
    const withLyrics = { ...patch, lyrics: lyric.text }
    const tagged = await stagedTags(part, ext, cover ? { ...withLyrics, cover } : withLyrics, control)
    if (tagged !== undefined) {
      lyric.written = true
      return tagged
    }
    if (cover) {
      const textOnly = await stagedTags(part, ext, withLyrics, control)
      if (textOnly !== undefined) {
        lyric.written = true
        return textOnly
      }
    }
  }
  if (cover) {
    const tagged = await stagedTags(part, ext, { ...patch, cover }, control)
    if (tagged !== undefined) return tagged
  }
  // 不支持的图片不能阻止写入文字标签，重试时从原始字节重新复制，禁止复用改写了一半的容器。
  return stagedTags(part, ext, patch, control)
}
function locked(error: unknown) {
  return ['EBUSY', 'EAGAIN', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException)?.code || '')
}

// Windows 索引器可能在验证后、发布前打开文件。保留已验证成果，避免重写大型标签。
async function retryLocked(operation: () => Promise<void>, signal?: AbortSignal) {
  for (const wait of [0, 60, 140, 260, 500]) {
    if (wait) await delay(wait, undefined, { signal })
    signal?.throwIfAborted()
    try {
      await operation()
      return
    } catch (error) {
      if (!locked(error) || wait === 500) throw error
    }
  }
}
async function stagedTags(part: string, ext: string, patch: TagPatch, control: AbortSignal) {
  // 索引器可能短暂占用新文件。临时文件系统错误只重试一次，始终基于完整原始下载。
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await writeCopy(part, ext, patch, control)
    } catch (error) {
      control.throwIfAborted()
      const code = (error as NodeJS.ErrnoException).code
      if (process.env.LIGHTMUSIC_TAG_TEST) {
        const reason =
          code && /^(?:E[A-Z_]+|MODULE_NOT_FOUND)$/.test(code)
            ? code
            : error instanceof Error && error.name === 'TimeoutError'
              ? 'timeout'
              : 'worker'
        console.error('LM_CHECK tag.' + reason)
      }
      if (attempt || !locked(error)) return
      await delay(150, undefined, { signal: control })
    }
  }
}
async function writeCopy(part: string, ext: string, patch: TagPatch, control: AbortSignal) {
  const staged = join(dirname(part), crypto.randomUUID() + '.part' + ext)
  let owned = false
  try {
    control.throwIfAborted()
    await copyFile(part, staged, constants.COPYFILE_EXCL)
    owned = true
    const signal = AbortSignal.any([control, AbortSignal.timeout(20000)])
    // 并行构建可能在任务间替换 metadata.js 及分块。只有启动失败才向外抛模块错误码，
    // 标签和解析错误由工作线程另行处理。手动编辑不重试。
    let written: string[]
    for (let n = 0; ; n++) {
      try {
        written = await metadataTask<string[]>({ files: [staged], patch, download: true }, signal)
        break
      } catch (error) {
        signal.throwIfAborted()
        const code = (error as NodeJS.ErrnoException).code
        if (n >= 5 || (code !== 'MODULE_NOT_FOUND' && code !== 'ERR_MODULE_NOT_FOUND')) throw error
        if (process.env.LIGHTMUSIC_TAG_TEST) console.error('LM_CHECK tag.startup.' + code)
        await delay(125 * 2 ** n, undefined, { signal })
      }
    }
    if (written[0] !== staged) {
      if (process.env.LIGHTMUSIC_TAG_TEST) console.error('LM_CHECK tag.rejected')
      return
    }
    const file = await lstat(staged)
    signal.throwIfAborted()
    if (!file.isFile() || file.nlink !== 1 || !file.size) return
    await retryLocked(async () => {
      const current = await lstat(staged)
      if (
        !current.isFile() ||
        current.nlink !== 1 ||
        current.ino !== file.ino ||
        current.dev !== file.dev ||
        current.size !== file.size ||
        current.mtimeMs !== file.mtimeMs
      )
        throw Error('Tagged copy changed')
      signal.throwIfAborted()
      await rename(staged, part)
    }, signal)
    owned = false
    return file.size
  } finally {
    if (owned) await retryLocked(() => unlink(staged)).catch(() => {})
  }
}
