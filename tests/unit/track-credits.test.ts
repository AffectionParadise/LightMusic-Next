import { expect, it } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { publicInfo } from '../../src/main/library/library'
import { islandSnapshot } from '../../src/shared/island'
import { empty, type Job, type Local } from '../../src/shared/model'
import { catalogueLabels, creditAt, creditLabels, creditLinks, downloadCredits, savedCredits } from '../../src/shared/trackCredits'

const legacy: Local = {
  id: 'row', source: 'KW', title: '<em>合唱</em>&nbsp;', artist: '甲\\\\u0026乙', album: 'R&amp;B',
  duration: 180, format: 'KW', remote: { credits: [{ name: '甲\\u0026乙', id: '11' }], releaseId: '78' }
}
const live = publicInfo({ ...legacy, remote: {
  credits: [{ id: '11', name: '甲' }, { id: '22', name: '<b>乙</b>' }], releaseId: '78'
} })

it('projects saved catalogue text without rewriting records or duplicating the lead ID', () => {
  const track = publicInfo(legacy)
  expect(track).toMatchObject({ title: '合唱', artist: '甲 / 乙', album: 'R&B' })
  expect(creditAt(track, 0)).toMatchObject({ source: 'KW', kind: 'artistId', term: '11' })
  expect(creditAt(track, 1)).toEqual({ source: 'KW', kind: 'artist', name: '乙', term: '乙' })
  expect(creditAt(track, -1)).toMatchObject({ kind: 'albumId', term: '78' })
  expect(legacy.artist).toBe('甲\\\\u0026乙')
  expect(catalogueLabels(track)).toEqual(track)
  const partial = catalogueLabels({ ...live, credits: [{ name: '乙', id: '22' }] })
  expect(partial.credits).toEqual([{ name: '甲' }, { name: '乙', id: '22' }])
})

it('uses the saved order and original source, with no ID reuse across edits, removals or fallback providers', () => {
  expect(creditAt(savedCredits(legacy, live), 1)).toEqual(creditAt(live, 1))
  const edit = savedCredits({ ...legacy, artist: '乙、丙', album: '旧专辑' }, live)
  expect(creditAt(edit, 0)?.term).toBe('22')
  expect(creditAt(edit, 1)).toMatchObject({ kind: 'artist', term: '丙' })
  expect(creditAt(edit, -1)).toMatchObject({ kind: 'album', term: '旧专辑' })
  const job: Job = {
    id: 'task', trackId: legacy.id, originalSource: 'KW', actualSource: 'NC', title: legacy.title,
    artist: legacy.artist, state: '已暂停', bytes: 0, total: 0
  }
  expect(creditAt(downloadCredits(job, live), 1)).toEqual(creditAt(live, 1))
  for (const track of [undefined, { ...live, id: 'other' }, { ...live, source: 'NC' }]) {
    expect(creditAt(downloadCredits(job, track), 1)).toEqual({ source: 'KW', kind: 'artist', term: '乙', name: '乙' })
  }
})

it('preserves real band names, local tags and authors and avoids fake MV albums and invalid IDs', () => {
  const local = publicInfo({ ...legacy, source: undefined, remote: undefined, path: 'local.wav', artist: 'AC/DC & BB' })
  expect(local.title).toBe(legacy.title)
  expect(creditAt(local, 0)).toMatchObject({ source: 'ALL', term: 'AC/DC & BB' })
  expect(creditAt(local, 1)).toBeUndefined()
  const qq = catalogueLabels({ ...live, source: 'QQ', artist: 'A&amp;B / AC/DC',
    credits: [{ name: 'A&amp;B', id: 'ABC' }, { name: 'AC/DC', id: '0' }] })
  expect(qq.artist).toBe('A&B / AC/DC')
  expect(creditAt(qq, 1)).toMatchObject({ kind: 'artist', term: 'AC/DC' })
  expect(creditAt({ ...live, album: 'MV', video: true }, -1)).toBeUndefined()
  const clip = { ...live, credits: undefined, artist: '甲、乙', source: 'BI', video: true }
  expect(creditLabels(clip)).toEqual([{ person: 'author', direct: false, name: '甲、乙' }])
  expect(creditLinks({ ...live, programId: '9', source: 'NC' }).album?.type).toBe('radio')
})

it('limits auxiliary window requests to slots and sends only labels in island state', () => {
  const s = empty()
  s.tracks = { row: live }
  s.queue = [{ id: 'row', key: 'entry' }]
  s.current = 'entry'
  expect(islandSnapshot(s).track?.by).toEqual([
    { name: '甲', direct: true, person: 'artist' }, { name: '乙', direct: true, person: 'artist' }
  ])
  const command = { type: 'trackCredit', session: 42, id: 'row', slot: 1, entry: 'entry' }
  expect(commandSchema.safeParse(command).success).toBe(true)
  for (const slot of [-2, 1.5, 30]) {
    expect(commandSchema.safeParse({ ...command, slot }).success).toBe(false)
    expect(creditAt(live, slot)).toBeUndefined()
  }
  expect(creditAt(live, 2)).toBeUndefined()
  expect(commandSchema.safeParse({ ...command, term: 'another' }).success).toBe(false)
})
