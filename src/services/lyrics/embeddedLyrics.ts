import type { ILyricsTag, IAudioMetadata } from 'music-metadata'
import { roleTag, companionRoles, type CompanionRole } from './vocalTrack'
import { legacyTags } from './legacyTags'
import { textQuality } from '../../core/lyricText'
import { stamp } from '../../core/neteaseLyrics'

// ID3 可存毫秒或 MPEG 帧号，帧时钟未知时仅保留文字，不补造时间戳。
export function embeddedLyrics(
  tags: ILyricsTag[] = [],
  sampleRate?: number,
  codec?: string,
  native: string[] = []
) {
  let best: string | undefined,
    quality = 0
  function offer(value: string | undefined) {
    const text = value?.slice(0, 1000000).trim()
    if (!text) return
    const score = /^\[\d+,\d+\].*?(?:<\d+[,:]|\(\d+,)/m.test(text)
      ? 3
      : /<(?:tt:)?tt[\s>]/i.test(text)
        ? /\bbegin\s*=\s*["']\d/.test(text)
          ? 2
          : 1
        : textQuality(text)
    if (score > quality) {
      best = text
      quality = score
    }
  }
  // 原生 LRC 可能包含 common.lyrics 丢弃的偏移量。
  for (const text of native) offer(text)
  for (const tag of tags) {
    const frames =
      sampleRate && /layer 3|layer iii|mp3/i.test(codec ?? '')
        ? ((sampleRate >= 32000 ? 1152 : 576) * 1000) / sampleRate
        : 0
    const factor = tag.timeStampFormat === 1 ? frames : tag.timeStampFormat === 2 ? 1 : 0
    if (tag.syncText?.length) {
      const rows = tag.syncText.slice(0, 50000)
      const timed =
        factor &&
        rows.every(
          (r) =>
            r.timestamp != null &&
            r.timestamp >= 0 &&
            Number.isSafeInteger(Math.round(r.timestamp * factor))
        )
      const breaks = rows.some((r) => /[\r\n]/.test(r.text))
      const compact =
        timed &&
        !breaks &&
        rows.length > 1 &&
        rows.every((r) => [...r.text].length <= 3) &&
        rows.some((r, i) => i > 0 && (r.timestamp! - rows[i - 1].timestamp!) * factor <= 500)
      const syllables = compact || breaks || rows.some((r) => /^\s|\s$/.test(r.text))
      let lyric = '',
        origin = -1
      for (const [i, row] of rows.entries()) {
        if (lyric.length > 1000000) break
        const text = row.text.replace(/[\r\n]+/g, '')
        const time = Math.round((row.timestamp ?? 0) * factor)
        if (
          i === 0 ||
          !syllables ||
          (compact && time - Math.round(rows[i - 1].timestamp! * factor) > 1500) ||
          /^[\r\n]/.test(row.text) ||
          /[\r\n]$/.test(rows[i - 1].text)
        ) {
          origin = time
          lyric += '\n' + (timed ? stamp(time) : '')
        }
        if (timed && syllables && text) {
          const end = rows[i + 1]?.timestamp
          lyric +=
            '<' + (time - origin) + ',' + (end ? Math.max(0, Math.round(end * factor) - time) : 0) + '>'
        }
        lyric += text
      }
      offer(lyric)
    }
    offer(tag.text)
  }
  return best
}

// 展平的 WM/Lyrics_Synchronised 数据头可紧密排列或按 DWORD 对齐，仅接受完整的 UTF-16LE 字符串和时间戳序列。
function synchronisedWindows(value: Uint8Array): ILyricsTag | undefined {
  if (value.length < 14 || value.length > 4000000 || value[0] !== 2 || value[1] !== 1) return
  const b = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  for (const pos of [2, 4]) {
    const length = b.readUInt32LE(pos),
      start = b.length - length
    if (start < pos + 6 || start % 2 || b.readUInt16LE(start - 2) !== 0) continue
    const rows: ILyricsTag['syncText'] = []
    let p = start
    while (p + 6 <= b.length && rows.length < 50000) {
      const from = p
      while (p + 6 <= b.length && b.readUInt16LE(p)) p += 2
      if (p + 6 > b.length) break
      const text = b.toString('utf16le', from, p)
      const timestamp = b.readUInt32LE(p + 2)
      if (timestamp > 604800000 || timestamp < (rows.at(-1)?.timestamp ?? 0) || text.includes('\ufffd'))
        break
      rows.push({ text, timestamp })
      p += 6
    }
    if (p === b.length && rows.length) return { contentType: 1, timeStampFormat: 2, syncText: rows }
  }
}

// ID3 描述符由写入工具命名。只有明确的轨道角色可拆分，语言码本身也可能就是原文。
export async function fileLyricTracks(file: string, metadata: IAudioMetadata) {
  const { common, format, native } = metadata
  const tracks = { lyric: [] as string[], translation: [] as string[], roman: [] as string[], kana: [] as string[] }
  function role(label: unknown) {
    if (typeof label !== 'string' || !label || label.length > 80) return
    return roleTag(label.trim().toLowerCase().replace(/^lyrics?[: _-]+/i, ''))?.[0]
  }
  const windows: ILyricsTag[] = []
  for (const tags of Object.values(native))
    for (const { id, value } of tags) {
      if (/^WM\/Lyrics_Synchronised$/i.test(id) && value instanceof Uint8Array) {
        const tag = synchronisedWindows(value)
        if (tag) windows.push(tag)
        continue
      }
      if (
        !/^(?:(?:TXXX|----:com\.apple\.iTunes|WM)[:/])?(?:(?:UN)?SYNC(?:ED|HRONI[ZS]ED)?LYRICS|LYRICS|ULT|USLT|©lyr)(?:[-_:][\w-]{2,16})?$/i.test(
          id
        )
      )
        continue
      const text =
        typeof value === 'string'
          ? value
          : value && typeof value === 'object' && 'text' in value
            ? value.text
            : undefined
      if (typeof text !== 'string') continue
      const descriptor = value && typeof value === 'object' && 'descriptor' in value ? value.descriptor : ''
      const suffix = /(?:lyrics|uslt|ult|©lyr)[-_:]([\w-]+)$/i.exec(id)?.[1]
      tracks[role(descriptor) ?? role(suffix) ?? 'lyric'].push(text)
    }
  const extra = /\.mp[23]$/i.test(file) ? await legacyTags(file).catch(() => undefined) : undefined
  if (extra?.text) tracks.lyric.push(extra.text)
  const tags = [...(common.lyrics ?? []), ...(extra?.sync ?? []), ...windows]
  const select = (key: CompanionRole | 'lyric') =>
    embeddedLyrics(tags.filter(t => (role(t.descriptor) ?? 'lyric') === key), format.sampleRate, format.codec, tracks[key])
  const lyric = select('lyric')
  const embeddedTracks: Partial<Record<CompanionRole, string>> = {}
  for (const k of companionRoles) {
    const track = select(k)
    if (track) embeddedTracks[k] = track
  }
  return { lyric, ...(lyric && Object.keys(embeddedTracks).length && { embeddedTracks }) }
}

export async function fileLyrics(file: string, metadata: IAudioMetadata) {
  return (await fileLyricTracks(file, metadata)).lyric
}
