import { afterEach, expect, it, vi } from 'vitest'
import { SourceAccounts, accountSchema } from '../../src/main/integrations/sourceAccounts'
import { publicPlaylistId } from '../../src/main/integrations/accountTargets'
import { account as bi } from '../../src/services/sources/bi/account'
import { account as kg } from '../../src/services/sources/kg/account'
import { bindKugou } from '../../src/services/integrations/kgSession'
import { remoteTrack } from '../../src/services/media/remote'
import type { AccountSource, PersonalFeed } from '../../src/shared/sourceAccounts'
import type { Entity } from '../../src/shared/model'
import type { ProviderAccount } from '../../src/services/integrations/sourceAccount'

const sessions: SourceAccounts[] = []
afterEach(() => sessions.splice(0).forEach(s => s.dispose()))

async function account(source: AccountSource, feed: ProviderAccount['feed'], ...responses: unknown[]) {
  const fetch = vi.fn(async (_url: string) => {
    if (!responses.length) throw Error('Unexpected request')
    return Response.json({ code: 0, status: 1, error_code: 0, data: responses.shift() })
  })
  const entities: Entity[] = []
  const register = vi.fn()
  const self = vi.fn(async () => ({ id: '10', name: 'Sample' }))
  const client = { signal: new AbortController().signal, fetch, csrf: async () => '' }
  if (source === 'KG') bindKugou(client, { userid: '10', name: 'Sample', mid: 'device', token: 'fixture' })
  const manager = new SourceAccounts({
    installed: s => s === source,
    provider: () => ({ feeds: [...bi.feeds, 'likes'], self, feed }),
    open: () => ({
      client,
      finish: vi.fn(), dispose: vi.fn()
    }),
    entity: item => entities.push(item), register,
    describe: t => ({ ...t, resourceId: String(t.remote?.id) }),
    local: () => [], accept: async () => {}
  })
  sessions.push(manager)
  const act = (q: object) => manager.handle({ source, revision: 2, ...q })
  await act({ op: 'login', revision: 0 })
  await act({ op: 'check', revision: 1 })
  const first = async (feed: PersonalFeed) => (await act({ op: 'feed', feed, page: 1 })).page!.items[0]
  return { manager, fetch, first, act, self, entities, register }
}

it('separates Bilibili video folders, private folders and same-number audio collections', async () => {
  const list = { id: 48, title: 'Folder', mid: 10, media_count: 3 }
  const { manager, first, fetch, entities } = await account('BI', bi.feed,
    { list: [list] }, { list: [{ ...list, attr: 1 }] },
    { data: [{ id: 48, title: 'Audio', sids: [13, 14, 13], song: 3 }], totalSize: 1 },
    { id: 13, title: 'A', author: 'Artist', duration: 12 },
    { id: 14, title: 'B', author: 'Artist', duration: 14 })
  expect((await first('playlists')).resourceKey).toBe('BI-playlist-ml48')
  expect((await first('playlists')).resource).toBeUndefined()
  const audio = await first('audioCollections')
  expect(audio.resourceKey).toBeUndefined()
  expect(entities.map(t => t.id)).toEqual(['ml48'])
  const play = await manager.readDirectory(audio.key, new AbortController().signal)
  expect(play?.songs.map(t => t.title)).toEqual(['A', 'B', 'A'])
  expect(fetch.mock.calls.slice(-2).map(([url]) => new URL(url).search)).toEqual(['?sid=13', '?sid=14'])
})

it('checks ownership of external folders, and never falls back from missing audio to video', async () => {
  const card = { id: 12, title: 'Public', mid: 20 }
  const data = { info: { id: 12, upper: { mid: 20 } }, medias: [] }
  const { first, act } = await account('BI', bi.feed,
    { list: [card] }, data, { ...data, info: { ...data.info, attr: 1 } },
    { ...data, info: { ...data.info, upper: { mid: 21 } } },
    { data: [{ id: 12, title: 'Audio' }] }, { id: 13, sids: [1] })
  const read = (list: string) => act({ op: 'feed', feed: 'playlist', list, page: 1 })
  const folder = await first('collectedPlaylists')
  expect(folder.resourceKey).toBe('BI-playlist-ml12')
  expect((await read(folder.key)).page?.items).toEqual([])
  expect((await read(folder.key)).error).toBe('folderRestricted')
  expect((await read(folder.key)).error).toBe('changed')
  expect((await read((await first('audioCollections')).key)).error).toBe('changed')
})

it('keeps different posts distinct without treating a post as the creator name', async () => {
  const response = (text: string, name?: string) => ({ items: [{ modules: {
    module_author: { mid: 35, name }, module_dynamic: { desc: { text } }
  } }] })
  const { first, act, entities } = await account('BI', bi.feed,
    response('Post text', 'Creator'), response('Second post', 'Creator'), response('No author'))
  const post = await first('followingDynamic')
  expect(post.title).toBe('Post text')
  expect(entities[0]).toMatchObject({ kind: 'user', id: '35', name: 'Creator' })
  expect((await act({ op: 'link', key: post.key, target: 'entity' })).destination?.name).toBe('Creator')
  expect((await first('followingDynamic')).identity).not.toBe(post.identity)
  expect(entities[1]).toMatchObject({ id: '35', name: 'Creator' })
  expect((await first('followingDynamic')).title).toBe('No author')
  expect(entities[2].name).not.toBe('No author')
})

