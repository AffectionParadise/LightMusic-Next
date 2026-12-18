import { it, expect } from 'vitest'
import { empty } from '../../src/shared/model'
import { picture } from '../../src/shared/appearance'
import { commandSchema } from '../../src/main/commands'
import { settingsSnapshot, changedPreferences } from '../../src/main/preferences/settingsSnapshot'
import { update } from '../../src/main/preferences/preferences'

it('keeps nested profiles out of generic settings patches and validates session commands', () => {
  const command = { type: 'settingsSession', id: '61044893-fd46-4fb1-b180-361f7582993e', action: 'revert' }
  for (const action of ['open', 'revert', 'close'])
    expect(commandSchema.safeParse({ ...command, action }).success).toBe(true)
  for (const invalid of [{ id: '' }, { action: 'replace' }, { patch: empty().prefs }]) {
    expect(commandSchema.safeParse({ ...command, ...invalid }).success).toBe(false)
  }
  expect(commandSchema.safeParse({ type: 'settings', patch: { foliaProfiles: {} } }).success).toBe(false)
})
it('isolates the opening state, emits only changed keys and restores both empty and populated profiles', () => {
  const state = structuredClone(empty())
  state.scenes.home = { ...picture }
  const clean = settingsSnapshot('first', state)
  expect(changedPreferences(clean.prefs, state.prefs)).toEqual({})
  state.prefs.foliaProfiles.sonnet = { scale: 1.2, tuning: { render: { scale: 0.75 } } }
  const saved = settingsSnapshot('second', state)
  state.scenes.home.blur = 56
  state.prefs.foliaProfiles.sonnet.scale = 0.75
  state.prefs.visualizerFps = 60
  state.prefs.eq[0] = 5
  expect(saved.scenes.home?.blur).toBe(picture.blur)
  const changes = changedPreferences(saved.prefs, state.prefs)
  expect(Object.keys(changes).sort()).toEqual(['eq', 'foliaProfiles', 'visualizerFps'])
  expect(changes.foliaProfiles?.sonnet.scale).toBe(1.2)
  update(state.prefs, changes)
  expect(state.prefs).toEqual(saved.prefs)
  update(state.prefs, changedPreferences(clean.prefs, state.prefs))
  expect(state.prefs).toEqual(clean.prefs)
})
