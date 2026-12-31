import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { Library } from '../../src/main/library/library'
import { portableFile, selectedPatch, transferPlan } from '../../src/main/preferences/portable'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { defaults } from '../../src/shared/model'
import { effectProfile } from '../../src/shared/effectProfiles'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))

it('keeps the playback bar offset in pixels across commands, restart and settings transfer', () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), 'lm-bar-offset-'))
  const library = new Library(folder.path)
  for (const barLift of [100, 101, 2048, 380]) {
    const command = commandSchema.parse({ type: 'settings', patch: { barLift } })
    if (command.type !== 'settings') throw Error('Unexpected command')
    update(library.s.prefs, command.patch)
    expect(library.s.prefs.barLift).toBe(barLift)
  }
  for (const barLift of [-1, 120.5, 2049, '380', null]) {
    update(library.s.prefs, { barLift })
    expect(library.s.prefs.barLift).toBe(380)
  }
  library.save()
  const restored = new Library(folder.path)
  expect(restored.s.prefs.barLift).toBe(380)
  const packet = portableFile(restored.s.prefs, ['appearance'])
  const plan = transferPlan(packet, defaults)
  expect(selectedPatch(plan, plan.preview.token, ['appearance'], defaults)).toEqual({ barLift: 380 })
  update(restored.s.prefs, { barLift: 0 })
  expect(restored.s.prefs.barLift).toBe(0)
})

it.each(['uiFont', 'lyricFont', 'desktopText', 'desktopAccent', 'defaultSource'] as const)(
  'ignores malformed %s without aborting library restore',
  (key) => {
    using folder = mkdtempDisposableSync(join(tmpdir(), 'lm-pref-type-'))
    // 损坏的对象不能隐式转为文本，单项校验也不应影响曲库的其他字段。
    const prefs = { [key]: { toString: 0 }, mixMax: 44 }
    writeFileSync(join(folder.path, 'library.json'), JSON.stringify({ version: 1, data: {}, lists: [], prefs }))
    const s = new Library(folder.path).s
    expect(s.error).toBeFalsy()
    expect(s.prefs[key]).toEqual(defaults[key])
    expect(s.prefs.mixMax).toBe(44)
  }
)

it('keeps existing effect settings on unrecognized input but still accepts an explicit reset', () => {
  const prefs = structuredClone(defaults)
  const valid = { sonnet: { scale: 1.1 } }
  update(prefs, { foliaProfiles: { ...valid, unknown: { scale: 2 } } })
  expect(prefs.foliaProfiles).toEqual(valid)
  update(prefs, { foliaProfiles: { unknown: { scale: 1 } } })
  expect(prefs.foliaProfiles).toEqual(valid)
  update(prefs, { foliaProfiles: { classic: { opacity: 5, scale: 0 } } })
  expect(prefs.foliaProfiles).toEqual(valid)
  update(prefs, { foliaProfiles: { ...valid, classic: { invalid: true } } })
  expect(prefs.foliaProfiles).toEqual(valid)
  update(prefs, { foliaProfiles: {} })
  expect(prefs.foliaProfiles).toEqual({})
})

it('distinguishes an intentional profile reset from a damaged draft before saving', () => {
  expect(effectProfile('classic', {}, 'write')).toEqual({})
  expect(effectProfile('classic', { scale: 0, opacity: 5 }, 'write')).toBeUndefined()
  expect(effectProfile('classic', { scale: 0, opacity: 0.7 }, 'write')).toEqual({ opacity: 0.7 })
  expect(effectProfile('classic', { beatEffects: { unknown: true } }, 'write')).toBeUndefined()
  expect(effectProfile('classic', { scale: 0 })).toEqual({})
})

it('keeps mixed quality types and legacy spectrum numbers when filtering malformed fields', () => {
  const prefs = structuredClone(defaults)
  restorePreferences(prefs, { playQuality: 'hires', downloadQuality: 'master', spectrumType: 1, uiFont: 'pingfang' })
  expect(prefs).toMatchObject({ playQuality: 'hires', downloadQuality: 'master', uiFont: 'sourcehan' })
  expect(prefs.spectrumType).toBe('above')
  update(prefs, { playQuality: 128000, downloadQuality: 192000 })
  expect(prefs).toMatchObject({ playQuality: 128000, downloadQuality: 192000 })
})
