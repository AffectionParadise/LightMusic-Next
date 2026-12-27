import { expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { HomeCommand } from '../../src/shared/home'
import { HomeLibrary } from '../../src/main/library/homeLibrary'
import type { Local } from '../../src/shared/model'
import { compareNotes, exportFoliaNotes, exportNotes, notesSizeLimit } from '../../src/services/library/notesExchange'
import { markSelector, markText } from '../../src/shared/playbackTools'

const dialog = vi.hoisted(() => ({ showOpenDialog: vi.fn(), showSaveDialog: vi.fn() }))
vi.mock('electron', () => ({ dialog, safeStorage: {} }))

const fixture = (songs: unknown[]) => '\uFEFF' + JSON.stringify({ format: 'folia-song-notes', version: 1, songs })
const report = () => ({ folia: false, unmatched: 0, skipped: 0, names: [] })
const track: Local = {
  id: 'NC-234', title: 'Same', artist: '', album: '', duration: 50, format: 'NC',
  source: 'NC', remote: { id: 234 }, playbackNotes: { position: 16, marks: [{ time: 5, label: 'A' }] }
}
const ref = { kind: 'online', providerId: 'netease', mediaId: '234' }
const online = { source: 'online', song: { name: 'Same', sourceRef: ref } }

it('previews all 1,001 changed songs, including the last song after a page boundary', () => {
  const library = Array.from({ length: 1001 }, (_, i) => ({
    ...track, id: 'NC-' + (i + 1), remote: { id: i + 1 }
  }))
  const raw = fixture(library.map((t) => ({
    ...online, song: { name: t.id, sourceRef: { ...ref, mediaId: String(t.remote.id) } },
    comments: [{ text: t.id, at: 1 }]
  })))
  const preview = compareNotes(raw, library)
  expect(preview.size).toBe(1001)
  expect(Array.from(preview.values()).at(-1)?.item.id).toBe('NC-1001')
})

it('does not coalesce nearby moments with the same text', () => {
  const raw = fixture([{ ...online, comments: [1, 1.04, 1.06, 1.06].map(at => ({ text: 'same', at })) }])
  const [entry] = compareNotes(raw, [track]).values()
  expect(entry.marks.filter(m => m.label === 'same').map(m => m.time)).toEqual([1, 1.04, 1.06])
})

it('previews Folia v1 moments in seconds without changing playhead or importing unrelated data', () => {
  const text = '晚风'.repeat(130) + '😀'.repeat(84)
  const raw = fixture([{ ...online, tags: [{ name: ' One ' }], comments: [
    { text: 'B', at: 7.25 }, { text: 'A', at: 5 }, { text: 'Intro' }, { at: 10 }, { text, at: 19 },
    { text: 'too late', at: 60 }, { text: 'invalid', at: -1 }
  ], token: 'secret', position: 32 }, { ...online, tags: [{ name: 'One' }] }])
  const summary = report()
  const [preview] = compareNotes(raw, [track], summary).values()
  expect(summary).toEqual({ folia: true, names: [], unmatched: 0, skipped: 2 })
  expect(track.playbackNotes?.marks).toHaveLength(1)
  expect(preview.position).toBe(16)
  expect(preview.marks.slice(0, 5).map(({ time, label }) => ({ time, label }))).toEqual([
    { time: 0, label: '#One' }, { time: 0, label: 'Intro' }, { time: 5, label: 'A' },
    { time: 7.25, label: 'B' }, { time: 10, label: 'Folia' }
  ])
  expect(preview.marks.every(m => m.label.length <= 160)).toBe(true)
  // One logical entry per comment avoids using up the per-song limit with fragments.
  expect(preview.marks.slice(5).map(markText)).toEqual([text])
  expect(preview.marks.map(m => m.moment?.kind)).toEqual(['tag', 'untimed', undefined, 'comment', 'pin', 'comment'])
  const merged = { ...track, playbackNotes: { position: preview.position, marks: preview.marks } }
  expect(compareNotes(raw, [merged]).size).toBe(0)
})

it('requires exact and unique provider identity even with identical song names', () => {
  const raw = fixture([{ ...online, tags: [{ name: 'A' }] }])
  for (const library of [
    [{ ...track, source: 'QQ' }], [track, { ...track, id: 'duplicate' }], [{ ...track, video: true }]
  ]) {
    const summary = report()
    expect(compareNotes(raw, library, summary).size).toBe(0)
    expect(summary).toMatchObject({ unmatched: 1, names: ['Same'] })
  }
  const summary = report()
  expect(compareNotes(fixture([{ source: 'navidrome', song: { name: 'https://server.invalid/secret' } },
    { source: 'online', song: { name: 'Same' } }]), [track], summary).size).toBe(0)
  expect(summary.names).toEqual(['#1', 'Same'])
  expect(() => compareNotes(raw.replace('"version":1', '"version":2'), [track])).toThrow()
})

it('uses the full Folia path after drive removal and refuses collisions and stale size or duration', () => {
  const local = { ...track, path: 'C:\\collection\\A.mp3', bytes: 123, id: 'file' }
  const raw = fixture([{ source: 'local', song: { name: 'Same' },
    local: { path: 'collection/A.mp3', fileSize: 123, durationMs: 50000 }, comments: [{ text: 'ok' }] }])
  expect(compareNotes(raw, [local]).size).toBe(1)
  expect(compareNotes(raw, [local, { ...local, id: 'other', path: 'D:/collection/A.mp3' }]).size).toBe(0)
  expect(compareNotes(raw, [{ ...local, bytes: 321 }]).size).toBe(0)
  expect(compareNotes(raw, [{ ...local, duration: 20 }]).size).toBe(0)
  expect(compareNotes(raw, [{ ...local, path: 'C:/different/A.mp3' }]).size).toBe(0)
})

it('checks the exported catalogue ID against the playback reference without importing provider data', () => {
  const raw = (providerData?: unknown) => fixture([{
    ...online, song: { ...online.song, id: 552, sourceRef: { ...ref, providerData } }, comments: [{ text: 'Safe' }]
  }])
  expect(compareNotes(raw(), [track]).size).toBe(0)
  expect(compareNotes(raw({ title: '552' }), [track]).size).toBe(0)
  const [change] = compareNotes(raw({ publicId: '552', token: 'private' }), [track]).values()
  expect(change.marks.at(0)?.label).toBe('Safe')
  expect(JSON.stringify(change)).not.toContain('private')
})

const fresh = { ...track, playbackNotes: undefined }
function apply(data: string, t: Local = fresh): Local {
  const [p] = compareNotes(data, [t]).values()
  return { ...t, playbackNotes: { position: p.position, marks: p.marks } }
}

it('round-trips tag order, timestamps, untimed text, zero, bare pins and long comments through both formats', () => {
  const tags = [{ name: 'Two', createdAt: 4 }, { name: 'One', createdAt: 2 }]
  const comments = [
    { text: '#One', createdAt: 5, editedAt: 8 }, { text: '#One', createdAt: 6, at: 0 },
    { text: '', at: 1.04, createdAt: 7 }, { text: 'Folia', at: 1.04, createdAt: 8 },
    { text: '😀'.repeat(10000), at: 1.05, createdAt: 10 }
  ]
  const refs = [{ name: 'One', addedAt: 3 }, { name: 'Two', addedAt: 5 }]
  const data = JSON.stringify({
    format: 'folia-song-notes', version: 1, tags, songs: [{
      ...online, tags: refs, comments, updatedAt: 11, url: 'https://invalid.example/access'
    }]
  })
  const merged = apply(data)
  const marks = merged.playbackNotes!.marks
  expect(marks).toHaveLength(7)
  expect(new Set(marks.map(markSelector)).size).toBe(7)
  for (const t of [merged, apply(exportNotes([merged]))]) {
    const output = exportFoliaNotes([t])
    expect(output).toMatchObject({ count: 1, skipped: 0 })
    const parsed = JSON.parse(output.data)
    expect(parsed).toMatchObject({ format: 'folia-song-notes', version: 1, tags })
    expect(parsed.songs[0].tags).toEqual(refs)
    expect(parsed.songs[0].comments).toEqual(comments)
    expect(parsed.songs[0].updatedAt).toBe(11)
    expect(parsed.songs[0].song.sourceRef).toEqual(ref)
    expect(output.data).not.toContain('invalid.example')
    expect(compareNotes(output.data, [t]).size).toBe(0)
    expect(compareNotes(exportNotes([t]), [t]).size).toBe(0)
  }
})

it.each([1, 2])('reads music-notes v%i and preserves body, bookmarks and version-specific tag order', version => {
  const text = 'a'.repeat(9999) + '😀' + 'b'
  const data = JSON.stringify({
    format: 'music-notes', version, tagOrder: [1, 0],
    notes: [{
      song: { source: 'online:netease', id: '234', title: 'Same' },
      note: text, bookmarks: [{ text: 'Start', positionSeconds: 0 }, { positionSeconds: 2.04 }],
      tags: ['Blue', 'White'], createdAt: 10, updatedAt: 20
    }]
  })
  const t = apply(data)
  const result = JSON.parse(exportFoliaNotes([t]).data)
  expect(result.tags.map((tag: { name: string }) => tag.name)).toEqual(version === 2 ? ['White', 'Blue'] : ['Blue', 'White'])
  expect(result.songs[0].comments).toEqual([
    { text: text.slice(0, -1), createdAt: 20 }, { text: 'b', createdAt: 21 },
    { text: 'Start', at: 0, createdAt: 22 }, { text: '', at: 2.04, createdAt: 23 }
  ])
  expect(compareNotes(data, [t]).size).toBe(0)
  expect(() => compareNotes(data.replace('"version":' + version, '"version":3'), [t])).toThrow()
})

it('uses only the final folder and file for local Folia export and requires a unique library match', () => {
  const t = { ...track, path: 'D:/private/Music/Album/A.mp3', bytes: 1000 }
  const result = exportFoliaNotes([t])
  expect(result.data).not.toContain('private')
  expect(JSON.parse(result.data).songs[0].local).toEqual({ path: 'Album/A.mp3', fileSize: 1000, durationMs: 50000 })
  expect(apply(result.data, { ...t, playbackNotes: undefined }).playbackNotes!.marks[0]).toMatchObject({ label: 'A', time: 5 })
  const other = { ...t, id: 'another', path: 'C:/other/Album/A.mp3' }
  expect(exportFoliaNotes([t, other])).toMatchObject({ count: 0, skipped: 2 })
  expect(compareNotes(result.data, [{ ...t, playbackNotes: undefined }, other]).size).toBe(0)
})

it('bounds imported records, keeps tags separate and counts skipped overflows', () => {
  const raw = fixture([{
    ...online, tags: Array.from({ length: 33 }, (_, i) => ({ name: '#' + i })),
    comments: Array.from({ length: 1001 }, (_, i) => ({ text: 'x' + i, at: i / 100 }))
  }])
  const summary = report()
  const [p] = compareNotes(raw, [fresh], summary).values()
  expect(p.marks).toHaveLength(1032)
  expect(summary.skipped).toBe(2)
  expect(apply(exportNotes([{ ...fresh, playbackNotes: { marks: p.marks } }])).playbackNotes?.marks).toHaveLength(1032)
  expect(() => compareNotes(fixture(new Array(20001).fill(null)), [])).toThrow()
  expect(() => compareNotes(' '.repeat(notesSizeLimit) + fixture([]), [])).toThrow()
})

it('paginates previews, detects stale changes before a batch, re-exports and dismisses without stale state', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-notes-'))
  try {
    const data: Record<string, Local> = {}
    const rows = Array.from({ length: 1001 }, (_, i) => {
      const id = String(i + 1)
      data[id] = { ...fresh, id, title: 'Song ' + id, remote: { id } }
      return { ...online, song: { name: id, sourceRef: { ...ref, mediaId: id } }, comments: [{ text: 'B', at: 0 }] }
    })
    const save = vi.fn()
    const home = new HomeLibrary(dir, save)
    const input = join(dir, 'input.json')
    const output = join(dir, 'output.json')
    await writeFile(input, fixture(rows))
    dialog.showOpenDialog.mockResolvedValue({ filePaths: [input] })
    dialog.showSaveDialog.mockResolvedValue({ filePath: output })
    const seek = vi.fn()
    const run = (action: HomeCommand['action'], page?: number) => home.run(
      { type: 'home', action, page }, {} as Electron.BrowserWindow, data, vi.fn(), vi.fn(), true, seek
    )
    expect(await run('preview')).toBe('')
    expect(home.view.previewTotal).toBe(1001)
    expect(home.view.preview).toHaveLength(50)
    expect(await run('previewPage', 20)).toBe('')
    expect(home.view.preview).toMatchObject([{ title: 'Song 1001', tags: 0, comments: 1 }])
    data['1001'].playbackNotes = { marks: [{ time: 1, label: 'changed' }], position: 10 }
    expect(await run('mergeNotes')).toMatch(/changed/)
    expect(data['1'].playbackNotes).toBeUndefined()
    await run('preview')
    data['1001'].playbackNotes!.position = 12
    save.mockImplementationOnce(() => { throw Error('no space') })
    expect(await run('mergeNotes')).toMatch(/rolled back/)
    expect(data['1'].playbackNotes).toBeUndefined()
    expect(data['1001'].playbackNotes?.marks).toHaveLength(1)
    expect(home.view.previewTotal).toBe(1001)
    expect(await run('mergeNotes')).toBe('')
    expect(home.view.previewTotal).toBe(0)
    expect(data['1001'].playbackNotes?.marks).toHaveLength(2)
    expect(data['1001'].playbackNotes?.position).toBe(12)
    expect(seek).not.toHaveBeenCalled()
    expect(await run('exportFolia')).toBe('')
    expect(JSON.parse(await readFile(output, 'utf8')).songs).toHaveLength(1001)
    await run('preview')
    expect(home.view.previewTotal).toBe(0)
    await run('dismiss')
    expect(home.view.preview).toBeUndefined()
    expect(home.view.importReport).toBeUndefined()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
