import type { Local } from '../../shared/model'
import { joinTracks } from './lyricCompanions'
import { companionRoles } from './vocalTrack'
import type { LyricFormat } from '../../shared/lyricFiles'
import type { LyricsData } from './lyricFormats'
import { musicNotation } from './amllLyrics'
import { decodeSongText } from './lyricEncoding'
import { decodeLyrics } from './decodeLyrics'

export type LyricAsset = { format: LyricFormat; bytes: Buffer }
export type SourceLyrics = LyricsData & {
  native: LyricAsset
  tracks: Partial<Record<'trans' | 'roma', LyricAsset>>
}

// 部分服务只返回无文件名的文本，卡拉 OK 接口也可能返回普通 LRC，禁止按远程文件名推导路径或扩展名。
export function textFormat(text: string): LyricFormat {
  const head = text.trimStart()
  if (/^\{(?:title|t|artist|subtitle|start_of_chorus):/im.test(head)) return 'txt'
  if (/^\{@singer:/i.test(head)) return 'alrc'
  if (head.startsWith('{') && !/^\{.*"c"\s*:\s*\[.*"tx"\s*:/.test(head)) return 'json'
  if (/^\[\s*["{]/.test(head) && head.trimEnd().endsWith(']')) return 'json'
  if (/^karaoke\.add\s*\(/im.test(head)) return 'ksc'
  if (/^\[\d+:\d+(?:\.\d+)?\]<\d+>/m.test(head)) return 'trc'
  if (/^\[\d+:\d+(?:\.\d+)?\]\[(?:tt|tr|fu|ro)[:\]]/im.test(head)) return 'lrcx'
  if (/<sami\b/i.test(head)) return 'sami'
  if (/<(?:timedtext|MELODY|score-partwise|score-timewise)\b/i.test(head)) return 'xml'
  if (/<(?:[\w.-]+:)?tt[\s>]/i.test(head)) return 'ttml'
  if (/^(?:<\?xml[^>]*>\s*)?<(?:song|transcript|subtitles)(?:\s|>)/i.test(head)) return 'xml'
  const notation = musicNotation(head)
  if (notation) return notation
  if (/LyricContent\s*=/.test(head)) return 'qrc'
  if (/^\[kuwo:|<\d+,-\d+>/m.test(head)) return 'lrcx'
  if (/^\[\d+,\d+\]/m.test(head)) {
    if (/<-?\d+,-?\d+,\d+>/.test(head)) return 'krc'
    if (/\(\d+,\d+,\d+\)/.test(head)) return 'yrc'
    if (/\(\d+,\d+\)/.test(head)) return 'qrc'
    return 'krc'
  }
  if (/^WEBVTT\b/.test(head)) return 'vtt'
  if (/^\d+:\d\d:\d\d[,.]\d+\s+-->/m.test(head)) return 'srt'
  if (/^\[Script Info\]/i.test(head)) return 'ass'
  if (/^\s*\[\d+:\d+/m.test(head)) return 'lrc'
  if (/^\{.*"c"\s*:\s*\[.*"tx"\s*:/.test(head)) return 'yrc'
  if (head.startsWith('{')) return 'json'
  return 'txt'
}

async function unpack(raw: string | Buffer, type?: LyricFormat) {
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
  const header = bytes.toString('ascii', 0, 10).toLowerCase()
  const format =
    type ??
    (header.startsWith('krc1')
      ? 'krc'
      : header === 'tp=content'
        ? 'lrcx'
        : textFormat(decodeSongText(bytes)))
  if (/^\s*<(?:!doctype|html|body|script|head|error)\b/i.test(bytes.toString('utf8')))
    throw Error('Not lyrics')
  const parsed = await decodeLyrics(bytes, format)
  return { parsed, file: { format, bytes } }
}

// 扫描只保存原始标签。播放和离线导出使用相同解析入口，损坏的副轨不影响原文。
export async function embeddedDocument(track: Local) {
  if (!track.lyric) return
  const data = await decodeLyrics(Buffer.from(track.lyric), textFormat(track.lyric))
  const extra: NonNullable<Local['embeddedTracks']> = {}
  for (const key of companionRoles) {
    const value = track.embeddedTracks?.[key]
    if (typeof value !== 'string' || !value.trim()) continue
    const result = await unpack(value).catch(() => undefined)
    if (result) extra[key] = result.parsed.lyric
  }
  extra.translation ||= track.translation
  return joinTracks(data, extra)
}

// 主进程将来源数据和播放时钟分开，实时播放与重新导入共用同一文件解码器。
export async function sourceLyrics(
  raw: string | Buffer,
  format?: LyricFormat,
  translation?: string,
  roman?: string
): Promise<SourceLyrics> {
  const { parsed, file } = await unpack(raw, format)
  const result: SourceLyrics = { ...parsed, native: file, format: file.format, tracks: {} }
  if (typeof raw === 'string') result.sourceText ??= raw
  const extra: Pick<LyricsData, 'translation' | 'roman'> = {}
  for (const [key, suffix, data] of [
    ['translation', 'trans', translation],
    ['roman', 'roma', roman]
  ] as const) {
    if (!data?.trim() || data === result[key]) continue
    const aux = await unpack(data).catch(() => undefined)
    if (!aux) continue
    extra[key] = aux.parsed.lyric
    result.tracks[suffix] = aux.file
  }
  return { ...result, ...joinTracks(parsed, extra) }
}
