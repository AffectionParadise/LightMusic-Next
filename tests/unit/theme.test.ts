import { expect, it } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { readTheme, writeTheme } from '../../src/core/theme'
import catalog from '../../src/shared/catalog.json'
it('round trips an LMT with a new ID', () => {
  const t = catalog.themes[0]
  const { theme } = readTheme(writeTheme(t), 'new')
  expect(theme.id).toBe('new')
  expect(theme.colors.accent).toBe(t.colors.accent)
  expect(theme.zh).toBe(t.zh)
})
it('rejects foreign paths, missing pictures and oversized manifests', () => {
  for (const bytes of [
    zipSync({ '../theme.json': strToU8('{}') }),
    zipSync({
      'theme.json': strToU8(
        JSON.stringify({
          version: 2,
          nameKey: 'test',
          image: 'background.png',
          mode: 'DARK',
          background: '#111111',
          colors: {}
        })
      )
    }),
    zipSync({ 'theme.json': new Uint8Array(68000) })
  ])
    expect(() => readTheme(bytes, 'new')).toThrow()
})
