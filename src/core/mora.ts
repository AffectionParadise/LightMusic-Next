import { toRomaji } from 'wanakana'

// Keep contracted sounds (きゃ), borrowed combinations and geminates intact.
// Katakana ー repeats the preceding vowel for one additional beat.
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
