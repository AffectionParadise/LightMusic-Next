import { expect, it, vi } from 'vitest'
import { chooseColumn, defaults, layoutKey, layoutOptions, loadLayout } from '../../src/renderer/src/features/library/musicLayout'
import { normalize, searchSettings } from '../../src/renderer/src/features/settings/settingsSearch'
import { tabs, type SettingsTab, type SettingSection } from '../../src/renderer/src/features/settings/settingsSections'
import { settingHelp } from '../../src/renderer/src/features/settings/settingHelp'

it('exchanges local metadata columns without producing duplicate fields', () => {
  for (const a of layoutOptions) for (const b of layoutOptions) {
    if (a === b && a !== 'hidden') continue
    const layout = { ...defaults, a, b }
    for (const key of ['a', 'b'] as const) {
      const other = key === 'a' ? 'b' : 'a'
      const next = chooseColumn(layout, key, layout[other])
      expect(next[key]).toBe(layout[other])
      expect(next[other]).toBe(layout[other] === 'hidden' ? 'hidden' : layout[key])
      expect(chooseColumn(layout, key, 'hidden')[other]).toBe(layout[other])
    }
  }
})

it('recovers a duplicated column from an old profile without overwriting the original', () => {
  const getItem = vi.fn(() => JSON.stringify({ ...defaults, a: 'year', b: 'year', width: 58 }))
  vi.stubGlobal('localStorage', { getItem })
  try {
    expect(loadLayout()).toEqual({ ...defaults, a: 'year', b: 'hidden', width: 58 })
    expect(getItem).toHaveBeenCalledWith(layoutKey)
    getItem.mockReturnValue('null')
    expect(loadLayout()).toEqual(defaults)
    getItem.mockReturnValue(JSON.stringify({ ...defaults, width: 31 }))
    expect(loadLayout()).toEqual(defaults)
  } finally {
    vi.unstubAllGlobals()
  }
})

function sections() {
  const pairs = tabs.map(key => [key, [] as SettingSection[]] as const)
  return Object.fromEntries(pairs) as Record<SettingsTab, SettingSection[]>
}
it('finds reachable controls by their localized explanation, keeping titles and actions first', () => {
  const pages = sections()
  const activate = vi.fn()
  const item = { label: 'Lift', pref: 'barLift', activate }
  pages.appearance.push({ title: 'Player', body: null, keywords: '', entries: [item, item, { label: 'Other', pref: 'toString' }] })
  const find = (term: string, en: boolean) => searchSettings(pages, id => id, [normalize(term)], en)
  for (const en of [true, false]) {
    const help = settingHelp('barLift', en)
    expect(find(help, !en)).toEqual([])
    expect(find(help, en)).toEqual([expect.objectContaining({ word: 'Lift', byHelp: true, help, activate })])
    expect(find('Lift', en)).toEqual([expect.objectContaining({ word: 'Lift', help, activate })])
    expect(find('Lift', en)[0].byHelp).toBeUndefined()
    expect(find(settingHelp('hotSearchColumns', en), en)).toEqual([])
  }
  expect(activate).not.toHaveBeenCalled()
})
