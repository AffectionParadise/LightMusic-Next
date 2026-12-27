// Only for public catalogue labels and their saved copies. Identifiers, links, lyrics and local tags
// must never be decoded or whitespace-normalised as display text.
const entities: Record<string, string> = {
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ensp: ' ', emsp: ' ',
  hellip: '…', middot: '·', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”'
}
function entity(original: string, key: string) {
  if (!key.startsWith('#')) return Object.hasOwn(entities, key) ? entities[key] : original
  const point = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1))
  if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return original
  return String.fromCodePoint(point)
}
export function displayText(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  let text = String(value).slice(0, 4096)
  if (/[&\\]/.test(text)) {
    // Decode a bounded second layer of punctuation, not arbitrary JSON escapes.
    text = text.replace(/\\+u(002[267f]|003[ce]|00a0)/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    for (let i = 0; i < 2 && text.includes('&'); i++)
      text = text.replace(/&(#[xX][a-fA-F0-9]{1,6}|#\d{1,7}|[a-z]{2,8});/g, entity)
  }
  return text
    .replace(/<\/?(?:em|strong|b|i|span|font|mark|a|div|p|br|u|small|sup|sub|img|script|style)\b[^<>]*>/gi, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .replace(/[\u200b\ufeff]/g, '')
    .trim()
    .slice(0, 512)
}

// Unstructured music bylines only. A plain slash can be part of AC/DC,
// and an ampersand alone isn't evidence that a band is two artists.
export function artistNames(value: unknown) {
  return displayText(value)
    .split(/、|\s+\/\s+|(?<=\p{Script=Han})\/|\/(?=\p{Script=Han})/u)
    .map(name => name.trim())
    .filter(Boolean)
    .slice(0, 30)
}
