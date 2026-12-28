import type { Local } from '../../shared/model'
// 部分 ID3 写入器误将 GBK 或 UTF-8 标为 ISO-8859-1。仅在出现连续完整汉字时纠正，保留孤立拉丁重音和 Unicode 原文。
const utf8 = new TextDecoder('utf-8', { fatal: true })
const gb = new TextDecoder('gb18030', { fatal: true })
export function tagText(value: string) {
  if (typeof value !== 'string' || !/[\x80-\xff]{4}/.test(value)) return value
  return value.replace(/[\x80-\xff]{4,}/g, (part) => {
    const b = Buffer.from(part, 'latin1')
    for (const decoder of [utf8, gb]) {
      if (decoder === gb && !/^(?:[\xb0-\xf7][\xa1-\xfe]){2,}$/.test(part)) continue
      try {
        const text = decoder.decode(b)
        if (/^\p{Script=Han}{2,}$/u.test(text)) return text
      } catch {
        /* 不完整的序列保留原样。 */
      }
    }
    return part
  })
}
export function repairTags(t: Local) {
  if (!t.path || t.remote || t.video) return
  if (t.tagTitle) {
    if (t.title === t.tagTitle) t.title = tagText(t.title)
    t.tagTitle = tagText(t.tagTitle)
  }
  for (const key of ['artist', 'album', 'albumArtist', 'composer', 'genre', 'version'] as const)
    if (t[key]) t[key] = tagText(t[key])
  if (Array.isArray(t.artists) && t.artists.some((v) => /[\x80-\xff]{4}/.test(v)))
    t.artists = t.artists.map(tagText)
}
