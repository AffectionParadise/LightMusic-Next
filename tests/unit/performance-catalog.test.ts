import { expect, it, vi } from 'vitest'
import { empty, entityKey, type Entity, type Track } from '../../src/shared/model'
import { QueueEdits } from '../../src/core/queueEdits'
import { publishTrack, QueueReceiver, QueueSender, trackChanged } from '../../src/core/queueTransfer'
import { changedIds, searchVersion } from '../../src/core/catalogSnapshot'
import { musicIndex, searchFields } from '../../src/core/localMusic'
import { QueryCache, SharedPages } from '../../src/main/preferences/queryCache'
import { EntityArtwork } from '../../src/main/library/entityArtwork'

function make(count: number) {
  const state = empty()
  const ids = Array.from({ length: count }, (_, i) => 't' + i)
  state.tracks = Object.fromEntries(ids.map(id => [id, { id, title: id } as Track]))
  state.lists = Array.from({ length: Math.ceil(count / 500) }, (_, i) => ({
    kind: 'collection', id: 'list-' + i, title: 'test', ids: ids.slice(i * 500, i * 500 + 500)
  }))
  new QueueEdits().sync(state)
  const sender = new QueueSender(), receiver = new QueueReceiver()
  const send = () => structuredClone(sender.send(state))
  return { state, receiver, send }
}

it.each([511, 512, 8191, 8192, 100000])('uses the combined list size at %i songs', count => {
  const { state, receiver, send } = make(count)
  const base = send()
  expect('catalogPages' in base).toBe(count >= 8192)
  const view = receiver.receive(base)!
  expect(view.lists).toEqual(state.lists)
  expect(view.tracks['t' + (count - 1)].id).toBe('t' + (count - 1))
  expect('tracks' in send()).toBe(count < 512)
})

it('round trips scalar columns and falls back per page for sparse, nested and aliased records', () => {
  const { state, send, receiver } = make(8201)
  for (const t of Object.values(state.tracks))
    Object.assign(t, { folder: 'same'.repeat(30), artist: '', year: 0, video: false, cover: null })
  Object.assign(state.tracks.t1023, { folder: 'end', video: true, cover: 'art' })
  state.tracks.t1025.album = 'different fields'
  state.tracks.t2049.id = 'alias'
  state.tracks.t3073.artists = ['a']
  Object.defineProperty(state.tracks.t4097, '__proto__', { value: 'safe', enumerable: true })
  const update = send()
  if (!('catalogPages' in update)) throw Error('Expected pages')
  const pages = update.catalogPages
  expect(pages[0].byteLength).toBeLessThan(1024 * 50)
  expect(pages.map(b => Array.isArray(JSON.parse(new TextDecoder().decode(b)))))
    .toEqual([false, true, true, true, true, false, false, false, true])
  for (const reader of [receiver, new QueueReceiver(false)]) {
    const result = reader.receive(update)!
    expect(result.lists).toEqual(state.lists)
    for (const i of [0, 1023, 1025, 2049, 3073, 4097, 8200])
      expect(result.tracks['t' + i]).toStrictEqual(state.tracks['t' + i])
    expect(Object.hasOwn(result.tracks.t4097, '__proto__')).toBe(true)
  }
})

it('preserves field boundaries and Unicode normalization on the compact search path', () => {
  const rows = ['A_B-09.wav 中文', 'Ａｂ，Ｃ', 'e\u0301', 'ΟΣ', '㍿', '南\t北', 'a+b🎧'].map((title, i) =>
    ({ t: { title, artist: '歌 手', album: 'Test' } as Track, i }))
  const index = musicIndex(rows)
  expect(index.text).toEqual(rows.map(({ t }) =>
    searchFields(t).normalize('NFKC').toLowerCase().split(/[^\S\n]+|\p{P}+/gu).join('')))
  expect(musicIndex(rows, index)).toBe(index)
})

