import { extname } from 'node:path'
import { openAsBlob } from 'node:fs'
import { open } from 'node:fs/promises'
import { parseBlob, parseFile, type IOptions } from 'music-metadata'
import { container } from './container'

export const audioHeaderBytes = 36

// 仅在容器明确时更正音频后缀。ID3 后可能是 AAC 或 MPEG，单个同步字不足以判别。
export function audioOverride(path: string, head: Buffer) {
  const ext = extname(path).slice(1).toLowerCase()
  if (!/^(mp3|m4a|aiff?|wav|flac|ogg|opus|aac)$/.test(ext)) return
  const mime = container(head, false)
  let actual: string
  switch (mime) {
    case 'audio/ogg':
      if (head[4] !== 0 || !(head[5] & 2) || !head[26]) return
      // 首包紧跟分段表，避免误改 Ogg 视频类型。
      if (head.toString('latin1', 27 + head[26], 35 + head[26]) === 'OpusHead') actual = 'opus'
      else if (head.toString('latin1', 27 + head[26], 34 + head[26]) === '\x01vorbis') actual = 'ogg'
      else return
      break
    case 'audio/wav':
      actual = 'wav'
      break
    case 'audio/flac':
      actual = 'flac'
      break
    case 'audio/aiff':
      actual = 'aiff'
      break
    case 'audio/mp4':
      actual = 'm4a'
      break
    default:
      return
  }
  if (actual !== ext && !(actual === 'aiff' && ext === 'aif')) return { ext: actual, mime }
}

export async function tagFormat(path: string) {
  const file = await open(path, 'r')
  try {
    const head = Buffer.alloc(audioHeaderBytes)
    const { bytesRead } = await file.read(head, 0, head.length, 0)
    const detected = audioOverride(path, head.subarray(0, bytesRead))
    // TagLib 用 MIME 识别编码，字段工具用后缀判断标签类型。
    return {
      detected,
      mime: detected ? 'taglib/' + detected.ext : undefined,
      tagPath: detected ? path + '.' + detected.ext : path
    }
  } finally {
    await file.close()
  }
}

// 以文件支持 Blob，让解析器可定位 Ogg 末页，无需读入整首录音或传入误导性后缀。
export async function localMetadata(
  path: string,
  override: ReturnType<typeof audioOverride>,
  options: IOptions = {}
) {
  if (!override) return parseFile(path, options)
  return parseBlob(await openAsBlob(path, { type: override.mime }), options)
}
