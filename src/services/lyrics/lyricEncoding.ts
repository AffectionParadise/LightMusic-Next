// Keep Unicode deterministic. Only probe legacy encodings when strict UTF-8 failed.
// Small samples are ambiguous, so keep the historic GB18030 choice on ties.
function legacy(bytes: Buffer) {
  const head = bytes.subarray(0, 8192)
  const hint = /\[(?:encoding|charset):\s*([\w-]+)\]|<\?xml[^>]*encoding=["']([\w-]+)/i.exec(
    head.toString('latin1')
  )
  const declared = hint?.[1] || hint?.[2]
  if (
    declared &&
    /^(?:big5|gbk|gb18030|shift[_-]jis|euc-kr|windows-125[0126]|iso-8859-[18])$/i.test(declared)
  )
    return declared
  let best = 'gb18030',
    rank = -Infinity
  for (const code of ['gb18030', 'big5', 'shift_jis', 'euc-kr', 'windows-1252', 'windows-1251']) {
    const s = new TextDecoder(code)
      .decode(head, { stream: bytes.length > head.length })
      .replace(/\[[^\]\r\n]*\]|<[\d,.:-]+>/g, '')
    const count = (pattern: RegExp) => s.match(pattern)?.length || 0
    const han = count(/\p{Script=Han}/gu)
    const invalid = count(/[\u0080-\u009f\uE000-\uF8FF\uFFFD]/g)
    let score = -12 * invalid - 2 * count(/[\uff61-\uff9f]/g)
    if (code.startsWith('windows')) {
      const latin = count(/[a-z]/gi)
      const cyr = count(/[а-яё]/gi)
      score += code === 'windows-1251' ? (cyr >= 3 && !latin ? cyr * 0.8 : -3) : latin ? 0 : -2
    } else {
      score += han + count(/[ぁ-ヺ]/g) * 2 + count(/[가-힣]/g) * 1.5
      // Standard GB2312 Han bytes mostly start above 0xaf. A run of lower lead
      // bytes with SJIS or Big5 trail bytes is stronger evidence than one pair.
      if (code === 'shift_jis' && /(?:[\x88-\x9f][\x40-\x7e\x80-\xfc]){2}/.test(head.toString('latin1')))
        score += han
    }
    if (score > rank) {
      rank = score
      best = code
    }
  }
  return best
}

export function decodeSongText(b: Buffer) {
  const bom = b.length >= 4 ? b.readUInt32BE(0) : 0
  if (bom === 0xfffe0000 || bom === 0xfeff) {
    if (b.length % 4) throw Error('Truncated UTF-32')
    const parts: string[] = []
    for (let i = 4; i < b.length; i += 4) {
      const cp = bom === 0xfeff ? b.readUInt32BE(i) : b.readUInt32LE(i)
      if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw Error('Invalid UTF-32')
      parts.push(String.fromCodePoint(cp))
    }
    return parts.join('')
  }
  if (b[0] === 255 && b[1] === 254) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 254 && b[1] === 255) return new TextDecoder('utf-16be').decode(b)
  if (b.length % 2 === 0 && b.subarray(0, 64).includes(0)) {
    const ascii = b.toString('latin1', 0, 64)
    if (/^(?:[\x09-\x0d\x20-\x7e]\0){3}/.test(ascii))
      return new TextDecoder('utf-16le', { fatal: true }).decode(b)
    if (/^(?:\0[\x09-\x0d\x20-\x7e]){3}/.test(ascii))
      return new TextDecoder('utf-16be', { fatal: true }).decode(b)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return new TextDecoder(legacy(b)).decode(b)
  }
}
