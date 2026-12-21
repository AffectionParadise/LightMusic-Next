import { afterEach, expect, it, vi } from 'vitest'
import { sourceAdapter } from '../../src/services/sources/registry'
import { discover } from '../../src/services/catalogue/discover'
import { comments } from '../../src/services/catalogue/comments'
import { neteaseDetails } from '../../src/services/catalogue/neteaseDetails'
import { ncSearch, ncLyricPage } from '../../src/services/search/searchApi'
import { songVideos } from '../../src/services/media/songVideos'
import { pageFor } from '../../src/services/providers'
import { programInput, programLink } from '../../src/shared/radio'
import { premium } from '../../src/services/catalogue/taggedMusic'
import { playlistInfo } from '../../src/services/catalogue/playlistInfo'
import { publicInfo } from '../../src/main/library/library'
import { transcript } from '../../src/services/sources/nc/voice'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
const nc = sourceAdapter('NC')!
const signal = () => AbortSignal.timeout(3000)
function mock(...responses: unknown[]) {
  const stub = vi.fn(async (_url: string, _opts?: RequestInit) => {
    const value = responses.shift()
    if (value instanceof Error) throw value
    if (!value) throw Error('unexpected request')
    return Response.json(value)
  })
  vi.stubGlobal('fetch', stub)
  return stub
}
afterEach(() => vi.unstubAllGlobals())
const song = { id: 1, name: 'One', ar: [], al: {} }
const detail = {
  id: 1,
  name: 'Another',
  ar: [{ id: 33, name: 'Singer' }],
  al: { id: 77, name: 'Record', picUrl: 'https://p1.music.126.net/a.jpg' },
  dt: 326000,
  mv: 376199,
  sq: { br: 900000 }
}
const playlist = { id: 42, trackCount: 6, trackIds: [1, 2, 1, 3].map((id) => ({ id })), tracks: [song] }
const page = () => discover('playlistId', '42', 1, signal(), 'NC')

