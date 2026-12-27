import { expect, it } from 'vitest'
import { mediaTitle } from '../../src/renderer/src/features/tracks/mediaTitle'

it('provides a readable label for media titles that render no text', () => {
  for (const title of ['', ' \n', '\u00ad', '\u200b', '\u200c\u2060', '\u115f\u3164', '\u0001\ufe0f']) {
    expect(mediaTitle(title, false)).toBe('未命名曲目')
    expect(mediaTitle(title, true)).toBe('Untitled track')
    expect(mediaTitle(title, false, true)).toBe('未命名视频')
    expect(mediaTitle(title, true, true)).toBe('Untitled video')
  }
})

it('keeps short titles, joiners, accents and script-specific formatting intact', () => {
  for (const title of ['.', 'I', '一', 'e\u0301', '👩‍💻', '한글 \u115f\u1161', '\u200fعربي', ' A\u200bB ']) {
    expect(mediaTitle(title, false)).toBe(title)
    expect(mediaTitle(title, true, true)).toBe(title)
  }
})
