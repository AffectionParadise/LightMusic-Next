import { it, expect } from 'vitest'
import { fontFamily, lyricFamily } from '../../src/shared/fonts'
import { collection, macFonts, fontFaces } from '../../src/main/preferences/fontFormats'
import { empty } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'
import { commandSchema } from '../../src/main/commands'
import { capabilities, musicQuery } from '../../src/services/integrations/lx'

it('accepts local family names and content hashes without accepting arbitrary CSS or paths', () => {
  const prefs = empty().prefs
  const key = 'file:' + '0'.repeat(64)
  update(prefs, { uiFont: 'local:微软雅黑 UI', lyricFont: 'inherit' })
  expect(lyricFamily(prefs)).toBe('微软雅黑 UI')
  update(prefs, { lyricFont: key, uiFont: 'local:Font";url(file:///x)' })
  expect(lyricFamily(prefs)).toBe('LM File ' + key.slice(5))
  expect(prefs.uiFont).toBe('local:微软雅黑 UI')
  for (const invalid of [
    'file:/etc/passwd',
    'local:',
    'local:<style>',
    'local:a\nbody',
    'local:var(--ui);',
    'file:' + key
  ]) {
    expect(fontFamily(invalid)).toBeUndefined()
  }
})
it('rejects malformed or oversized directory offsets before trying to decode font data', async () => {
  const header = Buffer.from('747463660001000000000001ffffffff', 'hex')
  expect(() => [...collection(header)]).toThrow()
  expect(() => [...macFonts(header)]).toThrow()
  await expect(fontFaces(Buffer.alloc(56), 'not-a-font.otf').next()).rejects.toThrow()
  await expect(fontFaces(Buffer.from('<svg><path/></svg>'), 'icon.svg').next()).rejects.toThrow()
})
it('restricts library commands to script/font ids and native pickers', () => {
  for (const type of ['lxVerify', 'lxDelete', 'lxExport', 'fontDelete']) {
    expect(commandSchema.safeParse({ type, id: 'a'.repeat(64) }).success).toBe(true)
    expect(commandSchema.safeParse({ type, id: '../test.js' }).success).toBe(false)
    expect(commandSchema.safeParse({ type, id: 'a'.repeat(64), path: '~/other' }).success).toBe(false)
  }
  expect(commandSchema.safeParse({ type: 'lxImport', activate: false }).success).toBe(true)
  expect(commandSchema.safeParse({ type: 'lxImport', activate: 'false' }).success).toBe(false)
})
it('uses only compatible LX capabilities and preserves separate QQ recording and media IDs', () => {
  const sources = capabilities({
    local: { type: 'local' },
    tx: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', 'flac24bit'] },
    kw: { type: 'music', actions: ['pic'] }
  })
  expect(sources).toEqual({ tx: ['128k', 'flac24bit'] })
  const q = musicQuery(
    {
      id: 'sample',
      source: 'QQ',
      format: 'QQ',
      artist: 'A',
      title: 'T',
      album: 'B',
      duration: 130,
      remote: { id: 'mid', songId: 1234, mediaMid: 'media', secret: 'private' }
    },
    128000,
    sources
  )
  expect(q?.info.musicInfo).toMatchObject({ songmid: 'mid', songId: '1234', strMediaMid: 'media' })
  expect(JSON.stringify(q)).not.toContain('private')
})
