import { releaseAudioLists } from './meAudio'
import { releaseVideos } from './qiVideo'
import { stat, realpath, readFile } from 'node:fs/promises'
import { dirname, extname, resolve, relative, isAbsolute } from 'node:path'
const segments = new Map<string, { id: string; file: string }>()
export function segment(id: string, token: string) {
  const found = segments.get(token)
  if (found?.id === id) return found.file
}
export function releaseStreams(keep?: ReadonlySet<string>) {
  if (keep) {
    for (const [token, segment] of segments) if (!keep.has(segment.id)) segments.delete(token)
  } else segments.clear()
  releaseVideos()
  releaseAudioLists(keep)
}
export async function manifest(id: string, file: string) {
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
  for (const [path, token] of paths) {
    const dest = await realpath(resolve(root, path)),
      rel = relative(root, dest)
    if (rel.startsWith('..') || isAbsolute(rel) || !/[.](ts|m4s|m3u8|mp4|aac|vtt|mp3)$/i.test(dest))
      throw Error()
    if (segments.size >= 15000) segments.delete(segments.keys().next().value!)
    segments.set(token, { id, file: dest })
  }
  return result
}
