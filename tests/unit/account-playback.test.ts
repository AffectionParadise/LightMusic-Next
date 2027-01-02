import { afterEach, assert, expect, it, vi } from 'vitest'
import { SourceAccounts, accountSchema } from '../../src/main/integrations/sourceAccounts'
import type { AccountDestination } from '../../src/main/integrations/accountTrackActions'
import { publicInfo } from '../../src/main/library/library'
import { remoteTrack } from '../../src/services/media/remote'
import { chooseQueue } from '../../src/core/queue'
import type { Entity, Local } from '../../src/shared/model'
import type { ProviderAccount } from '../../src/services/integrations/sourceAccount'
import type { PersonalFeed } from '../../src/shared/sourceAccounts'

it('keeps collaborative credits distinct and resolves only the selected artist from this session', async () => {
  const both = track(7)
  both.song.remote!.credits = [
    { id: '11223344', name: 'First' },
    { id: '', name: 'Text' },
    { id: '55667788', name: 'Last' }
  ]
  const { page, act } = await fixture(async () => ({ items: [both], more: false }))
  const item = (await page('daily')).page!.items[0]
  expect(item.artists).toEqual([
    { name: 'First', linked: true },
    { name: 'Text', linked: false },
    { name: 'Last', linked: true }
  ])
  expect(JSON.stringify(item)).not.toMatch(/11223344|55667788/)
  const visit = (artistIndex: number) => act({ op: 'link', target: 'artist', key: item.key, artistIndex })
  expect((await visit(2)).destination).toEqual({ kind: 'artistId', term: '55667788', name: 'Last' })
  expect((await visit(1)).error).toBe('unsupported')
  expect((await visit(3)).error).toBe('unsupported')
  expect(
    accountSchema.safeParse({
      op: 'link',
      target: 'album',
      artistIndex: 2,
      key: item.key,
      source: 'NC',
      revision: 2
    }).success
  ).toBe(false)
})

const track = (id: number, video = false) => ({
  song: remoteTrack('NC', String(id), 'Track ' + id, 'Artist', '', 0, video)[0]
})
const sessions: SourceAccounts[] = []
afterEach(() => sessions.splice(0).forEach((manager) => manager.dispose()))

async function fixture(feed: ProviderAccount['feed'], enrich?: (tracks: Local[]) => Promise<void>) {
  const write = vi.fn((_tracks: Local[]) => true)
  const resources: Entity[] = []
  const accept = vi.fn(async (_tracks: Local[], _destination: AccountDestination) => write)
  const manager = new SourceAccounts({
    installed: (s) => s === 'NC',
    describe: publicInfo,
    provider: () => ({
      feeds: ['playlists', 'likes', 'recent', 'fm', 'daily', 'cloud', 'videos'],
      self: async () => ({ id: '10', name: 'Example' }),
      feed
    }),
    enrich: (_, tracks) => enrich?.(tracks),
    artwork: (t) => (t.remote?.albumThumbUrl ? 'light://art/gallery-sample' : undefined),
    open: () => ({
      client: { signal: new AbortController().signal, fetch: vi.fn(), csrf: async () => '' },
      finish: vi.fn(),
      dispose: vi.fn()
    }),
    accept,
    local: () => [],
    entity: (item) => resources.push(item)
  })
  sessions.push(manager)
  const act = (q: object) => manager.handle({ source: 'NC', revision: 2, ...q })
  await act({ op: 'login', revision: 0 })
  await act({ op: 'check', revision: 1 })
  const page = async (feed: PersonalFeed, n = 1, list?: string, continuation?: string) =>
    act({ op: 'feed', feed, page: n, list, continuation })
  const play = (keys: string[], index = 0) => act({ op: 'play', keys, key: keys[index] })
  return { act, accept, write, page, play, resources }
}

it('rejects a mixed-source page before registering cards or looking up metadata', async () => {
  const foreign = remoteTrack('QQ', 'id', 'Other account', '', '', 0)[0]
  const enrich = vi.fn(async () => {})
  const { page, resources } = await fixture(async () => ({
    items: [{ title: 'Album', entity: { kind: 'albumId', id: '12' } }, track(1), { song: foreign }],
    more: false
  }), enrich)
  const result = await page('daily')
  expect(result.error).toBe('changed')
  expect(result.page).toBeUndefined()
  expect(resources).toEqual([])
  expect(enrich).not.toHaveBeenCalled()
})

