export function fileStem(pattern: string, fields: { title: string; artist: string; id: string }) {
  if (!pattern.includes('{title}')) throw Error('标题占位符缺失')
  const safe = pattern
    .replace(/\{(title|artist|id)}/g, (_, k: keyof typeof fields) => fields[k])
    .replace(/[\p{Cc}<>:"/\\|?*]/gu, '_')
    .trim()
    .slice(0, 150)
  // Reserve room for a suffix and companion files on UTF-8 volumes. Never
  // leave half a surrogate pair at the Windows filename boundary.
  let bytes = 0,
    end = 0
  for (const ch of safe) {
    const code = ch.codePointAt(0)!
    if (code >= 0xd800 && code <= 0xdfff) break
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
    if (bytes > 220) break
    end += ch.length
  }
  const value = safe.slice(0, end).replace(/[\s.]+$/, '') || 'LightMusic'
  return /^(aux|nul|prn|con|lpt[1-9¹²³]|com[1-9¹²³]) *(?:\.|$)/i.test(value) ? '_' + value : value
}
