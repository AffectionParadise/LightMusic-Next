import { expect, it } from 'vitest'
import { hsvToRgb, parseHex, rgbHex, rgbToHsv, type Channels } from '../../src/core/color'

it('accepts short and full RGB hex, rejecting invalid and partial input', () => {
  expect(parseHex(' #aF0 ')).toEqual([170, 255, 0])
  expect(parseHex('00B4f7')).toEqual([0, 180, 247])
  for (const raw of ['', '#', '00', '#abcd', '#aa66x4', '0x5544', '#00000000', '##fff'])
    expect(parseHex(raw)).toBeUndefined()
})

it('preserves hue for neutral colors and wraps at 360 degrees', () => {
  expect(rgbToHsv([128, 128, 128], 237)).toEqual([237, 0, (128 / 255) * 100])
  expect(hsvToRgb([360, 100, 100])).toEqual([255, 0, 0])
  expect(hsvToRgb([240, 100, 100])).toEqual([0, 0, 255])
  expect(hsvToRgb([60, 100, 50])).toEqual([128, 128, 0])
})

it('keeps exact RGB channel values through HSV and hex round trips', () => {
  const levels = [0, 1, 20, 80, 127, 128, 223, 254, 255]
  for (const r of levels)
    for (const g of levels)
      for (const b of levels) {
        const rgb: Channels = [r, g, b]
        expect(hsvToRgb(rgbToHsv(rgb))).toEqual(rgb)
        expect(parseHex(rgbHex(rgb))).toEqual(rgb)
      }
})
