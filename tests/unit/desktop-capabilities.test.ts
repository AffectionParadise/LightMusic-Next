import { expect, it, vi } from 'vitest'
import { nativeWayland, shortcutPortal, dockItems } from '../../src/main/windows/desktopCapabilities'
import { empty } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

it('treats pinning as an independent, reversible window preference', () => {
  const p = empty().prefs
  expect(p.mainTop).toBe(false)
  update(p, { mainTop: 'true', miniTop: false, hideTaskbarIcon: true })
  expect(p).toMatchObject({ mainTop: false, miniTop: false, hideTaskbarIcon: true })
  update(p, { mainTop: true })
  const restored = empty().prefs
  update(restored, JSON.parse(JSON.stringify(p)))
  expect(restored).toMatchObject({ mainTop: true, miniTop: false, hideTaskbarIcon: true })
  update(restored, { mainTop: false })
  expect(restored).toMatchObject({ mainTop: false, miniTop: false, hideTaskbarIcon: true })
})

it('honors XWayland, existing features and portal opt-out', () => {
  const wl = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }
  expect(nativeWayland('darwin', 'wayland', wl)).toBe(false)
  expect(nativeWayland('linux', 'x11', wl)).toBe(false)
  expect(nativeWayland('linux', '', {})).toBe(false)
  expect(nativeWayland('linux', 'auto', wl)).toBe(true)
  expect(nativeWayland('linux', 'wayland', {})).toBe(true)
  expect(shortcutPortal('', '')).toBe('GlobalShortcutsPortal')
  expect(shortcutPortal('A,B', 'C')).toBe('A,B,GlobalShortcutsPortal')
  expect(shortcutPortal('A,GlobalShortcutsPortal:foo/bar', '')).toBeUndefined()
  expect(shortcutPortal('A', 'B, GlobalShortcutsPortal')).toBeUndefined()
})

it('dispatches Dock actions, refreshes the checked mode and hides unavailable metadata', () => {
  const play = vi.fn(), mode = vi.fn()
  const state = { en: false, playing: true, available: true, name: 'A\nB', mode: 104 }
  const items = dockItems(state, play, mode)
  expect(items.map(item => item.label)).toEqual(['A B', undefined, '上一首', '暂停', '下一首', '播放模式'])
  for (const item of items) if (item.click) (item.click as () => void)()
  expect(play.mock.calls.flat()).toEqual(['main', 'previous', 'toggle', 'next'])
  const choices = items[5].submenu
  if (!Array.isArray(choices)) throw Error('missing play modes')
  expect(choices.filter(c => c.checked).map(c => c.label)).toEqual(['随机播放'])
  for (const c of choices) (c.click as () => void)()
  expect(mode.mock.calls.flat()).toEqual([100, 101, 102, 103, 104])
  const idle = dockItems({ ...state, en: true, playing: false, name: '', available: false, mode: 101 }, play, mode)
  expect(idle[0].label).toBe('LightMusic')
  expect(idle[3]).toMatchObject({ label: 'Play', enabled: false })
  expect(idle[5].submenu).toContainEqual(expect.objectContaining({label: 'Repeat track', checked: true}))
})
