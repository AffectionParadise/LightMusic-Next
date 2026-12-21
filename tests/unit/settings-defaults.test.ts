import { expect, it } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { update } from '../../src/main/preferences/preferences'
import { picture } from '../../src/shared/appearance'
import { connectionDefaults } from '../../src/shared/connections'
import { defaults, empty } from '../../src/shared/model'
import { connectionReset, pageGroups, pageReset, preferencePages } from '../../src/shared/settingsDefaults'

const command = { type: 'resetSettingsPage', id: '61044893-fd46-4fb1-b180-361f7582993e', page: 'mini' }

it('accepts only a known preference page and an active-session identifier, never a client patch', () => {
  for (const page of preferencePages)
    expect(commandSchema.safeParse({ ...command, page }).success).toBe(true)
  for (const invalid of [{ id: '' }, { page: '__proto__' }, { page: 'engine' }, { page: 'connections' },
    { page: 'all' }, { patch: { volume: 1 } }])
    expect(commandSchema.safeParse({ ...command, ...invalid }).success).toBe(false)
})

it('assigns a single page to each setting and leaves active playback and separate editors alone', () => {
  const keys = preferencePages.flatMap(page => pageGroups[page].flatMap(g => g.keys))
  expect(keys.length).toBe(new Set(keys).size)
  for (const key of ['volume', 'videoVolume', 'mute', 'mode', 'speed', 'style', 'foliaProfiles', 'eq', 'spectrumType'])
    expect(keys).not.toContain(key)
  expect(keys).toEqual(expect.arrayContaining(['commandKeys', 'uiZoomStep', 'updateChannel', 'proxy',
    'miniCompatibility', 'pauseFadeMs', 'fixedSource', 'deskShade', 'visualizerFps', 'historyPrivate']))
})

it.each(preferencePages)('restores all %s keys via normal validation and emits no unchanged fields', page => {
  const state = structuredClone(empty())
  expect(pageReset(page, state)).toEqual({ patch: {}, items: [] })
  const keys = pageGroups[page].flatMap(group => group.keys)
  for (const key of keys) {
    const value = defaults[key]
    const changed = typeof value === 'boolean' ? !value : typeof value === 'number' ? value + 1
      : typeof value === 'object' ? { custom: { key: 'Ctrl+P' } } : value + 'x'
    Reflect.set(state.prefs, key, changed)
  }
  state.prefs.volume = 0.13
  const { patch, items } = pageReset(page, state)
  expect(Object.keys(patch).sort()).toEqual([...keys].sort())
  expect(items.reduce((n, g) => n + g.count, 0)).toBe(keys.length)
  update(state.prefs, patch)
  expect(state.prefs).toEqual({ ...defaults, volume: 0.13 })
  expect(pageReset(page, state).items).toEqual([])
})

it('recognizes a scene-only change, without leaking scene data or changing other pages', () => {
  const s = structuredClone(empty())
  s.scenes.home = { ...picture }
  s.scenes.player = { ...picture }
  s.prefs.diskCache = true
  expect(pageReset('themes', s)).toEqual({ patch: {}, items: [expect.objectContaining({ count: 2 })] })
  expect(pageReset('storage', s).patch).toEqual({ diskCache: false })
  expect(pageReset('appearance', s).items).toEqual([])
})

it('resets every connection option without passing credentials, drafts or status to configure', () => {
  const current = { ...connectionDefaults, secret: 'ignored' }
  for (const key of Object.keys(connectionDefaults)) Reflect.set(current, key, null)
  expect(connectionReset(current).patch).toEqual(connectionDefaults)
  expect(connectionReset(connectionDefaults)).toEqual({ patch: {}, items: [] })
})
