import { expect, it } from 'vitest'
import { detailDescription } from '../../src/renderer/src/features/catalogue/detailDescription'

it('removes empty descriptions and collapses filler runs without losing surrounding text', () => {
  expect(detailDescription()).toBeUndefined()
  for (const filler of ['\u115f', '\u1160', '\u3164', '\uffa0']) {
    const padding = filler.repeat(512)
    expect(detailDescription(' \n' + padding)).toBeUndefined()
    expect(detailDescription('开头' + padding + '结尾')).toBe('开头 结尾')
  }
})

it('keeps single Hangul syllable fillers, line breaks and emoji sequences', () => {
  const description = '한글 \u115f\u1161 \u1100\u1160\n第二行 👩‍💻'
  expect(detailDescription(description)).toBe(description)
})
