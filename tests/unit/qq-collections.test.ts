import { expect, it, vi } from 'vitest'
import type { AccountClient, Self } from '../../src/services/integrations/sourceAccount'
import { accountSchema } from '../../src/main/integrations/sourceAccounts'
import { account } from '../../src/services/sources/qq/account'
import { completeSubscriptions, subscribe } from '../../src/services/sources/qq/collections'
import { changeMember, createPlaylist, owned } from '../../src/services/sources/qq/owned'

const user = { id: '72', name: 'Guest' }
const info = { uin: 72, nick: 'Guest', encrypt_uin: 'e123456' }
const row = { tid: 31, dirId: 18, dirType: 0, uin: '72', dirName: 'List' }
const list = { v_playlist: [row] }
const saved = { retCode: 0, result: { tid: '31', dirId: 18 } }
const songs = (...ids: number[]) => ({
  dirinfo: { id: 31, dirid: 18, uin: 72, songnum: ids.length }, songlist: ids.map(id => ({ id }))
})
const mid = '1234ABCDefgh56'
function fixture(...responses: unknown[]) {
  const calls: { method: string; param: Record<string, unknown> }[] = []
  const client: AccountClient = {
    csrf: async () => '1000', signal: new AbortController().signal,
    async fetch(url, init) {
      expect(url).toBe('https://u.y.qq.com/cgi-bin/musicu.fcg')
      const { comm, req } = JSON.parse(String(init.body))
      if (req.module.endsWith('Write')) expect(comm.g_tk).toBe(1000)
      calls.push(req)
      const data = responses.shift()
      if (data instanceof Error) throw data
      return Response.json({ code: 0, req: { code: 0, data } })
    }
  }
  return { client, calls }
}

it('does not infer a subscription from a title, numeric album ID, partial map or an opaque account', async () => {
  const { client, calls } = fixture({ m_fan: { 33: false } })
  const items = [{ title: 'A', playlist: '31' }, { title: 'A', playlist: '33' }]
  await completeSubscriptions(client, { ...user, id: 'QQ:x' }, 'collection', items)
  await completeSubscriptions(client, user, 'albums', [{ title: 'B', entity: { kind: 'albumId', id: '12345678901234' } }])
  expect(calls).toEqual([])
  await completeSubscriptions(client, user, 'recommended', items)
  expect(items).toEqual([{ title: 'A', playlist: '31' }, { title: 'A', playlist: '33', subscription: false }])
  expect(calls[0].param).toEqual({ v_tid: [31, 33] })
})

it('binds the album MID to the profile and keeps optional status failures separate from card reads', async () => {
  const { client, calls } = fixture(info, { v_album: [{ albumMid: mid, albumName: 'Demo' }] },
    Error('offline'), { m_fan: { [mid]: true } })
  const me = (await account.self(client))!
  const { items } = await account.feed(client, me, 'albums', 1)
  await account.completeCards!(client, me, 'albums', items)
  expect(items[0].subscription).toBeUndefined()
  await account.completeCards!(client, me, 'albums', items)
  expect(items[0]).toMatchObject({ title: 'Demo', target: { kind: 'albums', id: mid }, subscription: true })
  expect(calls.at(-1)?.param).toEqual({ uin: 72, v_albumMid: [mid] })
})

for (const album of [false, true]) for (const add of [true, false]) {
  const kind = album ? 'Album' : 'Playlist'
  it((add ? 'saves ' : 'unsaves ') + kind + ' once and requires exact readback', async () => {
    const id = album ? mid : '31'
    const target = album ? { kind: 'albums' as const, id } : id
    const before = { m_fan: { [id]: !add } }
    const after = { m_fan: { [id]: add } }
    const ok = album ? { result: 0, v_failedAlbumMid: [], v_failedAlbumId: [] } :
      { result: 0, v_failedPlaylistId: [] }
    const { client, calls } = fixture(before, ok, after, after)
    await subscribe(client, user, target, add)
    await subscribe(client, user, target, add)
    expect(calls.map(q => q.method)).toEqual(['Is' + kind + 'Fan', (add ? 'Fav' : 'CancelFav') + kind,
      'Is' + kind + 'Fan', 'Is' + kind + 'Fan'])
    expect(calls[1].param).toEqual({ uin: '72', ...(album ? { v_albumMid: [id] } : { v_playlistId: [31] }) })
    for (const replies of [[before, ok, before], [before, { result: 0 }], [before, ok, Error('timeout')], [{}]]) {
      const invalid = fixture(...replies)
      await expect(subscribe(invalid.client, user, target, add)).rejects.toThrow()
      expect(invalid.calls.filter(q => q.method.includes('Fav')).length).toBeLessThanOrEqual(1)
    }
  })
}

