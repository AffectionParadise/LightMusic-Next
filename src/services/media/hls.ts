import { releaseAudioLists } from './meAudio'
import { releaseVideos } from './qiVideo'
import { stat, realpath, readFile } from 'node:fs/promises'
import { dirname, extname, resolve, relative, isAbsolute } from 'node:path'
const segments = new Map<string, { id: string; file: string }>()
// 切歌时主进程先释放路径，渲染器收到新会话前仍可能请求上一份清单。只记撤销的编号，不保留文件访问权。
const cancelled = new Map<string, string>()
const pending = new Set<{ id: string }>()
let cleanup: ReturnType<typeof setTimeout> | undefined

export function cancelledSegment(id: string, token: string) {
  return cancelled.get(token) === id
}

export function segment(id: string, token: string) {
  const found = segments.get(token)
  if (found?.id === id) return found.file
}
export function releaseStreams(keep?: ReadonlySet<string>) {
  for (const request of pending) if (!keep?.has(request.id)) pending.delete(request)
  if (segments.size) {
    for (const [token, segment] of segments) {
      if (keep?.has(segment.id)) continue
      segments.delete(token)
      if (cancelled.size >= 15000) cancelled.delete(cancelled.keys().next().value!)
      cancelled.set(token, segment.id)
    }
    clearTimeout(cleanup)
    cleanup = setTimeout(() => cancelled.clear(), 2000)
    cleanup.unref()
  }
  releaseVideos()
  releaseAudioLists(keep)
}
export async function manifest(id: string, file: string, signal?: AbortSignal) {
  const request = { id }
  pending.add(request)
  try {
    return await localList(id, file, () => {
      if (signal?.aborted || !pending.has(request)) throw new DOMException('已切换播放会话', 'AbortError')
    })
  } finally {
    pending.delete(request)
  }
}

async function localList(id: string, file: string, check: () => void) {
  check()
  if (
    !/^[a-f0-9]{64}$/.test(id) ||
    extname(file).toLowerCase() !== '.m3u8' ||
    (await stat(file)).size > 1048576
  )
    throw Error()
  const root = await realpath(dirname(file))
  const content = await readFile(file, 'utf8')
  if (
    !content.trimStart().startsWith('#EXTM3U') ||
    /#EXT-X-(KEY|SESSION-KEY|DEFINE)|[a-z]+:\/\//i.test(content)
  )
    throw Error()
  const paths = new Map<string, string>()
  function register(path: string) {
    if (
      paths.size > 5000 ||
      !path ||
      /[:?#%\\\x00]/.test(path) ||
      isAbsolute(path) ||
      !/[.](ts|m4s|m3u8|mp4|aac|vtt|mp3)$/i.test(path)
    )
      throw Error()
    if (!paths.has(path)) paths.set(path, crypto.randomUUID())
    return 'light://hls/' + id + '/' + paths.get(path)
  }
  const result = content
    .split(/\r?\n/)
    .map((line) => {
      line = line.trim()
      if (!line) return ''
      if (!line.startsWith('#')) return register(line)
      return line.replace(/URI="([^"]+)"/g, (_m, path) => 'URI="' + register(path) + '"')
    })
    .join('\n')
  // 全部路径通过校验后再一次性登记，避免中途切歌或校验失败留下半份清单。
  const checked = new Map<string, string>()
  for (const [path, token] of paths) {
    check()
    const dest = await realpath(resolve(root, path)),
      rel = relative(root, dest)
    if (rel.startsWith('..') || isAbsolute(rel) || !/[.](ts|m4s|m3u8|mp4|aac|vtt|mp3)$/i.test(dest))
      throw Error()
    checked.set(token, dest)
  }
  check()
  for (const [token, dest] of checked) {
    if (segments.size >= 15000) segments.delete(segments.keys().next().value!)
    segments.set(token, { id, file: dest })
  }
  return result
}
