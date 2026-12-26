// A run of Hangul fillers can form one unbreakable grapheme, even with
// overflow-wrap: anywhere. Keep single fillers used in real syllables.
export function detailDescription(value?: string) {
  if (!value || /^[\s\u115f\u1160\u3164\uffa0]+$/u.test(value)) return
  return value.replace(/([\u115f\u1160\u3164\uffa0])\1+/gu, ' ').trim()
}