it('keeps independent snapshot generations and invalidates only the affected search documents', () => {
  const { state, receiver, send } = make(8192)
  state.lists = []
  state.tracks[''] = { id: 'different', title: 'different' } as Track
  const a = receiver.receive(send())!
  expect(a.tracks[''].id).toBe('different')
  for (const cover of ['a', 'b']) publishTrack(state, { ...state.tracks.t1, cover })
  const b = receiver.receive(send())!
  expect(a.tracks.t1.cover).toBeUndefined()
  expect(b.tracks.t1.cover).toBe('b')
  expect(searchVersion(b.tracks)).toBe(searchVersion(a.tracks))
  expect(changedIds(a.tracks, b.tracks)).toEqual(['t1'])
  expect(b.tracks.t2).toBe(a.tracks.t2)
  for (const id of ['t1', 't2']) {
    delete state.tracks[id]
    trackChanged(state, id)
  }
  const c = receiver.receive(send())!
  expect(Object.keys(c.tracks)).toEqual(Object.keys(state.tracks))
  expect(Object.hasOwn(c.tracks, 't1')).toBe(false)
  expect(searchVersion(c.tracks)).not.toBe(searchVersion(b.tracks))
  publishTrack(state, { ...b.tracks.t1, title: 'new' })
  const d = receiver.receive(send())!
  expect(d.tracks.t1.title).toBe('new')
  expect(b.tracks.t1.title).toBe('t1')
  expect(Object.keys(d.tracks)).toEqual(Object.keys(state.tracks))
})

it('preserves the lyrics timeline across unrelated deltas and rejects skipped lyric updates', () => {
  const { state, receiver, send } = make(10)
  state.lines = [{ text: 'test', time: 0, words: [] }]
  const a = receiver.receive(send())!
  const next = send()
  expect(next).not.toHaveProperty('lines')
  expect(receiver.receive(next)?.lines).toBe(a.lines)
  state.lines = []
  send()
  expect(receiver.receive(send())).toBeUndefined()
  expect(receiver.receive(new QueueSender().send(state))?.lines).toEqual([])
})

it('limits repeated browsing by TTL, count and bytes, without extending TTL on hits', () => {
  const cache = new QueryCache<{ title: string }>(30, 4000)
  const time = Date.now()
  for (let round = 0; round < 30; round++)
    for (let i = 0; i < 100; i++) {
      cache.set(String(i), { time, value: { title: 'test'.repeat(i) } })
      expect(cache.size).toBeLessThanOrEqual(30)
      expect(cache.estimatedBytes).toBeLessThanOrEqual(4000)
    }
  const n = cache.size
  cache.set('huge', { time, value: { title: 'x'.repeat(5000) } })
  expect(cache.size).toBe(n)
  expect(cache.get('99')).toBeDefined()
  cache.set('z', { time: time + 120000, value: { title: 'new' } })
  expect(cache.size).toBe(1)
  cache.clear()
  expect(cache.estimatedBytes).toBe(0)
})

it('shares requests until the last consumer leaves and rejects late completion after invalidation', async () => {
  const pages = new SharedPages<number>()
  let finish!: (n: number) => void
  const pending = new Promise<number>(resolve => { finish = resolve })
  const load = vi.fn((_s: AbortSignal) => pending)
  const a = new AbortController(), b = new AbortController()
  const first = pages.read('same', a.signal, load)
  const second = pages.read('same', b.signal, load)
  a.abort()
  await expect(first).rejects.toThrow()
  expect(load).toHaveBeenCalledTimes(1)
  expect(load.mock.calls[0][0].aborted).toBe(false)
  pages.clear()
  const next = pages.read('same', b.signal, async () => 2)
  finish(1)
  await expect(second).rejects.toThrow()
  await expect(next).resolves.toBe(2)
  expect(load.mock.calls[0][0].aborted).toBe(true)
})

it('reconstructs an evicted tile from its validated identity even after 100 pages', () => {
  const art = new EntityArtwork(() => [], vi.fn(), vi.fn())
  const first: Entity = { id: '1', source: 'NC', name: 'test', kind: 'album', by: 'test',
    image: 'https://p1.music.126.net/test/cover.jpg' }
  for (let i = 1; i <= 5000; i++) art.register({ ...first, id: String(i) })
  const id = 'tile-' + entityKey(first)
  expect(art.art.size).toBeLessThanOrEqual(2048)
  expect(art.art.has(id)).toBe(false)
  expect(art.registered(id)).toBe(first.image + '?param=320y320')
  expect(art.registered('tile-missing')).toBeUndefined()
})
