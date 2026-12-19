import { describe, it, expect, vi } from 'vitest'
import {
  commandIds,
  commandKey,
  commandForKey,
  applyCommandKeys,
  legacyCommands,
  executeCodes
} from '../../src/shared/commandKeys'
import { defaults } from '../../src/shared/model'
import { commandSchema } from '../../src/main/commands'
import { backgroundCommands } from '../../src/main/windows/commandShortcuts'
import {
  parseQueue,
  moveMatches,
  matchesQueue
} from '../../src/renderer/src/features/commands/commandSyntax'
import { numericArgument, parseQuery } from '../../src/renderer/src/features/commands/commandQuery'

const mock = vi.hoisted(() => ({
  focused: false,
  bound: new Map<string, () => void>()
}))
vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => (mock.focused ? {} : null) },
  globalShortcut: {
    register: (key: string, fn: () => void) => {
      if (key === 'Ctrl+F6') return false
      if (key === 'Ctrl+F7') throw Error('unsupported')
      mock.bound.set(key, fn)
      return true
    },
    unregister: (key: string) => mock.bound.delete(key)
  }
}))

describe('palette shortcuts', () => {
  it('resolves platform defaults, pre-existing assignments and explicit unbinding', () => {
    const p = structuredClone(defaults)
    expect(new Set(commandIds).size).toBe(commandIds.length)
    for (const id of [...Object.values(legacyCommands), ...Object.values(executeCodes)])
      expect(commandIds).toContain(id)
    expect(commandKey(p, 'palette', true)).toBe('Meta+K')
    expect(commandForKey(p, 'Ctrl+K', false)).toBe('palette')
    expect(applyCommandKeys(p, { keyMute: 'Ctrl+K' })).toBe(true)
    expect(commandKey(p, 'palette', false)).toBe('')
    expect(commandForKey(p, 'Ctrl+K', false)).toBe('mute')
    expect(
      applyCommandKeys(p, {
        keyMute: '',
        keyPrev: '',
        commandKeys: { palette: { key: '' }, pitch: { key: 'Alt+Y' } }
      })
    ).toBe(true)
    expect(commandForKey(p, '', false)).toBeUndefined()
    expect(commandForKey(p, 'Alt+Y', false)).toBe('pitch')
    expect(commandForKey(p, 'Ctrl+K', false)).toBeUndefined()
  })
  it('rejects a conflicting or malformed patch atomically and keeps arbitrary nested settings off IPC', () => {
    const p = structuredClone(defaults)
    for (const commandKeys of [
      { pitch: { key: p.keyToggle } },
      { unknown: { key: 'Ctrl+Y' } },
      { pitch: { key: 'Ctrl+W' } },
      { pitch: { key: 'Y', global: true } },
      { pitch: { key: 'Ctrl+Shift+T' }, like: { key: 'Ctrl+Shift+T' } },
      { pitch: { key: 42 } }
    ]) {
      expect(applyCommandKeys(p, { commandKeys, keyPrev: 'Ctrl+Y' })).toBe(false)
      expect(p.keyPrev).toBe(defaults.keyPrev)
      expect(p.commandKeys).toEqual({})
    }
    const commandKeys = { palette: { key: 'Alt+P' }, volume: { key: 'Ctrl+F9', global: true } }
    expect(commandSchema.safeParse({ type: 'settings', patch: { commandKeys } }).success).toBe(true)
    expect(commandSchema.safeParse({ type: 'settings', patch: { proxy: commandKeys } }).success).toBe(false)
    expect(
      commandSchema.safeParse({
        type: 'settings',
        patch: { commandKeys: { pitch: { key: 'A', run: 'x' } } }
      }).success
    ).toBe(false)
  })
  it('reserves only opt-in combinations while unfocused and releases them, with OS rejection reported', () => {
    const p = structuredClone(defaults),
      fire = vi.fn(),
      bg = backgroundCommands(fire)
    applyCommandKeys(p, {
      commandKeys: {
        previous: { key: p.keyPrev, global: true },
        volume: { key: 'Ctrl+F6', global: true },
        pitch: { key: 'Ctrl+F7', global: true },
        palette: { key: 'Ctrl+P' }
      }
    })
    expect(bg.sync(p)).toEqual(['volume', 'pitch'])
    expect([...mock.bound.keys()]).toEqual(['Ctrl+Left'])
    mock.bound.get('Ctrl+Left')!()
    expect(fire).toHaveBeenCalledWith('previous')
    mock.focused = true
    bg.sync(p)
    expect(mock.bound.size).toBe(0)
    mock.focused = false
    bg.sync(p)
    p.shortcutsOn = false
    expect(bg.sync(p)).toEqual([])
    expect(mock.bound.size).toBe(0)
    bg.release()
  })
})

describe('palette syntax', () => {
  it('handles typed searches and strict numeric flags', () => {
    expect(parseQuery('artist 王菲')).toEqual({ id: 'searchArtist', text: '王菲' })
    expect(parseQuery('播放队列 @album:"A B"').id).toBe('queue')
    expect(parseQuery(':N')).toEqual({ id: 'execute', text: 'n' })
    expect(numericArgument('sleep', '--on 60')).toBe(60)
    expect(numericArgument('sleep', '--off')).toBe(0)
    for (const bad of ['--on 0', '--on 65535', '--off 4', '--on --off', '--on 1 --on 2'])
      expect(numericArgument('sleep', bad)).toBeUndefined()
    expect(numericArgument('pitch', '-12')).toBe(-12)
    expect(numericArgument('pitch', '1.5')).toBeUndefined()
    expect(numericArgument('offset', '-0.75')).toBe(-0.75)
    expect(numericArgument('offset', '62')).toBeUndefined()
  })
  it('keeps duplicate occurrences, stable order and the current queue anchor', () => {
    const queue = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ id: 'same', key }))
    expect(moveMatches(queue, 'c', ['b', 'c', 'd'], 'next')).toEqual(['a', 'c', 'b', 'd', 'e'])
    expect(moveMatches(queue, 'c', ['a', 'd'], 'end')).toEqual(['b', 'c', 'e', 'a', 'd'])
    const q = parseQueue('--rm @artist:"Test Artist" @album:Mix demo')
    expect(q.action).toBe('remove')
    expect(
      matchesQueue(
        { id: 'a', title: 'demo', artist: 'Test Artist', album: 'Mix', format: 'wav', duration: 10 },
        1,
        q
      )
    ).toBe(true)
    for (const bad of ['--rm --next', '--unknown', '@artist:', '@unknown:x', '@album:"broken'])
      expect(parseQueue(bad).invalid).toBe(true)
  })
})
