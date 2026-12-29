import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Local } from '../../src/shared/model'
import { Library } from '../../src/main/library/library'
import { editTags } from '../../src/main/work'

const { write, scan, ask } = vi.hoisted(() => ({ write: vi.fn(), scan: vi.fn(), ask: vi.fn() }))
vi.mock('electron', () => ({ dialog: {}, shell: {}, app: {}, nativeImage: {} }))
vi.mock('../../src/main/decision', () => ({ ask }))
vi.mock('../../src/main/worker', () => ({ metadataTask: write, task: vi.fn() }))
vi.mock('../../src/main/playback/localConversion', () => ({ scan }))

let dir: string, lib: Library, old: Local, current: Local
beforeEach(() => {
  vi.resetAllMocks()
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-field-'))
  lib = new Library(dir)
  current = {
    id: 'song', path: join(dir, 'sample.wav'), title: 'sample', tagTitle: '', album: '', artist: '',
    duration: 60, format: 'WAV', bytes: 12340, modified: 100
  }
  old = {
    ...current, bytes: 12300, modified: 10,
    libraryGroup: { artist: { id: 'me', name: 'Local' } },
    localLyricChoice: 'embedded',
    localMatch: { artist: 'Original', title: 'Matched', album: 'Release' }
  }
  lib.add([old])
  lib.s.lists.find(list => list.id === 'local')!.ids = [old.id]
  ask.mockResolvedValue('confirm')
  write.mockResolvedValue([old.path])
  scan.mockImplementation(async () => [{ ...current }])
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('keeps unrelated fields on a confirmed tag edit and attributes subsequent tags to the file', async () => {
  current.artist = 'Manual'
  await editTags(lib, [old.id], { artist: current.artist }, dir)
  expect(lib.s.tracks.song).toMatchObject({ title: 'Matched', artist: 'Manual', album: 'Release' })
  expect(lib.data.song.localMatch).toEqual({ title: 'Matched', album: 'Release' })
  expect(lib.data.song.libraryGroup).toEqual(old.libraryGroup)
  expect(lib.data.song.localLyricChoice).toBe('embedded')
  lib.save()
  const next = new Library(dir)
  expect(next.s.tracks.song.matchedFields?.sort()).toEqual(['album', 'title'])
  next.add([{ ...current }])
  expect(next.s.tracks.song.title).toBe('Matched')
  next.add([{ ...current, modified: 200, tagTitle: 'From file', title: 'From file', album: 'New' }])
  expect(next.s.tracks.song).toMatchObject({ artist: 'Manual', title: 'From file', album: 'New' })
  expect(next.s.tracks.song.matchedFields).toBeUndefined()
})

it('does not put a cleared title back or mask a newly discovered embedded album', async () => {
  current.album = 'Embedded'
  await editTags(lib, [old.id], { title: '' }, dir)
  expect(lib.data.song.localMatch).toEqual({ artist: 'Original' })
  expect(lib.s.tracks.song).toMatchObject({ title: 'sample', album: 'Embedded', artist: 'Original' })
})

it('rejects a replacement while the confirmation dialog is open', async () => {
  ask.mockImplementationOnce(async () => {
    lib.add([{ ...current }])
    return 'confirm'
  })
  await editTags(lib, [old.id], { artist: 'Manual' }, dir)
  expect(write).not.toHaveBeenCalled()
  expect(lib.data.song.localMatch).toBeUndefined()
})

it('ignores cancelled and failed writes and does not attach earlier fields to a replacement', async () => {
  ask.mockResolvedValueOnce('cancel')
  await editTags(lib, [old.id], { artist: 'Manual' }, dir)
  expect(write).not.toHaveBeenCalled()
  write.mockResolvedValueOnce([])
  await editTags(lib, [old.id], { artist: 'Manual' }, dir)
  expect(scan).not.toHaveBeenCalled()
  expect(lib.data.song).toBe(old)
  current.duration = 180
  await editTags(lib, [old.id], { artist: 'Manual' }, dir)
  expect(lib.data.song.localMatch).toBeUndefined()
  expect(lib.data.song.libraryGroup).toBeUndefined()
  expect(lib.data.song.localLyricChoice).toBeUndefined()
})