it('rechecks the source after asynchronous enrichment and retains the previous session handles', async () => {
  let stale = false
  const { page, play, accept } = await fixture(
    async () => ({ items: [track(1)], more: false }),
    async ([item]) => { if (stale) item.source = 'QQ' }
  )
  const first = await page('daily')
  stale = true
  expect((await page('daily')).error).toBe('changed')
  expect((await play([first.page!.items[0].key])).error).toBeUndefined()
  expect(accept).toHaveBeenCalledOnce()
})

it('resolves a video uploader without playing and queues the selected video only on play', async () => {
  const clips = ['a', 'b'].map((id) => {
    const [song] = remoteTrack('NC', id.repeat(32), 'Clip ' + id, 'Creator', 'MV', 30, true)
    song.remote!.videoType = 1
    song.remote!.credits = [{ name: 'Creator', id: id === 'a' ? '211' : '312' }]
    return { song }
  })
  const { act, accept, page, play } = await fixture(async () => ({ items: clips, more: false }))
  const rows = (await page('videos')).page!.items
  const key = rows[1].key
  expect(rows[1]).toMatchObject({ entity: 'userId', video: true, subtitle: 'Creator' })
  expect((await act({ op: 'link', key, target: 'entity' })).destination)
    .toEqual({ kind: 'userId', term: '312', name: 'Creator' })
  expect((await act({ op: 'link', key, target: 'artist' })).error).toBe('unsupported')
  expect(accept).not.toHaveBeenCalled()
  expect((await play(rows.map(row => row.key), 1)).error).toBeUndefined()
  expect(accept).toHaveBeenCalledExactlyOnceWith(clips.map(row => row.song), { kind: 'play', index: 1 })
  await act({ op: 'disconnect' })
  expect((await act({ op: 'link', key, target: 'entity' })).error).toBe('changed')
})

it('plays the clicked occurrence in the ordered playlist and streams the remaining pages once', async () => {
  const { page, play, accept, write, resources } = await fixture(async (_c, _u, feed, n) => ({
    items:
      feed === 'playlists'
        ? [{ playlist: '67', title: 'List' }]
        : (n === 1 ? [1, 2, 1] : n === 2 ? [1, 3] : [4]).map((id) => track(id)),
    more: n < 3
  }))
  const parentPage = await page('playlists')
  const parentItem = parentPage.page!.items[0]
  const parent = parentItem.key
  expect(parentItem.resourceKey).toBe('playlist-67')
  expect(parentItem.resource).toEqual({ kind: 'playlist', id: '67' })
  expect(resources).toContainEqual({
    kind: 'playlist',
    id: '67',
    name: 'List',
    by: '',
    source: 'NC'
  })
  const rows = (await page('playlist', 1, parent)).page!.items
  const result = await play(
    rows.map((row) => row.key),
    2
  )
  const [songs, destination] = accept.mock.calls[0]
  assert(destination.kind === 'play')
  const selected = chooseQueue(
    [],
    '',
    songs.map((t) => t.id),
    destination.index,
    'source'
  )
  expect(selected.queue).toHaveLength(3)
  expect(selected.key).toBe(selected.queue[2].key)
  expect(songs.map((t) => t.title)).toEqual(['Track 1', 'Track 2', 'Track 1'])
  expect(result.continuation).toBeTruthy()
  const next = await page('playlist', 2, parent, result.continuation)
  expect(next.continuation).toBeTruthy()
  expect(next.continuation).not.toBe(result.continuation)
  expect((await page('playlist', 3, parent, next.continuation)).continuation).toBeUndefined()
  await page('playlist', 3, parent, next.continuation)
  expect(write.mock.calls.map(([more]) => more.map((t) => t.title))).toEqual([
    ['Track 1', 'Track 3'],
    ['Track 4']
  ])
})

