import { describe, expect, it } from 'vitest'
import { regularDefaults, regularPreset, selectRegularPreset, spaciousDefaults, validRegularAppearance } from '../../src/shared/regularAppearance'
import { defaults } from '../../src/shared/model'
import { readRegularDraft, regularSettings } from '../../src/shared/regularLyrics'

describe('ordinary lyrics inspector', () => {
  const base = { regularLook: regularDefaults, lyricAlign: 'left', fontSize: 28, follow: 5, lyricReadingFirst: false, lyricHideOriginal: false }
  it('isolates the five existing preferences from global controls and visualizer data', () => {
    expect(regularSettings(defaults)).toEqual(base)
    const changed = { ...base, lyricAlign: 'right', fontSize: 52, follow: 0, lyricReadingFirst: true, lyricHideOriginal: true }
    expect(readRegularDraft({ tuning: { ...changed, style: 'tune', translation: false }, section: {} }))
      .toEqual({ tuning: changed })
    expect(readRegularDraft({ tuning: { ...base, fontSize: 16, follow: 30, lyricAlign: 'center' } })).toBeDefined()
  })

  it('validates both presets and upgrades older drafts', () => {
    const { regularLook, ...legacy } = base
    expect(readRegularDraft({ tuning: legacy })?.tuning.regularLook).toEqual(regularLook)
    expect(validRegularAppearance(spaciousDefaults)).toBe(true)
    for (const raw of [{}, null, [], { ...regularLook, hold: 601 }, { ...regularLook, smooth: 1 },
      { ...regularLook, spacing: NaN }, { ...regularLook, anchor: 32.5 }, { ...regularLook, extra: true }]) {
      expect(readRegularDraft({ tuning: { ...base, regularLook: raw } })).toBeUndefined()
    }
  })

  it('keeps saved spacing and brightness when reading a draft with the retired contrast flag', () => {
    const look = { ...spaciousDefaults, contrast: 53, leading: 146, manualContrast: true }
    const read = (regularLook: unknown) => readRegularDraft({ tuning: { ...base, regularLook } })
    expect(read(look)?.tuning.regularLook).toMatchObject({ contrast: 53, leading: 146 })
    expect(read({ ...look, manualContrast: 1 })).toBeUndefined()
    expect(read({ ...look, extra: true })).toBeUndefined()
  })

  it('recalls the latest custom appearance without storing nested copies or touching built-ins', () => {
    const custom = { ...spaciousDefaults, weight: 850, duration: 1320, halo: 0, duet: false }
    let current = custom
    for (let i = 0; i < 40; i++) {
      const preset = i % 2 ? 'classic' : 'spacious'
      current = selectRegularPreset(current, preset)
      expect(regularPreset(current)).toBe(preset)
      expect(current.custom).toEqual(custom)
    }
    const saved = JSON.parse(JSON.stringify(current))
    expect(readRegularDraft({ tuning: { ...base, regularLook: saved } })?.tuning.regularLook).toEqual(current)
    expect(selectRegularPreset(saved, 'custom')).toEqual(custom)
    expect(regularDefaults.custom).toBeUndefined()
    expect(spaciousDefaults.custom).toBeUndefined()
    expect(selectRegularPreset(regularDefaults, 'custom')).toBe(regularDefaults)
    for (const value of [false, null, {}, { ...custom, halo: 181 }, { ...custom, custom }]) {
      expect(validRegularAppearance({ ...current, custom: value })).toBe(false)
    }
  })

  it('rejects incomplete, mistyped and out-of-range drafts', () => {
    for (const raw of [null, {}, { tuning: null }, { tuning: [] }, { tuning: { follow: 0 } }])
      expect(readRegularDraft(raw)).toBeUndefined()
    for (const patch of [
      { fontSize: NaN }, { fontSize: 15 }, { fontSize: 53 }, { fontSize: '28' },
      { follow: -1 }, { follow: 31 }, { follow: Infinity }, { follow: null },
      { lyricAlign: 'justify' }, { lyricHideOriginal: 1 }, { lyricReadingFirst: 'true' }
    ]) expect(readRegularDraft({ tuning: { ...base, ...patch } })).toBeUndefined()
  })
})
