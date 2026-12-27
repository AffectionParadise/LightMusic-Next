import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { BrowserWindow } from 'electron'
import { Library } from '../../src/main/library/library'
import { historyAction } from '../../src/main/library/historyActions'
import { ask } from '../../src/main/decision'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'confirm') }))

const anna = 'user-alpha-12345'
const bob = 'user-beta-67890'
const start = Date.UTC(2026, 1, 2, 14)
let dir: string
let lib: Library
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-folia-history-'))
  lib = new Library(dir)
  const base = { title: 'Shared', artist: 'Band', album: 'Release', duration: 60, format: 'aac' }
  lib.add([
    { ...base, id: 'same', source: 'QQ' },
    { ...base, id: 'another', source: 'QQ' },
    { ...base, id: 'nc', source: 'NC' },
    { ...base, id: 'local', path: 'local.wav' }
  ])
})
afterEach(() => {
  lib.historyBook.clear()
  rmSync(dir, { recursive: true, force: true })
})
function account(id?: string, installed = ['QQ', 'NC']) {
  return lib.historyBook.setAccounts(installed, key => key === 'QQ' ? id : anna)
}
function play(id: string) {
  const { historyBook: book, s } = lib
  const t = start + ++s.session * 5000
  book.finish('changed')
  book.begin(s.tracks[id], false, t)
  book.tick(0, t)
  book.tick(1, t + 1000)
  book.tick(2, t + 2000)
  return book.current!.key
}
const page = () => lib.historyBook.page(0, lib.data)
const keys = () => page().events.map(e => e.key)
const total = () => lib.historyBook.report({ kind: 'all' }).ms

it('keeps local and other providers visible, partitions guest and signed-in plays and restores order after restart', () => {
  account(anna)
  const file = play('local'), nc = play('nc'), a = play('same')
  expect(account(anna)).toBe(false)
  expect(account(bob)).toBe(true)
  expect(lib.historyBook.recording).toBe(false)
  expect(lib.s.history).toEqual(['nc', 'local'])
  expect(keys()).toEqual([nc, file])
  const b = play('same')
  account()
  const guest = play('another')
  expect(page().events[0].accountKind).toBe('guest')
  expect(keys()).toEqual([guest, nc, file])
  expect(lib.historyBook.rows([a, b])).toEqual([])
  expect(lib.historyBook.report({ kind: 'all' }, { keys: [a, b] }).ms).toBe(0)
  lib.save()
  const raw = readFileSync(join(dir, 'library.json'), 'utf8')
  expect(raw).not.toContain(anna)
  expect(raw).not.toContain(bob)
  lib = new Library(dir)
  account(anna)
  expect(lib.s.history).toEqual(['same', 'nc', 'local'])
  expect(keys()).toEqual([a, nc, file])
  expect(page().events[0].accountKind).toBe('current')
  expect(JSON.stringify(page())).not.toContain('"owner"')
  expect(JSON.stringify(lib.historyBook.rows([a]))).not.toContain('"owner"')
  account(bob)
  expect(keys()).toEqual([b, nc, file])
  account(undefined, ['NC'])
  expect(keys()).toEqual([guest, b, a, nc, file])
  expect(page().events.slice(0, 3).every(e => e.accountKind === 'offline')).toBe(true)
})

it('removes only visible plays and only their report deltas, including forget and clear', () => {
  account(anna)
  const a = play('same')
  account(bob)
  const b = play('same')
  expect(total()).toBe(4000)
  const book = lib.historyBook
  book.remove('delete', [a])
  expect(total()).toBe(4000)
  book.remove('forget', ['same'])
  expect(total()).toBe(2000)
  expect(keys()).toEqual([])
  expect(lib.s.history).toEqual([])
  book.undo()
  expect(total()).toBe(4000)
  expect(keys()).toEqual([b])
  book.remove('clearRecent', [])
  expect(lib.s.history).toEqual([])
  account(anna)
  book.undo()
  expect(lib.s.history).toEqual(['same'])
  expect(keys()).toEqual([a])
  book.clear()
  expect(total()).toBe(2000)
  expect(keys()).toEqual([])
  account(bob)
  expect(keys()).toEqual([b])
  expect(lib.s.history).toEqual([])
})

it('retains unassigned older events without deriving an owner from the current sign-in', () => {
  const a = play('same')
  const old = JSON.parse(JSON.stringify(lib.historyBook))
  lib.historyBook.load(old)
  account(anna)
  expect(page().events[0].accountKind).toBe('device')
  const b = play('same')
  account(bob)
  expect(keys()).toEqual([a])
  expect(lib.s.history).toEqual(['same'])
  lib.historyBook.remove('delete', [a])
  expect(lib.s.history).toEqual([])
  account(anna)
  expect(keys()).toEqual([b])
  expect(lib.s.history).toEqual(['same'])
})

it('invalidates undo and pending destructive confirmations when the account changes', async () => {
  account(anna)
  const a = play('same')
  account(bob)
  const b = play('same')
  vi.mocked(ask).mockImplementationOnce(async () => {
    account(anna)
    return 'confirm'
  })
  const result = await historyAction(lib, { type: 'history', action: 'forget', keys: ['same'] }, {} as BrowserWindow)
  expect(result).toMatch(/账号已切换|Account changed/)
  expect(keys()).toEqual([a])
  lib.historyBook.remove('hide', ['same'])
  expect(page().undoUntil).toBeGreaterThan(0)
  account(bob)
  expect(page().undoUntil).toBe(0)
  expect(keys()).toEqual([b])
  expect(total()).toBe(4000)
})

it('keeps hidden entries in the library but rejects stale progress and playlist requests', async () => {
  account(anna)
  play('another')
  lib.data.another.playbackNotes = { position: 24, marks: [] }
  account(bob)
  expect([...lib.historyBook.trackIds()]).toContain('another')
  expect([...lib.historyBook.trackIds(true)]).not.toContain('another')
  for (const action of ['reset', 'playlist'] as const) {
    const result = await historyAction(lib, { type: 'history', action, keys: ['another'], title: 'Stale' }, {} as BrowserWindow)
    expect(result).toMatch(/账号已切换|Account changed/)
  }
  expect(lib.data.another.playbackNotes.position).toBe(24)
  expect(lib.s.lists.some(l => l.title === 'Stale')).toBe(false)
})