it('only exposes ordinary, uniquely mapped, self-owned lists', async () => {
  for (const rows of [[row, row], [row, { ...row, tid: 42 }], [{ ...row, uin: '7' }],
    [{ ...row, dirType: 1 }], [{ ...row, dirId: 201 }], [{ ...row, dirId: 0 }]])
    expect(owned(rows, user).size).toBe(0)
  const { client } = fixture(info, { v_playlist: [row, { ...row, tid: 41, dirId: 201 }] })
  const me = (await account.self(client))!
  expect(account.canEditPlaylists!(me)).toBe(true)
  expect(account.canEditPlaylists!({ ...me })).toBe(false)
  const { items } = await account.feed(client, me, 'playlists', 1)
  expect(items[0]).toMatchObject({ playlist: '31', editable: true })
  expect(items[1]).not.toHaveProperty('editable')
})

it('binds creation to QQ and checks a fresh ordinary list, exact name and returned tid', async () => {
  const q = { op: 'createPlaylist', source: 'QQ', revision: 1, name: 'List' }
  for (const patch of [{ source: 'NC' }, { tid: 1 }, { name: ' ' }, { name: 'a\nb' }, { name: 'x'.repeat(21) }])
    expect(accountSchema.safeParse({ ...q, ...patch }).success).toBe(false)
  expect(accountSchema.safeParse({ ...q, name: '🎵'.repeat(20) }).success).toBe(true)
  const before = vi.fn()
  const { client, calls } = fixture({ v_playlist: [] }, saved, list, list)
  await createPlaylist(client, user, 'List', before)
  await expect(createPlaylist(client, user, 'List', before)).rejects.toThrow('unchanged')
  expect(before).toHaveBeenCalledOnce()
  expect(calls[1]).toMatchObject({ method: 'AddPlaylist', param: { dirName: 'List' } })
  await expect(createPlaylist(fixture({ v_playlist: [] }, saved, list).client, user, 'B', before)).rejects.toThrow('uncertain')
})

for (const add of [true, false]) {
  it((add ? 'adds' : 'removes') + ' a verified recording and re-reads the bound playlist', async () => {
    const a = songs(9), b = songs(9, 42)
    const { client, calls } = fixture(info, { track_info: { id: 42, mid, type: 0 } }, list, add ? a : b, saved, add ? b : a)
    const me = await account.self(client) as Self
    await account.member!(client, me, '31', mid, add)
    expect(calls[4]).toMatchObject({
      method: add ? 'AddSonglist' : 'DelSonglist', param: { dirId: 18, v_songInfo: [{ songId: 42, songType: 0 }] }
    })
    expect(calls[5].method).toBe('CgiGetDiss')
    const noOp = fixture(list, add ? b : a)
    await changeMember(noOp.client, user, 'e123456', '31', 42, add)
    expect(noOp.calls).toHaveLength(2)
    const drift = fixture(list, add ? a : b, saved, add ? a : b)
    await expect(changeMember(drift.client, user, 'e123456', '31', 42, add)).rejects.toThrow('uncertain')
  })
}

it('rejects stale ownership, repeated pages, filtered tracks and incomplete lists before mutation', async () => {
  for (const data of [{ ...songs(), filtered_song: [1] }, { ...songs(), total_song_num: 9 },
    songs(9, 9), { ...songs(), dirinfo: { id: 31, uin: 123, songnum: 0 } }]) {
    const { client, calls } = fixture(list, data)
    await expect(changeMember(client, user, 'e123456', '31', 42, true)).rejects.toThrow()
    expect(calls).toHaveLength(2)
  }
  const many = { ...songs(...Array.from({ length: 100 }, (_, i) => 100 + i)), total_song_num: 200 }
  const { client, calls } = fixture(list, many, many)
  await expect(changeMember(client, user, 'e123456', '31', 42, true)).rejects.toThrow()
  expect(calls).toHaveLength(3)
})
