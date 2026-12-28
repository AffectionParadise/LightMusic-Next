import { expect, it } from 'vitest'
import { empty } from '../../src/shared/model'
import { SettingsSession } from '../../src/main/preferences/settingsSession'

it.each(['resetSettingsPage', 'settingsSession'] as const)(
  '%s 等待确认期间重开同编号页面也会失效',
  (type) => {
    const session = new SettingsSession()
    const state = empty()
    const open = { type: 'settingsSession', action: 'open', id: 'page' } as const
    session.prepare(open, state)
    state.prefs.miniWidth += 40
    const change = session.prepare(
      type === 'resetSettingsPage'
        ? { type, id: 'page', page: 'mini' }
        : { type, id: 'page', action: 'revert' },
      state
    )
    if (typeof change === 'string') throw Error('缺少设置补丁')
    expect(change.current()).toBe(true)
    expect(change.patch.miniWidth).toBe(empty().prefs.miniWidth)
    session.prepare(open, state)
    expect(change.current()).toBe(false)
  }
)

it('旧页面关闭不会清空后打开的设置快照', () => {
  const session = new SettingsSession()
  const state = empty()
  const type = 'settingsSession'
  session.prepare({ type, action: 'open', id: 'current' }, state)
  session.prepare({ type, action: 'close', id: 'old' }, state)
  expect(session.prepare({ type, action: 'revert', id: 'old' }, state)).toBe('Settings session expired')
  expect(session.prepare({ type, action: 'revert', id: 'current' }, state)).toMatchObject({ patch: {} })
})
