import type { Local } from '../../shared/model'
// Some ID3 writers label GBK or UTF-8 bytes as ISO-8859-1. Require a run of
// whole Chinese characters. Never reinterpret isolated Latin accents or Unicode.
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
        /* Leave incomplete sequences as written. */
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
