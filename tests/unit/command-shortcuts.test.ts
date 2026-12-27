import { describe, it, expect, vi } from 'vitest'
import {
  commandIds,
  commandKey,
  commandForKey,
  applyCommandKeys,
  legacyCommands,
  migrateShortcutPrefs,
  globalAllowed,
  acceleratorFor,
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
import { chord } from '../../src/shared/keys'
import {
  englishCommand,
  matchCommands,
  numericArgument,
  parseQuery
} from '../../src/renderer/src/features/commands/commandQuery'

const mock = vi.hoisted(() => ({
  focused: false,
  bound: new Map<string, () => void>()
}))
vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => (mock.focused ? {} : null) },
  globalShortcut: {
    isRegistered: (key: string) => mock.bound.has(key),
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
  it('preserves unrelated bindings when a saved global key is now protected', () => {
    const p = structuredClone(defaults)
    const data = {
      keyMute: 'Ctrl+I',
      keyPrev: 'Ctrl+F7',
      commandKeys: {
        unknown: { key: 'Ctrl+O' },
        next: { key: 'Ctrl+ArrowRight', global: true },
        volume: { key: 'Ctrl+C', global: true },
        pitch: { key: 'Alt+Shift+K' },
        speed: { key: 'Meta+H' }
      }
    }
    expect(applyCommandKeys(p, data)).toBe(false)
    expect(applyCommandKeys(p, migrateShortcutPrefs(data))).toBe(true)
    expect(p.keyMute).toBe('')
    expect(p.keyPrev).toBe('Ctrl+F7')
    expect(p.commandKeys).toEqual({
      next: { key: 'Ctrl+ArrowRight', global: true },
      volume: { key: 'Ctrl+C' },
      pitch: { key: 'Alt+Shift+K' },
      speed: { key: '' }
    })
    expect(data.commandKeys.volume.global).toBe(true)
  })
  it('keeps app reservations, editing chords and native keyboard layouts distinct', () => {
    const p = structuredClone(defaults)
    for (const key of ['Ctrl+I', 'Alt+ArrowLeft', 'Meta+I', 'Shift+F10', 'Ctrl+0', 'Alt+Shift+D'])
      expect(applyCommandKeys(p, { keyNext: key })).toBe(false)
    for (const key of ['Ctrl+X', 'Ctrl+C', 'Meta+V', 'Meta+Shift+Z', 'Ctrl+Y'])
      expect(globalAllowed(key)).toBe(false)
    const base = { ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }
    expect(chord({...base,key:' ',code:'Space',ctrlKey:false,shiftKey:false,altKey:true})).toBe('Alt+Space')
    expect(chord({...base,key:' ',code:'Space',ctrlKey:false,shiftKey:false})).toBe('')
    expect(globalAllowed('Alt+Space')).toBe(false)
    expect(applyCommandKeys(p,{keyNext:'Alt+Space'})).toBe(true)
    expect(chord({ ...base, key: '!', code: 'Digit1' })).toBe('Ctrl+Shift+1')
    expect(chord({ ...base, altKey: true, key: '∑', code: 'KeyW' })).toBe('Ctrl+Alt+Shift+W')
    expect(acceleratorFor('Meta+ArrowLeft', 'darwin')).toBe('Command+Left')
    expect(acceleratorFor('Meta+ArrowLeft', 'linux')).toBe('Super+Left')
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
    expect(bg.received).toEqual([])
    mock.bound.get('Ctrl+Left')!()
    expect(fire).toHaveBeenCalledWith('previous')
    expect(bg.received).toEqual(['previous'])
    const stale = mock.bound.get('Ctrl+Left')!
    mock.focused = true
    stale()
    expect(bg.sync(p)).toEqual(['volume', 'pitch'])
    p.commandKeys = { ...p.commandKeys, pitch: { key: 'Ctrl+F8', global: true } }
    expect(bg.sync(p)).toEqual(['volume'])
    expect(mock.bound.size).toBe(0)
    mock.focused = false
    bg.sync(p)
    stale()
    expect(fire).toHaveBeenCalledTimes(1)
    expect(bg.received).toEqual(['previous'])
    p.commandKeys = { ...p.commandKeys, previous: { key: 'Ctrl+F9', global: true } }
    bg.sync(p)
    expect(bg.received).toEqual([])
    stale()
    expect(bg.received).toEqual([])
    p.shortcutsOn = false
    expect(bg.sync(p)).toEqual([])
    expect(mock.bound.size).toBe(0)
    bg.release()
  })
})

describe('palette syntax', () => {
  it('maps Folia-style pickers, notes and playlist phrases without losing argument case', () => {
    for (const [input, id, text] of [
      ['play playlist next Road Trip', 'insertPlaylist', 'Road Trip'],
      ['open-playlist Travel', 'openPlaylist', 'Travel'],
      ['open playlist ', 'openPlaylist', ''],
      ['playlist Travel', 'searchPlaylist', 'Travel'],
      ['search-playlist Travel', 'searchPlaylist', 'Travel'],
      ['search playlists Travel', 'searchPlaylist', 'Travel'],
      ['enqueue playlist Indie', 'enqueuePlaylist', 'Indie'],
      ['play playlist Jazz', 'playPlaylist', 'Jazz'],
      ['song notes Chorus', 'bookmarks', 'Chorus'],
      ['note First Verse', 'note', 'First Verse'],
      ['theme pink-paradise', 'colorTheme', 'pink-paradise'],
      ['歌词样式 普通', 'visualizer', '普通'],
      ['visualizer #2', 'visualizer', '#2']
    ])
      expect(parseQuery(input)).toEqual({ id, text })
    expect(commandIds.every((key) => key.length <= 64)).toBe(true)
    expect(commandSchema.safeParse({ type: 'jot', ids: ['track'] }).success).toBe(true)
    expect(
      commandSchema.safeParse({ type: 'playbackTools', action: 'note', session: 1, label: 'a'.repeat(161) })
        .success
    ).toBe(false)
  })
  it('resolves every English command name exactly before fuzzy matches and prefixes', () => {
    const items = commandIds.map((id) => ({ id, zh: '', en: '' }))
    const names = commandIds.map(englishCommand)
    expect(new Set(names).size).toBe(commandIds.length)
    for (const item of items) {
      const name = englishCommand(item.id)
      const parsed = parseQuery('> ' + name.toUpperCase())
      expect(parsed.id, name).toBeUndefined()
      expect(matchCommands(items, parsed.text)[0]?.id, name).toBe(item.id)
    }
    for (const [text, id] of [
      ['volume up', 'volumeUp'],
      ['volume down', 'volumeDown'],
      ['sound bass', 'sound-deep'],
      ['queue keep open', 'queueKeepOpen'],
      ['replaygain track', 'replaygainTrack'],
      ['play pause', 'toggle']
    ]) {
      const parsed = parseQuery(text)
      expect(parsed.id).toBeUndefined()
      expect(matchCommands(items, parsed.text)[0]?.id).toBe(id)
    }
    expect(parseQuery('search-artist @NC Faye Wong')).toEqual({ id: 'searchArtist', text: '@NC Faye Wong' })
    expect(parseQuery('Search albums The Wall')).toEqual({ id: 'searchAlbum', text: 'The Wall' })
    expect(parseQuery('set volume 68')).toEqual({ id: 'volume', text: '68' })
    expect(parseQuery('add bookmark Second Verse')).toEqual({ id: 'mark', text: 'Second Verse' })
  })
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
