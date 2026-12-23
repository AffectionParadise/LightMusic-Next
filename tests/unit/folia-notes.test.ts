import { expect, it } from 'vitest'
import type { Local } from '../../src/shared/model'
import { compareNotes } from '../../src/services/library/notesExchange'

const fixture = (songs: unknown[]) => '\uFEFF' + JSON.stringify({ format: 'folia-song-notes', version: 1, songs })
const report = () => ({ folia: false, unmatched: 0, skipped: 0, names: [] })
const track: Local = {
  id: 'NC-234', title: 'Same', artist: '', album: '', duration: 50, format: 'NC',
  source: 'NC', remote: { id: 234 }, playbackNotes: { position: 16, marks: [{ time: 5, label: 'A' }] }
}
const ref = { kind: 'online', providerId: 'netease', mediaId: '234' }
const online = { source: 'online', song: { name: 'Same', sourceRef: ref } }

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
  expect(preview.marks.slice(0, 5)).toEqual([
    { time: 0, label: '#One' }, { time: 0, label: 'Intro' }, { time: 5, label: 'A' },
    { time: 7.25, label: 'B' }, { time: 10, label: 'Folia' }
  ])
  expect(preview.marks.every(m => m.label.length <= 160)).toBe(true)
  expect(preview.marks.slice(5).map(m => m.label.slice(m.label.indexOf(' ') + 1)).join('')).toBe(text)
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
