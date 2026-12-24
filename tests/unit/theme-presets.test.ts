import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import catalog from '../../src/shared/catalog.json'
import { brightness } from '../../src/core/palette'

function contrast(a: string, b: string) {
  const first = brightness(a)
  const second = brightness(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function dimensions(file: Buffer) {
  if (file[0] === 0x89 && file.toString('ascii', 1, 4) === 'PNG')
    return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) }
  for (let i = 2; i < file.length - 9; i++) {
    if (
      file[i] === 0xff &&
      [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(file[i + 1])
    )
      return { width: file.readUInt16BE(i + 7), height: file.readUInt16BE(i + 5) }
  }
  throw Error('image dimensions')
}

describe('packaged theme presentation metadata', () => {
  it('keeps every preset discoverable and readable', () => {
    const categories = new Set(['base', 'season', 'landscape', 'festival'])
    const scenes = new Set(['home', 'player', 'lyrics', 'island'])
    expect(catalog.themes).toHaveLength(19)
    for (const theme of catalog.themes) {
      expect(categories.has(theme.category)).toBe(true)
      expect(theme.contrastLevel).toBe('AAA')
      expect(theme.recommendedFor.length).toBeGreaterThan(0)
      expect(theme.recommendedFor.every((scene) => scenes.has(scene))).toBe(true)
      expect(contrast(theme.background, theme.colors.textPrimary)).toBeGreaterThanOrEqual(7)
      expect(contrast(theme.background, theme.colors.accent)).toBeGreaterThanOrEqual(4.5)
      expect(theme.imagePosition).toMatch(/^\d+(?:\.\d+)?% \d+(?:\.\d+)?%$/)

      const image = resolve('resources/theme/images', theme.image)
      expect(statSync(image).size).toBeLessThanOrEqual(2 * 1024 * 1024)
      const { width, height } = dimensions(readFileSync(image))
      expect(width).toBeGreaterThan(0)
      expect(height).toBeGreaterThan(0)
      expect(width / height).toBeCloseTo(16 / 9, 2)
    }
    expect(readdirSync('resources/theme/images')).toHaveLength(19)
  })
})
