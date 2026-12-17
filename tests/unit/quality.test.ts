import { it, expect } from 'vitest'
import { audioLevels, qualityMarks, qualityInfo, qualityMark, qualityType } from '../../src/shared/quality'
import { catalogueQuality } from '../../src/services/catalogue/catalogueQuality'
import { decodeSongs } from '../../src/services/online'
import { providerResults } from '../../src/services/providers'
import { update } from '../../src/main/preferences/preferences'
import { empty } from '../../src/shared/model'
import { fonts } from '../../src/shared/fonts'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

it('supplies separate light and dark artwork for every audio preference without changing catalogue IDs', () => {
  expect(qualityMarks.length).toBe(audioLevels.length)
  expect(qualityMarks).toEqual(['lq', 'mq', 'hq', 'sq', 'hr', 'atmosphere', 'master'])
  for (const mark of qualityMarks) {
    const [dark, light] = ['', 'light/'].map((dir) =>
      readFileSync('resources/icon/quality/' + dir + mark + '.svg', 'utf8')
    )
    expect(dark).not.toBe(light)
    if (mark === 'hr')
      for (const variant of [dark, light]) expect(variant).toContain('<title>Hi-Res</title>')
  }
  expect(qualityMark({ source: 'KW', qualityType: 0 }, 'FLAC · 850 kbps')).toBe('sq')
  expect(qualityMark({ source: 'KW', qualityType: 2 }, 'FLAC · Hi-Res · 2600 kbps')).toBe('hr')
  expect(qualityMark({ source: 'QQ', lastQuality: 'HR' })).toBe('hr')
})
it.each([
  ['NC', { hr: { br: 1800000 }, sq: { br: 950000 } }, 'hr'],
  ['NC', { hr: null, sq: {}, hMusic: { bitrate: 320000 } }, 'hq'],
  ['NC', { m: { br: 192000 }, l: { br: 128000 } }, 'mq'],
  ['KG', { FileSize: 0, SQFileSize: 12988, HQFileSize: 1024 }, 'sq'],
  ['KG', { hqHash: 'b'.repeat(32), sqHash: '' }, 'hq'],
  ['QQ', { file: { size_hires: 0, size_flac: '0', size_320mp3: 34 } }, 'hq'],
  ['KW', { N_MINFO: 'format:mp3,bitrate:128;format:flac,bitrate:4000' }, 'hr'],
  ['MG', { audioFormats: [{ formatType: 'PQ' }, { formatType: 'SQ' }] }, 'sq'],
  ['QI', { allRate: [128, 320, 3000] }, 'sq'],
  ['QS', { bit_rates: [{ quality: 'higher' }, { quality: 'medium' }] }, 'mq']
] as const)('retains the highest listed tier for %s', (source, data, tier) => {
  expect(qualityInfo({ source, qualityType: catalogueQuality(source, data) })).toEqual({
    tier,
    origin: 'catalogue'
  })
})
it('keeps source metadata through the actual search adapters', () => {
  const nc = decodeSongs('NC', { result: { songs: [{ id: 7, name: 'Test', sq: { br: 800000 } }] } })
  const kg = decodeSongs('KG', {
    data: {
      lists: [
        {
          ID: 7,
          FileHash: 'a'.repeat(32),
          SongName: 'Test',
          SingerName: 'Artist',
          Duration: 8,
          ResFileSize: 123
        }
      ]
    }
  })
  const qq = providerResults('QQ', {
    req: { data: { body: { song: { list: [{ mid: '7', name: 'Test', file: { size_320mp3: 22 } }] } } } }
  })
  expect([nc, kg, qq].map((result) => result[0].remote?.qualityType)).toEqual([1, 0, 2])
})
it('retains the Java tier order, including zero, and ignores missing or invalid tiers', () => {
  expect(
    [0, 1, 2, 3, 4, -1, 5, NaN].map((id) => qualityMark({ source: 'NC', qualityType: qualityType(id) }))
  ).toEqual(['hr', 'sq', 'hq', 'mq', 'lq', undefined, undefined, undefined])
  expect(catalogueQuality('KG', { sqHash: '0'.repeat(32), FileSize: '0' })).toBeUndefined()
  expect(qualityMark({ source: 'NC', video: true, qualityType: 0 }, 'FLAC')).toBeUndefined()
  expect(qualityMark({ source: 'NC', format: 'NC' })).toBeUndefined()
})
it('distinguishes a delivered stream, the catalogue, the last known playback and local ALAC', () => {
  const track = { source: 'QQ', qualityType: 0, lastQuality: 'MP3 · 320 kbps' }
  expect(qualityInfo(track, 'AAC · ≈128 kbps')).toEqual({ tier: 'lq', origin: 'playing' })
  expect(qualityInfo(track, 'MP3')).toBeUndefined()
  expect(qualityInfo(track, 'HLS')).toBeUndefined()
  expect(qualityInfo(track)).toEqual({ tier: 'hr', origin: 'catalogue' })
  expect(qualityInfo({ ...track, qualityType: undefined })).toEqual({ tier: 'hq', origin: 'previous' })
  expect(qualityMark({ format: 'M4A', lossless: true, bitDepth: 24, sampleRate: 96000 })).toBe('hr')
  expect(qualityMark({ format: 'M4A', lossless: false, bitrate: 192000 })).toBe('mq')
  expect(qualityInfo({ format: 'MP3', bytes: 4000000, duration: 100 })).toEqual({
    tier: 'hq',
    origin: 'estimated'
  })
})
it('enables quality upgrades on new profiles and respects saved opt-outs', () => {
  const prefs = empty().prefs
  expect(prefs.autoUpgrade).toBe(true)
  update(prefs, { playQuality: 999000 })
  expect(prefs.autoUpgrade).toBe(true)
  update(prefs, { autoUpgrade: false })
  expect(prefs.autoUpgrade).toBe(false)
})
it('migrates both previous font choices without shipping the old file', () => {
  const prefs = empty().prefs
  update(prefs, { uiFont: 'pingfang', lyricFont: 'pingfang' })
  expect([prefs.uiFont, prefs.lyricFont]).toEqual(['sourcehan', 'sourcehan'])
  expect(fonts[2].key).toBe('sourcehan')
  const files = readdirSync('resources/fonts')
  expect(files.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f)).sort()).toEqual(
    fonts.map((f) => f.file).sort()
  )
})
it('ships the original font binaries with the corresponding license texts', () => {
  const hashes = [
    [
      '6ed1553edccddc48eb27ff25d134a4a715cf54211238d4840b3038576cba1944',
      'HarmonyOS-Sans-License.txt',
      'HarmonyOS Sans Fonts License Agreement'
    ],
    ['209bc982dda59dc05f6dda1c6145b91dea8fd24a28f903fe7f009313b06dc8e3', 'MiSans-License.pdf', '%PDF-'],
    [
      'a94e558a2fe972bee4f46bce0843abff37063fd68c33f1e7d9058f6f09432b01',
      'SourceHanSans-OFL.txt',
      'SIL OPEN FONT LICENSE'
    ],
    [
      'ea0be25a1db3a1292263bd118a73dd2b103412197bbe81cb14d32235c3219dad',
      'FusionPixel-OFL.txt',
      'SIL OPEN FONT LICENSE'
    ]
  ]
  fonts.forEach(({ file }, i) => {
    const [sha, license, notice] = hashes[i]
    expect(
      createHash('sha256')
        .update(readFileSync('resources/fonts/' + file))
        .digest('hex')
    ).toBe(sha)
    expect(readFileSync('resources/fonts/' + license, 'utf8')).toContain(notice)
  })
})