it('reads private Kugou members with the original session and only registers a published ID', async () => {
  const list = { is_del: 0, listid: 1, name: 'Sample', specialid: 912, is_publish: 1, is_pri: 1 }
  const { first, manager, fetch, entities } = await account('KG', kg.feed,
    { userid: 10, info: [list] }, { userid: 10, listid: 1, info: [] },
    { userid: 10, info: [{ ...list, is_pri: 0 }] })
  const personal = await first('playlists')
  expect(personal.resourceKey).toBeUndefined()
  expect(await manager.readDirectory(personal.key, new AbortController().signal)).toMatchObject({ songs: [] })
  expect(fetch.mock.calls[1][0]).toContain('/v4/get_list_all_file_v3')
  expect((await first('playlists')).resourceKey).toBe('KG-playlist-912')
  expect(entities.map(item => item.id)).toEqual(['912'])
})

it('never registers a personal Kugou list number and keeps private pagination off the visible page', async () => {
  const t = (id: string) => ({ song: remoteTrack('KG', id, 'Song ' + id, 'Artist', '', 0)[0] })
  const { first, manager, entities, self } = await account('KG', async (_c, _u, feed, page) =>
    feed === 'playlists' ? { items: [{ playlist: '1', title: 'Private' }], more: false }
      : { items: page === 1 ? [t('1'), t('1')] : [t('2')], more: page === 1 })
  const row = await first('playlists')
  expect(row.resourceKey).toBeUndefined()
  expect(entities).toEqual([])
  const read = (signal = new AbortController().signal) => manager.readDirectory(row.key, signal)
  expect((await read())?.songs.map(s => s.title)).toEqual(['Song 1', 'Song 1', 'Song 2'])
  await expect(read(AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  self.mockResolvedValue({ id: '11', name: 'Someone else' })
  await expect(read()).rejects.toThrow('expired')
  expect(publicPlaylistId('KG', { title: 'Public', playlist: '1', directory: { publicId: 'collection_123' } }, 'playlists')).toBe('collection_123')
})

it('drops late directory results without cancelling the login or a newer read', async () => {
  let start!: () => void
  let resume!: () => void
  const started = new Promise<void>(resolve => { start = resolve })
  const release = new Promise<void>(resolve => { resume = resolve })
  let calls = 0
  const { first, manager, act } = await account('KG', async (client, _user, feed) => {
    if (feed === 'playlists') return { items: [{ playlist: '1', title: 'Private' }], more: false }
    const n = ++calls
    if (n === 1) {
      start()
      await release
      expect(client.signal.aborted).toBe(false)
    }
    return { items: [{ song: remoteTrack('KG', String(n), 'Track ' + n, 'Artist', '', 12)[0] }], more: false }
  })
  const { key } = await first('playlists')
  const previous = new AbortController()
  const late = manager.readDirectory(key, previous.signal)
  await started
  previous.abort()
  const read = () => manager.readDirectory(key, new AbortController().signal)
  expect((await read())?.songs[0].title).toBe('Track 2')
  resume()
  await expect(late).rejects.toMatchObject({ name: 'AbortError' })
  await act({ op: 'disconnect' })
  expect(await read()).toBeUndefined()
})

it('isolates equal playlist numbers across account switches and discards the old user’s late page', async () => {
  let start!: () => void
  let resume!: () => void
  const started = new Promise<void>(resolve => { start = resolve })
  const release = new Promise<void>(resolve => { resume = resolve })
  const { first, manager, act, self } = await account('NC', async (_client, user, feed) => {
    if (feed === 'playlists') return { items: [{ playlist: '17', title: 'Same title', directory: { private: true } }], more: false }
    if (user.id === '10') {
      start()
      await release
    }
    return { items: [{ song: remoteTrack('NC', user.id, 'Track ' + user.id, 'Artist', '', 12)[0] }], more: false }
  })
  const original = await first('playlists')
  const read = (key: string) => manager.readDirectory(key, new AbortController().signal)
  const late = read(original.key)
  await started
  await act({ op: 'disconnect' })
  self.mockResolvedValue({ id: '11', name: 'Second' })
  await act({ op: 'login', revision: 3 })
  await act({ op: 'check', revision: 4 })
  const query = { op: 'feed', feed: 'playlists', page: 1 }
  expect((await act(query)).error).toBe('changed')
  const next = (await act({ ...query, revision: 5 })).page!.items[0]
  expect(next.key).not.toBe(original.key)
  expect(next.identity).not.toBe(original.identity)
  expect(await read(original.key)).toBeUndefined()
  expect((await act({ ...query, feed: 'playlist', revision: 5, list: original.key })).error).toBe('changed')
  expect((await read(next.key))?.songs[0].title).toBe('Track 11')
  resume()
  await expect(late).rejects.toThrow('changed')
})

it('prepares only verified session recordings for explicit local commands', async () => {
  const song = remoteTrack('NC', '77', 'Audio', 'Artist', '', 20)[0]
  const { first, act, register } = await account('NC', async () => ({ items: [{ song }], more: false }))
  const row = await first('likes')
  expect(row.media).toMatchObject({ id: song.id, resourceId: '77' })
  expect(row.media).not.toHaveProperty('remote')
  const q = { op: 'tracks', action: 'prepare', keys: [row.key] }
  expect(accountSchema.safeParse({ ...q, source: 'NC', revision: 2, keys: [song.id] }).success).toBe(false)
  expect(register).not.toHaveBeenCalled()
  expect((await act(q)).error).toBeUndefined()
  expect(register).toHaveBeenCalledWith([song])
  await act({ op: 'disconnect' })
  expect((await act(q)).error).toBe('changed')
  expect(register).toHaveBeenCalledTimes(1)
})
