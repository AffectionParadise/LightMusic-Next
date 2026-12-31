import { EventEmitter } from 'node:events'
import { nativeTheme, powerMonitor, systemPreferences, type BrowserWindow, type ThumbarButton } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { taskbarPlayback, taskbarTheme } from '../../src/main/windows/taskbarPlayback'

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    nativeImage: { createFromPath: (path: string) => ({ path, isEmpty: () => false }) },
    nativeTheme: Object.assign(new EventEmitter(), {
      shouldUseHighContrastColors: true,
      shouldUseDarkColorsForSystemIntegratedUI: false
    }),
    systemPreferences: { getColor: () => '#111111' },
    powerMonitor: new EventEmitter()
  }
})

afterEach(() => vi.useRealTimers())

function player(skipped = () => false) {
  vi.useFakeTimers()
  const state = empty()
  state.prefs.language = 'en'
  state.queue = [{ id: 'A', key: 'A' }]
  const dispatch = vi.fn()
  const register = vi.fn((_buttons: ThumbarButton[]) => true)
  const win = Object.assign(new EventEmitter(), {
    isVisible: () => true,
    isDestroyed: () => false,
    hookWindowMessage: vi.fn(),
    setThumbarButtons: register
  })
  const sync = taskbarPlayback(
    win as unknown as BrowserWindow,
    'resources',
    () => state,
    skipped,
    dispatch
  )
  return { win, state, register, sync, dispatch }
}

it('keeps white glyphs on an accented taskbar until the light surface takes over', () => {
  const prefs = { SystemUsesLightTheme: false, ColorPrevalence: true }
  const read = (name: keyof typeof prefs) => prefs[name]
  const color = vi.spyOn(systemPreferences, 'getColor').mockReturnValue('#eeeeee')
  try {
    expect(taskbarTheme(read)).toBe('light')
    Object.assign(nativeTheme, { shouldUseHighContrastColors: false })
    expect(taskbarTheme(read)).toBe('dark')
    prefs.SystemUsesLightTheme = true
    expect(taskbarTheme(read)).toBe('dark')
    prefs.ColorPrevalence = false
    expect(taskbarTheme(read)).toBe('light')
    prefs.SystemUsesLightTheme = false
    expect(taskbarTheme(read)).toBe('dark')
    expect(taskbarTheme(() => undefined)).toBe('light')
    const unavailable = () => {
      throw new Error('unavailable')
    }
    expect(taskbarTheme(unavailable)).toBe('light')
  } finally {
    Object.assign(nativeTheme, { shouldUseHighContrastColors: true })
    color.mockRestore()
  }
})

it.each([true, false])('refreshes colors after hiding the taskbar entry (theme event: %s)', (notify) => {
  let hidden = false
  const { win, state, register, sync } = player(() => hidden)
  const color = vi.spyOn(systemPreferences, 'getColor').mockReturnValue('#111111')
  try {
    sync()
    expect(register.mock.calls[0][0][1].icon).toMatchObject({
      path: expect.stringMatching(/play-dark\.png$/)
    })
    hidden = true
    sync()
    color.mockReturnValue('#eeeeee')
    if (notify) nativeTheme.emit('updated')
    expect(register).toHaveBeenCalledTimes(1)
    hidden = false
    sync()
    for (const button of register.mock.calls[1][0]) {
      expect(button.icon).toMatchObject({ path: expect.stringMatching(/-light\.png$/) })
      expect(button.flags).toEqual([])
    }
    color.mockClear()
    state.playing = true
    sync()
    sync()
    expect(color).not.toHaveBeenCalled()
    expect(register).toHaveBeenCalledTimes(3)
  } finally {
    win.emit('closed')
    color.mockRestore()
  }
})

it('keeps native backgrounds on all three buttons when playback availability changes', () => {
  const { win, state, register, sync, dispatch } = player()
  state.queue = []
  sync()
  const disabled = register.mock.calls[0][0]
  for (const button of disabled) {
    expect(button.flags).toEqual(['disabled'])
    button.click()
  }
  expect(dispatch).not.toHaveBeenCalled()
  state.queue = [{ id: 'A', key: 'A' }]
  sync()
  for (const button of register.mock.calls[1][0]) {
    expect(button.flags).toEqual([])
    button.click()
  }
  expect(dispatch.mock.calls).toEqual([['previous'], ['toggle'], ['next']])
  win.emit('closed')
})

