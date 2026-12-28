import { toRomaji } from 'wanakana'

// 保持拗音（きゃ）、外来音组合及促音完整。片假名长音符「ー」将前一个元音延长一拍。
export function spacedRomaji(reading: string) {
  const parts =
    reading
      .normalize('NFKC')
      .match(/[っッ]*[ぁ-ゖァ-ヺ][ゃゅょャュョぁぃぅぇぉァィゥェォゎヮ]*|ー|[^ぁ-ゖァ-ヺー]+/gu) ?? []
  const result: string[] = []
  for (const part of parts) {
    if (part === 'ー') {
      const vowel = result.at(-1)?.match(/[aeiou]$/)?.[0]
      if (vowel) result.push(vowel)
      continue
    }
    const roman = toRomaji(part).toLowerCase().trim()
    if (roman) result.push(roman)
  }
  return result.join(' ')
}