it('repairs only the requested IDs, retaining the order, holes and separate declared count', async () => {
  const fetcher = mock(
    { code: 200, playlist },
    { code: 200, songs: [{ id: 9, name: 'Other' }, { id: 2, name: 'Two' }, detail] }
  )
  const r = await page()
  expect(r.songs.map((t) => t.title)).toEqual(['One', 'Two', 'One'])
  expect(r).toMatchObject({ total: 4, more: false, ncGap: { positions: [4], unlisted: 2 } })
  expect(r.songs[0]).toMatchObject({
    artist: 'Singer',
    album: 'Record',
    duration: 326,
    remote: {
      artist: 'Singer',
      albumName: 'Record',
      releaseId: '77',
      duration: 326,
      credits: [{ id: '33', name: 'Singer' }],
      mvId: '376199'
    }
  })
  expect(r.songs[0].remote?.qualityType).toBeDefined()
  const q = new URL(fetcher.mock.calls[1][0])
  expect(JSON.parse(q.searchParams.get('c')!)).toEqual([{ id: '1' }, { id: '2' }, { id: '3' }])
})
it('rejects a different playlist before requesting song details', async () => {
  const get = mock({ code: 200, playlist: { ...playlist, id: 43 } })
  await expect(page()).rejects.toThrow('mismatch')
  expect(get).toHaveBeenCalledOnce()
})
it('keeps embedded rows on a temporary failure and stops when access is denied', async () => {
  mock({ code: 200, playlist }, { code: 502 }, { code: 200, playlist }, { code: 301 })
  const r = await page()
  expect(r.songs.map((t) => t.title)).toEqual(['One', 'One'])
  expect(r.ncGap?.positions).toEqual([2, 4])
  await expect(page()).rejects.toThrow()
})
it('keeps valid manual fields during search repair and ignores a foreign detail', async () => {
  const songs = nc.decode!({ result: { songs: [song, { id: 2, name: 'Two' }] } })
  Object.assign(songs[0], { title: 'Local', artist: 'Manual', album: 'First', duration: 8 })
  mock({ songs: [detail, { ...detail, id: 3 }] })
  await nc.enrich!(songs, signal())
  expect(songs[0]).toMatchObject({ title: 'Local', artist: 'Manual', album: 'First', duration: 8 })
  expect(songs[1].duration).toBe(0)
})
it('keeps cursors per category, stops on repeats and does not mutate a separate page', async () => {
  const list = (id: number, time: number) => ({
    code: 200,
    playlists: [{ id, name: 'Test', updateTime: time }],
    more: true
  })
  const get = mock(list(1, 30), list(2, 80), list(1, 30), list(4, 60))
  await premium('A', 1, signal())
  await premium('B', 1, signal())
  expect(await premium('A', 2, signal())).toMatchObject({ items: [], more: false })
  expect((await premium('B', 2, signal())).more).toBe(true)
  expect(get.mock.calls[2][0]).toContain('lasttime=30')
  expect(get.mock.calls[3][0]).toContain('lasttime=80')
})
it('uses no new play count when dynamic data is incomplete', async () => {
  mock(
    { code: 200, playlist: { id: 42, name: 'Sample', playCount: 700 } },
    { code: 200, bookedCount: 25, commentCount: 0 }
  )
  expect(await playlistInfo('NC', '42', signal(), true)).toMatchObject({
    plays: 700,
    saves: 25,
    comments: 0
  })
})
it('routes programme IDs and source links separately from tracks and stations', async () => {
  const target = { source: 'NC', id: '42' }
  expect(programInput('id:42', 'NC')).toEqual(target)
  expect(programInput('42', 'NC')).toBeUndefined()
  expect(programInput(programLink(target) + '&from=external', 'ALL')).toEqual(target)
  for (const url of [
    'https://music.163.com/#/program?id=42&id=43',
    'https://music.163.com.evil/program?id=42',
    'https://u@music.163.com/program?id=42'
  ])
    expect(programInput(url, 'ALL')).toBeUndefined()
  mock({
    code: 200,
    program: {
      id: 42,
      radio: { id: 85 },
      mainSong: { id: 5 },
      name: 'Episode',
      duration: 2200,
      listenerCount: 6
    }
  })
  const [t] = await nc.program!('42', signal())
  expect(pageFor(t)).toBe(programLink(target))
  expect(publicInfo(t)).toMatchObject({ programId: '42', duration: 2.2, listenerCount: 6 })
  expect(t.remote).toMatchObject({ id: '5', releaseId: 85 })
  expect(t.remote?.playCount).toBeUndefined()
})
it('does not trust a voice URL outside the music CDN', async () => {
  const get = mock({ code: 200, data: { lyricUrl: 'https://c.music.126.net.example.org/a' } })
  const t = nc.decode!({ result: { songs: [song] } })[0]
  t.remote!.programId = 42
  await expect(nc.lyrics!(t, signal())).rejects.toThrow('host')
  expect(get).toHaveBeenCalledOnce()
})
it('retains sentences when syllables are invalid and refuses unrelated or out-of-range timing', async () => {
  const v = {
    duration: 4000,
    sents: [
      { beg: 100, end: 320, name: 'Hi', sylls: [{ beg: 0, end: 5, name: 'Hi' }] },
      {
        beg: 400,
        end: 600,
        name: 'OK',
        sylls: [
          { beg: 400, end: 500, name: 'O' },
          { beg: 500, end: 600, name: 'K' }
        ]
      },
      { beg: 5000, end: 7000, name: 'No' }
    ]
  }
  const r = await transcript(v, 4)
  expect(r?.sourceText).toBe('[100,220](100,220,0)Hi\n[400,200](400,100,0)O(500,100,0)K')
  expect(() => transcript(v, 90)).toThrow('duration')
})
it.each([301, 403, 412, 429, -352])('never retries a business error %s on another route', async (code) => {
  const fetcher = mock({ code }, { code }, { code }, { code })
  await expect(ncSearch('sample', 1006, 1, signal())).rejects.toThrow()
  await expect(songVideos('NC', '1', 1, signal())).rejects.toThrow()
  await expect(nc.lyrics!(nc.decode!({ result: { songs: [song] } })[0], signal())).rejects.toThrow()
  await expect(discover('trends', '', 1, signal(), 'NC')).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(4)
})
it('preserves empty search, unavailable lyrics and caller cancellation', async () => {
  const get = mock({ code: 200, result: { songs: [] } }, { code: 200, nolyric: true })
  expect(await ncSearch('empty', 1006, 1, signal())).toEqual({ songs: [] })
  expect(await nc.lyrics!(nc.decode!({ result: { songs: [song] } })[0], signal())).toBeUndefined()
  await expect(ncSearch('empty', 1, 1, AbortSignal.abort())).rejects.toThrow()
  expect(get).toHaveBeenCalledTimes(2)
})
it('aligns 20-row lyric batches into consecutive 30-row pages', async () => {
  const batch = (start: number) => ({
    code: 200,
    data: {
      totalCount: 60,
      more: false,
      resources: Array.from({ length: 20 }, (_, i) => ({
        song: { id: i + start, name: 'song' },
        matchedLyric: 'line'
      }))
    }
  })
  mock(batch(1), batch(21), batch(21), batch(41))
  const a = await ncLyricPage('line', 1, signal()),
    b = await ncLyricPage('line', 2, signal())
  expect([...a.songs, ...b.songs].map((t) => t.id)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1))
})
it('isolates thread cursors and validates parent IDs even when ownerComment disappears', async () => {
  const reply = (id: number, parent = 51) => ({
    commentId: id,
    parentCommentId: parent,
    content: 'line',
    beReplied: [
      { beRepliedCommentId: parent, content: 'parent' },
      { beRepliedCommentId: 42, content: 'other quote' }
    ],
    user: { nickname: 'host' }
  })
  const fetcher = mock(
    { code: 200, data: { comments: [reply(1), reply(2, 52), reply(1)], time: 77, hasMore: true } },
    { code: 200, data: { ownerComment: { commentId: 66 }, comments: [] } }
  )
  const r = await comments('NC', 'hot.song.1.floor.51.77', 2, signal())
  expect(r.threads?.map((t) => t.id)).toEqual(['1'])
  expect(r.threads?.[0].replies.map((t) => t.text)).toEqual(['other quote'])
  expect(r.more).toBe(false)
  await expect(comments('NC', 'hot.song.1.floor.51', 1, signal())).rejects.toThrow('mismatch')
  await expect(comments('NC', 'hot.song.1.floor.51.77', 1, signal())).rejects.toThrow('cursor')
  expect(fetcher).toHaveBeenCalledTimes(2)
})
it('keeps version, recording, programme and video IDs separate', async () => {
  const t = nc.decode!({ result: { songs: [song] } })[0]
  mock(
    { code: 200, data: {} },
    { code: 200, data: {} },
    { code: 200, data: { songId: 2, sq: { sr: 44100 } } },
    { code: 200, data: { count: 8 } },
    { code: 200, data: { originSong: { id: 2 }, rcmd: detail } },
    { code: 200, data: {} }
  )
  const { info, other } = await neteaseDetails(t, signal())
  expect(info.hearts).toBe(8)
  expect(info.levels).toBeUndefined()
  expect(other).toBeUndefined()
  expect(t.remote?.id).toBe('1')
  t.remote!.programId = 55
  mock({ code: 200, program: { id: 55, mainSong: { id: 3 } } })
  await expect(neteaseDetails(t, signal())).rejects.toThrow('mismatch')
})