it.each(['resume', 'unlock-screen'] as const)('waits for %s when a player opens during a power transition', (last) => {
  const first = player()
  first.sync()
  const stale = first.register.mock.calls[0][0][2]
  powerMonitor.emit('lock-screen')
  powerMonitor.emit('suspend')
  const second = player()
  try {
    second.sync()
    expect(second.register).not.toHaveBeenCalled()
    first.win.emit('closed')
    powerMonitor.emit(last === 'resume' ? 'unlock-screen' : 'resume')
    second.state.playing = true
    second.win.emit('restore')
    nativeTheme.emit('updated')
    second.sync()
    expect(second.register).not.toHaveBeenCalled()
    powerMonitor.emit(last)
    powerMonitor.emit(last)
    second.sync()
    expect(second.register).toHaveBeenCalledTimes(1)
    const buttons = second.register.mock.calls[0][0]
    expect(buttons.map((button) => button.flags)).toEqual([[], [], []])
    expect(buttons[1].tooltip).toBe('Pause')
    stale.click()
    expect(first.dispatch).not.toHaveBeenCalled()
    buttons[2].click()
    expect(second.dispatch).toHaveBeenCalledWith('next')
  } finally {
    first.win.emit('closed')
    second.win.emit('closed')
  }
  expect(powerMonitor.listenerCount('resume')).toBe(0)
})

it('rejects the old next button during a failed empty queue update and after recovery', () => {
  const { win, state, register, sync, dispatch } = player()
  try {
    sync()
    const stale = register.mock.calls[0][0][2]
    state.queue = []
    register.mockReturnValueOnce(false)
    sync()
    stale.click()
    expect(dispatch).not.toHaveBeenCalled()
    powerMonitor.emit('suspend')
    vi.runAllTimers()
    expect(register).toHaveBeenCalledTimes(2)
    state.queue = [{ id: 'B', key: 'B' }]
    powerMonitor.emit('resume')
    stale.click()
    register.mock.calls[2][0][2].click()
    expect(dispatch.mock.calls).toEqual([['next']])
  } finally {
    win.emit('closed')
  }
})

it('原生注册返回成功前发生挂起，恢复时重新注册并拒绝原按钮', () => {
  const { win, register, sync, dispatch } = player()
  try {
    register.mockImplementationOnce(() => {
      powerMonitor.emit('suspend')
      return true
    })
    sync()
    powerMonitor.emit('resume')
    sync()
    expect(register).toHaveBeenCalledTimes(2)
    register.mock.calls[0][0][2].click()
    register.mock.calls[1][0][1].click()
    expect(dispatch.mock.calls).toEqual([['toggle']])
  } finally {
    win.emit('closed')
  }
})

it('外壳拒绝的按钮在重试前后都不能控制播放', () => {
  const { win, register, sync, dispatch } = player()
  try {
    register.mockReturnValueOnce(false)
    sync()
    const rejected = register.mock.calls[0][0][2]
    rejected.click()
    vi.advanceTimersByTime(100)
    rejected.click()
    register.mock.calls[1][0][1].click()
    expect(dispatch.mock.calls).toEqual([['toggle']])
  } finally {
    win.emit('closed')
  }
})

it('注册期间关闭窗口，外壳抛错也不能重新安排重试', () => {
  const { win, register, sync } = player()
  register.mockImplementationOnce(() => {
    win.emit('closed')
    throw new Error('shell restarting')
  })
  sync()
  expect(vi.getTimerCount()).toBe(0)
})

it('retries a rejected registration but cancels the stale pause glyph on a fast toggle', () => {
  const { win, state, register, sync } = player()
  register.mockReturnValueOnce(false)
  sync()
  sync()
  expect(register).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(100)
  expect(register).toHaveBeenCalledTimes(2)
  state.playing = true
  register.mockImplementationOnce(() => {
    throw new Error('shell restarting')
  })
  sync()
  state.playing = false
  sync()
  vi.runAllTimers()
  expect(register.mock.calls.map(([buttons]) => buttons[1].tooltip)).toEqual([
    'Play',
    'Play',
    'Pause',
    'Play'
  ])
  win.emit('closed')
})

it('bounds retries and can repair the same signature on the next refresh', () => {
  const { win, register, sync } = player()
  register.mockReturnValue(false)
  sync()
  vi.runAllTimers()
  expect(register).toHaveBeenCalledTimes(5)
  register.mockReturnValue(true)
  sync()
  sync()
  expect(register).toHaveBeenCalledTimes(6)
  win.emit('closed')
})

it('discards old callbacks and pending retries on hide, return and close', () => {
  const { win, state, register, sync, dispatch } = player()
  sync()
  const old = register.mock.calls[0][0][2]
  state.playing = true
  register.mockReturnValueOnce(false)
  sync()
  win.emit('hide')
  old.click()
  vi.runAllTimers()
  expect(register).toHaveBeenCalledTimes(2)
  win.emit('show')
  old.click()
  expect(dispatch).not.toHaveBeenCalled()
  register.mock.calls[2][0][2].click()
  expect(dispatch).toHaveBeenCalledWith('next')
  state.playing = false
  register.mockReturnValueOnce(false)
  sync()
  win.emit('closed')
  vi.runAllTimers()
  expect(register).toHaveBeenCalledTimes(4)
})