it('skips blocked songs while keeping the chosen occurrence and continuing through unavailable pages', async () => {
  const blocked = (id: number) => ({ song: { ...track(id).song, restricted: true } })
  const { page, play, accept, write } = await fixture(async (_c, _u, feed, n) => {
    if (feed === 'playlists') return { items: [{ playlist: '67', title: 'List' }], more: false }
    if (n === 1) return { items: [blocked(1), track(2), track(2)], more: true }
    if (n === 2) return { items: [blocked(3)], more: true }
    if (n === 3) return { items: [], missing: 30, more: true }
    return { items: [blocked(4), track(5)], more: false }
  })
  const parent = (await page('playlists')).page!.items[0].key
  const rows = (await page('playlist', 1, parent)).page!.items
  expect(rows[0].unavailable).toBe(true)
  const keys = rows.map(row => row.key)
  expect((await play(keys)).error).toBe('unavailable')
  expect(accept).not.toHaveBeenCalled()
  let result = await play(keys, 2)
  expect(accept.mock.calls[0][0].map(t => t.title)).toEqual(['Track 2', 'Track 2'])
  expect(accept.mock.calls[0][1]).toEqual({ kind: 'play', index: 1 })
  for (const n of [2, 3, 4]) {
    expect(result.continuation).toBeTruthy()
    result = await page('playlist', n, parent, result.continuation)
  }
  expect(result.continuation).toBeUndefined()
  expect(write.mock.calls.map(([songs]) => songs.map(t => t.title))).toEqual([['Track 5']])
})

it('keeps dynamic feeds finite, rejects cross-list, stale, video and repeated keys before playback', async () => {
  const { act, page, play, accept } = await fixture(async () => ({
    items: [track(3), track(4, true), { title: 'card' }],
    more: true
  }))
  const [a, video, card] = (await page('fm')).page!.items
  const first = (await page('likes')).page!.items[0]
  for (const other of [first, video, card]) expect((await play([a.key, other.key])).error).toBe('changed')
  expect((await act({ op: 'play', key: a.key, keys: [first.key] })).error).toBe('changed')
  expect(
    accountSchema.safeParse({ op: 'play', source: 'NC', revision: 2, key: a.key, keys: [a.key, a.key] })
      .success
  ).toBe(false)
  expect(accept).not.toHaveBeenCalled()
  expect((await play([a.key])).continuation).toBeUndefined()
  await act({ op: 'disconnect' })
  expect((await play([a.key])).error).toBe('changed')
  expect(accept).toHaveBeenCalledTimes(1)
})

it('stops at overlapping pages and stops extending a queue that was edited', async () => {
  const { play, page, write } = await fixture(async (_c, _u, _f, n) => ({
    items: [track(n), track(n + 1)],
    more: true
  }))
  const start = async () =>
    (await play((await page('likes')).page!.items.map((row) => row.key))).continuation
  const next = await page('likes', 2, undefined, await start())
  expect(write.mock.calls[0][0].map((t) => t.title)).toEqual(['Track 3'])
  write.mockReturnValueOnce(false)
  expect((await page('likes', 3, undefined, next.continuation)).continuation).toBeUndefined()
  const stale = await start()
  await page('recent', 2, undefined, stale)
  await page('likes', 2, undefined, stale)
  expect(write).toHaveBeenCalledTimes(2)
})

it('completes metadata before projection, keeps the same record for playback and excludes private media', async () => {
  const repair = vi.fn(async ([song]: Local[]) => {
    song.album = 'Release'
    song.duration = 187
    Object.assign(song.remote!, {
      releaseId: '41',
      credits: [{ id: '17', name: 'Artist' }],
      albumThumbUrl: 'https://p1.music.126.net/sample.jpg'
    })
  })
  const episode = track(6)
  episode.song.remote!.programId = '124'
  const { page, play, accept } = await fixture(
    async () => ({
      items: [track(4), track(5, true), episode],
      more: false
    }),
    repair
  )
  const [first] = (await page('daily')).page!.items
  expect(first).toMatchObject({
    album: 'Release',
    duration: 187,
    cover: 'light://art/gallery-sample',
    albumLink: true,
    artistLink: 'Artist'
  })
  expect(JSON.stringify(first)).not.toContain('https://')
  expect(repair.mock.calls[0][0]).toHaveLength(1)
  await play([first.key])
  expect(accept.mock.calls[0][0][0]).toMatchObject({ album: 'Release', duration: 187 })
  await page('cloud')
  expect(repair).toHaveBeenCalledTimes(1)
  repair.mockRejectedValueOnce(Error('offline'))
  expect((await page('daily')).page?.items).toHaveLength(3)
})
