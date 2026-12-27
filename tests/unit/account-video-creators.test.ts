import { expect, it } from 'vitest'
import { accountTargets } from '../../src/main/integrations/accountTargets'
import { video } from '../../src/services/sources/bi/common'
import { haokanVideos } from '../../src/services/sources/hk/account'
import { account as nc } from '../../src/services/sources/nc/account'

const owner = { id: '7', name: 'Viewer' }
const clip = { vid: 'abc123ef'.repeat(4), title: 'Clip', type: 1 }
const client = (data: unknown) => ({
  signal: AbortSignal.timeout(3000),
  fetch: async () => Response.json({ code: 200, data }),
  csrf: async () => ''
})

it('opens the single Bilibili uploader only in the original session and for the displayed credit', () => {
  const row = { bvid: 'BV1abc', title: 'Clip', owner: { mid: 123, name: 'Creator' } }
  const song = video(row)[0]
  expect(accountTargets('BI', { song })).toEqual({
    entity: { kind: 'userId', term: '123', name: 'Creator' }
  })
  expect(accountTargets('NC', { song })).toEqual({})
  expect(accountTargets('HK', { song })).toEqual({})
  expect(accountTargets('BI', { song: { ...song, artist: 'Somebody else' } })).toEqual({})
  for (const mid of [undefined, 0, -1, [123], 1e16, 'BV1abc', '../42']) {
    const [bad] = video({ ...row, owner: { mid, name: '123' } })
    expect(accountTargets('BI', { song: bad })).toEqual({})
  }
  song.remote!.credits = [{ name: 'Creator', id: '123' }, { name: 'Guest', id: '456' }]
  expect(accountTargets('BI', { song })).toEqual({})
})

it('uses only the Haokan creator ID, never the video, viewer, or nickname', () => {
  const row = { id: '18900000000000001234', title: 'Example', source_name: 'Creator', uid: 7 }
  const read = (mthid: unknown) => haokanVideos([{ ...row, mthid }]).items[0]
  for (const mthid of ['a-42', 42, '18900000000000000017']) {
    const item = read(mthid)
    expect(item.song.remote?.id).toBe(row.id)
    expect(accountTargets('HK', item)).toEqual({
      entity: { kind: 'userId', term: String(mthid), name: 'Creator' }
    })
    expect(accountTargets('BI', item)).toEqual({})
  }
  for (const invalid of [undefined, '0', '../x', 1e16, { id: '42' }])
    expect(accountTargets('HK', read(invalid))).toEqual({})
})

it('keeps NetEase clip uploader IDs separate from MV performers, subscriptions and recent views', async () => {
  const creator = [{ userId: '28', userName: 'Uploader' }]
  const artists = [{ id: 11, name: 'Singer' }]
  const row = { ...clip, creator, artists }
  const mv = { type: 0, vid: 84, title: 'MV', creator, artists }
  const saved = await nc.feed(client([row, mv]), owner, 'videos', 1)
  const recent = await nc.feed(client({ list: [{ data: row }] }), owner, 'recentVideos', 1)
  for (const item of [saved.items[0], recent.items[0]]) {
    expect(item).toMatchObject({ song: { artist: 'Uploader', remote: { id: clip.vid } } })
    expect(accountTargets('NC', item)).toEqual({
      entity: { kind: 'userId', term: '28', name: 'Uploader' }
    })
  }
  expect(saved.items[0]).toMatchObject({ target: { id: clip.vid, clip: true } })
  expect(recent.items[0]).not.toHaveProperty('target')
  expect(accountTargets('NC', saved.items[1])).toEqual({
    artist: { kind: 'artistId', term: '11', name: 'Singer' }
  })
})

it('retains an exact long NetEase creator ID from the original JSON number', async () => {
  const response = JSON.stringify({ code: 200, data: [{ ...clip, creator: { userId: '12345678901234567891', nickname: 'Guest' } }] })
  const raw = response.replace('"12345678901234567891"', '12345678901234567891')
  const source = { ...client([]), fetch: async () => new Response(raw) }
  const { items } = await nc.feed(source, owner, 'videos', 1)
  expect(accountTargets('NC', items[0]).entity?.term).toBe('12345678901234567891')
})

it('leaves missing, malformed and ambiguous NetEase creator credits unlinked', async () => {
  const creators = [
    undefined, { userId: 0 }, { id: 24, nickname: 'Guest' }, { userId: 30 },
    { userId: '9'.repeat(21), userName: 'Guest' }, { userId: [123], userName: 'Guest' },
    [{ userId: '28', userName: 'A' }, { userId: '29', userName: 'B' }]
  ]
  const data = creators.map(creator => ({ ...clip, creator, artists: [{ id: 42, name: 'Singer' }] }))
  const { items } = await nc.feed(client(data), owner, 'videos', 1)
  expect(items).toHaveLength(data.length)
  for (const item of items) expect(accountTargets('NC', item)).toEqual({})
})
