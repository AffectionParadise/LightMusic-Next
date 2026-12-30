import { afterEach, expect, it, vi } from 'vitest'
import { playlistInput, playlistLink } from '../../src/shared/playlist'
import { discover } from '../../src/services/catalogue/discover'
import { comments } from '../../src/services/catalogue/comments'
import { sheets } from '../../src/services/catalogue/sheets'
import { remoteTrack } from '../../src/services/media/remote'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
import { enrich, numeric, tiers } from '../../src/services/sources/kg/records'
import { lyrics } from '../../src/services/sources/kg/lyrics'
import { search } from '../../src/services/sources/kg/search'
import { downloadTiers } from '../../src/services/sources/kg/availability'
import { publicInfo } from '../../src/main/library/library'
import { relatedTerm, songVideoTerm } from '../../src/shared/related'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
afterEach(() => vi.unstubAllGlobals())
const sig = () => AbortSignal.timeout(4000)
const hash = 'a'.repeat(32),
  other = 'b'.repeat(32)
function song(id = '42') {
  const t = remoteTrack('KG', id, '星光', '歌手', '', 240)[0]
  Object.assign(t.remote!, { hash, kgMixId: id, releaseId: '7' })
  return t
}
function detail(id: number) {
  return {
    __status: 1,
    base: { album_audio_id: id, album_id: 7, is_publish: 1 },
    album_info: { album_name: '唱片' + id, album_id: 7 },
    audio_info: { timelength: 240500, hash, hash_high: other },
    authors: [{ base: { author_name: '甲', author_id: 5 } }, { base: { author_name: '乙', author_id: 6 } }]
  }
}
const globalId = 'collection_3_1863870844_4_0'
const header = {
  global_collection_id: globalId,
  status: 1,
  is_pri: 0,
  is_drop: 0,
  is_publish: 1,
  list_ver: 55,
  count: 33,
  name: '歌单'
}
it('parses a single global collection on the exact activity route', () => {
  const link =
    'https://activity.kugou.com/share/v-a00a45b0/index.html?specialid=0&global_specialid=' + globalId
  expect(playlistInput(link, 'NC')).toEqual({ source: 'KG', id: globalId })
  expect(playlistLink('KG', globalId)).toBe(link)
  expect(playlistInput(link + '&global_specialid=' + globalId, 'KG')).toBeUndefined()
  expect(playlistInput(link.replace('.com/', '.com.invalid/'), 'KG')).toBeUndefined()
  expect(playlistInput(link.replace('index.html', 'redirect'), 'KG')).toBeUndefined()
  expect(numeric('9007199254740993')).toBe('')
  expect(tiers({ hash_high: other, hash_super: hash }).hrHash).toBe(other)
  expect(tiers({ hash_high: '0'.repeat(32), hash_super: hash }).hrHash).toBe('')
})

it('keeps repeated mix IDs in order and refuses conflicting or unpublished details', async () => {
  const tracks = ['2', '1', '2', '3', '4', '5', '6', '7'].map(song)
  tracks[6].album = '本地标题'
  const rows = [detail(1), detail(2), detail(3), detail(4), detail(5), detail(6), detail(7)]
  rows[2].audio_info.hash = other
  rows[3].base.album_id = 10
  rows[4].audio_info.timelength = 8000
  rows[6].__status = 0
  const fetch = vi.fn(async (_: string, options: RequestInit) => {
    expect(JSON.parse(String(options.body)).data.map((t: { entity_id: number }) => t.entity_id)).toEqual([
      2, 1, 3, 4, 5, 6, 7
    ])
    return Response.json({ status: 1, data: rows })
  })
  vi.stubGlobal('fetch', fetch)
  await enrich(tracks, sig())
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(tracks.map((t) => t.album)).toEqual(['唱片2', '唱片1', '唱片2', '', '', '', '本地标题', ''])
  expect(tracks[0].remote).toMatchObject({
    hrHash: other,
    credits: [
      { id: '5', name: '甲' },
      { id: '6', name: '乙' }
    ]
  })
  expect(tracks.slice(3).every((t) => !t.remote?.hrHash)).toBe(true)
})
it('repairs hash-only rows without turning an audio ID into a mix, including comments and videos', async () => {
  const t = song()
  delete t.remote!.kgMixId
  t.duration = 0
  const paths: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    paths.push(new URL(url).pathname)
    return Response.json({
      status: 1,
      data: [{ hash, timelength: 240400, hash_high: other, album_name: '忽略' }]
    })
  })
  await enrich([t], sig())
  expect(paths).toEqual(['/v1/audio/audio'])
  expect(t).toMatchObject({ duration: 240.4, album: '', remote: { hrHash: other } })
  const row = publicInfo(t)
  expect(row.commentId).toBe(hash)
  expect(songVideoTerm(row)).toBe('')
  expect(relatedTerm(row)).toBe('')
  expect(relatedTerm(publicInfo(song()))).toBe('song.42')
})
it('相似歌手直达入口只请求有效编号，排除当前歌手且不继续翻页', async () => {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(new URL(url).pathname).toBe('/v1/author/similar')
    expect(JSON.parse(String(init.body)).data).toEqual([{ author_id: '42' }])
    return Response.json({ status: 1, data: { list: [[
      { author_id: 42, author_name: '当前歌手' },
      { author_id: 43, author_name: '相似歌手' }
    ]] } })
  })
  vi.stubGlobal('fetch', fetch)
  await expect(discover('related', 'artist.42x', 1, sig(), 'KG')).rejects.toThrow('id')
  expect(fetch).not.toHaveBeenCalled()
  const result = await discover('related', 'artist.42', 1, sig(), 'KG')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(result.more).toBe(false)
  expect(result.items.map((item) => item.id)).toEqual(['43'])
})
it('keeps shielded positions in pagination and never emits empty tracks', async () => {
  const entry = {
    mixsongid: 42,
    name: '歌手 - 星光',
    hash,
    timelen: 240000,
    singerinfo: [{ singerid: 1, singername: '歌手' }],
    albuminfo: { id: 7, name: '唱片' },
    cover: 'https://imge.kugou.com/image.jpg'
  }
  const offsets: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url)
    if (u.pathname.endsWith('get_list_info')) return Response.json({ status: 1, data: [header] })
    offsets.push(String(u.searchParams.get('begin_idx')))
    return Response.json({
      status: 1,
      data: {
        count: 33,
        begin_idx: 30,
        songs: [
          { sort: 30, ...entry },
          { sort: 31, shield: 1 },
          { sort: 32, ...entry }
        ]
      }
    })
  })
  const d = await discover('playlistId', globalId, 2, sig(), 'KG')
  expect(offsets).toEqual(['30'])
  expect(d).toMatchObject({ total: 33, more: false, kg: { unavailable: 1, unavailablePositions: [32] } })
  expect(d.songs.map((t) => t.title)).toEqual(['星光', '星光'])
})
it('repairs only a missing hash for a published matching mix, album and duration', async () => {
  const entry = { name: '星光', timelen: 240000, albuminfo: { id: 7 } }
  const requested: number[] = []
  vi.stubGlobal('fetch', async (raw: string, init: RequestInit) => {
    const u = new URL(raw)
    if (u.pathname.endsWith('get_list_info')) return Response.json({ status: 1, data: [header] })
    if (u.pathname.endsWith('/kmr/v2/audio')) {
      requested.push(
        ...JSON.parse(String(init.body)).data.map((row: { entity_id: number }) => row.entity_id)
      )
      return Response.json({ status: 1, data: [detail(1), detail(2), detail(3)] })
    }
    return Response.json({
      status: 1,
      data: {
        count: 33,
        begin_idx: 30,
        songs: [
          { ...entry, mixsongid: 1 },
          { ...entry, mixsongid: 2, shield: 1 },
          { ...entry, mixsongid: 3, timelen: 45000 }
        ]
      }
    })
  })
  const d = await discover('playlistId', globalId, 2, sig(), 'KG')
  expect(requested).toEqual([1, 3])
  expect(d.songs.map((t) => t.remote?.hash)).toEqual([hash])
  expect(d.kg?.unavailablePositions).toEqual([32, 33])
})
it.each([{ is_pri: 1 }, { is_publish: 0 }, { is_drop: 1 }, { global_collection_id: globalId + '2' }])(
  'stops at a refused or mismatched public list %o',
  async (diff) => {
    const fetch = vi.fn(async () => Response.json({ status: 1, data: [{ ...header, ...diff }] }))
    vi.stubGlobal('fetch', fetch)
    await expect(discover('playlistId', globalId, 1, sig(), 'KG')).rejects.toThrow(/restricted|schema id/)
    expect(fetch).toHaveBeenCalledTimes(1)
  }
)
const playlistCode = 'ca53b96fe5a1d9c22d71c8f522ef7c4f'
const reply = { id: 31, special_child_id: globalId, code: playlistCode, user_name: 'Reader', content: 'Text' }
const publicPage = { status: 1, childrenid: globalId, count: 215, list: [reply], weightList: [reply] }
it.each(['new', 'hot'])('reads %s comments from the full global pool even when a numeric ID exists', async order => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: [{ ...header, specialid: 55 }] }))
    .mockResolvedValueOnce(Response.json(publicPage))
  vi.stubGlobal('fetch', fetch)
  const page = await comments('KG', order + '.playlist.' + globalId, 1, sig())
  expect(page.total).toBe(order === 'new' ? 215 : 1)
  expect(page.threads?.[0].text).toBe('Text')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get('childrenid')).toBe(globalId)
})
it('binds a numeric directory entry to the same verified public comment pool', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: { specialid: 55, global_specialid: globalId } }))
    .mockResolvedValueOnce(Response.json({ status: 1, data: [{ ...header, specialid: 55 }] }))
    .mockResolvedValueOnce(Response.json(publicPage))
  vi.stubGlobal('fetch', fetch)
  expect((await comments('KG', 'new.playlist.55', 1, sig())).total).toBe(215)
  expect(new URL(fetch.mock.calls[2][0]).searchParams.get('childrenid')).toBe(globalId)
})
it('rejects mismatched numeric to global mapping before loading any comments', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: { specialid: 55, global_specialid: globalId } }))
    .mockResolvedValueOnce(Response.json({ status: 1, data: [{ ...header, specialid: 122 }] }))
  vi.stubGlobal('fetch', fetch)
  await expect(comments('KG', 'new.playlist.55', 1, sig())).rejects.toThrow('schema id')
  expect(fetch).toHaveBeenCalledTimes(2)
})
it.each([
  { childrenid: null }, { childrenid: 55 }, { list: [reply, { ...reply, special_child_id: 55 }] },
  { weightList: [{ ...reply, code: 'wrong' }] }, { error_code: 20028, err_code: 0, count: 0 }
])('never displays a count from an unbound or refused global pool %j', async invalid => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: [header] }))
    .mockResolvedValueOnce(Response.json({ ...publicPage, ...invalid }))
  vi.stubGlobal('fetch', fetch)
  await expect(comments('KG', 'new.playlist.' + globalId, 1, sig())).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(2)
})
it.each([{ is_pri: 1 }, { is_drop: null }, { is_publish: 0 }, { global_collection_id: globalId + '2' }])(
  'checks publication and identity before touching a global comment pool %j', async invalid => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ status: 1, data: [{ ...header, ...invalid }] }))
    vi.stubGlobal('fetch', fetch)
    await expect(comments('KG', 'new.playlist.' + globalId, 1, sig())).rejects.toThrow()
    expect(fetch).toHaveBeenCalledOnce()
  }
)
const legacyId = 'collection_3_27'
const legacyHeader = { ...header, global_collection_id: legacyId }
it('checks the numeric playlist points back to the same global list before requesting comments', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: [{ ...legacyHeader, specialid: 55 }] }))
    .mockResolvedValueOnce(
      Response.json({ status: 1, data: { specialid: 55, global_specialid: legacyId + '2' } })
    )
  vi.stubGlobal('fetch', fetch)
  await expect(comments('KG', 'new.playlist.' + legacyId, 1, sig())).rejects.toThrow('schema id')
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('uses the public v5 mapping only after verifying both directions of the playlist identity', async () => {
  const data = { specialid: 55, global_specialid: legacyId }
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: [legacyHeader] }))
    .mockResolvedValueOnce(Response.json({ status: 1, data }))
    .mockResolvedValueOnce(Response.json({ status: 1, data }))
    .mockResolvedValueOnce(Response.json({ status: 1, count: 17, list: [] }))
  vi.stubGlobal('fetch', fetch)
  expect((await comments('KG', 'new.playlist.' + legacyId, 1, sig())).total).toBe(17)
  const urls = fetch.mock.calls.map(([url]) => new URL(url))
  expect(urls[1].searchParams.get('global_specialid')).toBe(legacyId)
  expect(urls[2].searchParams.get('specialid')).toBe('55')
  expect(urls[3].searchParams.get('childrenid')).toBe('55')
})
it.each(['new', 'hot'])('does not report a zero or use the owner list ID for an unmapped %s playlist', async order => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: [{ ...legacyHeader, listid: 23 }] }))
    .mockResolvedValueOnce(Response.json({ status: 0, data: {} }))
  vi.stubGlobal('fetch', fetch)
  const result = await comments('KG', order + '.playlist.' + legacyId, 1, sig())
  expect(result).toMatchObject({ more: false, commentUnavailable: 'missingPlaylistId' })
  expect(result.total).toBeUndefined()
  expect(fetch).toHaveBeenCalledTimes(2)
})
it.each([{ status: 0, errcode: 20028 }, { status: null }, { status: 1, errcode: 34139 }])(
  'does not convert a refused or malformed lookup to an absent ID %j', async response => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ status: 1, data: [legacyHeader] }))
      .mockResolvedValueOnce(Response.json(response))
    vi.stubGlobal('fetch', fetch)
    await expect(comments('KG', 'new.playlist.' + legacyId, 1, sig())).rejects.toThrow('schema')
    expect(fetch).toHaveBeenCalledTimes(2)
  }
)
it('rejects a different v5 playlist before fetching comments', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: [legacyHeader] }))
    .mockResolvedValueOnce(Response.json({ status: 1, data: { specialid: 55, global_specialid: legacyId + '2' } }))
  vi.stubGlobal('fetch', fetch)
  await expect(comments('KG', 'new.playlist.' + legacyId, 1, sig())).rejects.toThrow('schema id')
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('does not downgrade to an older album after a release mismatch', async () => {
  const fetch = vi.fn(async () => Response.json({ status: 1, data: { album_info: { album_id: 8 } } }))
  vi.stubGlobal('fetch', fetch)
  await expect(discover('albumId', '7', 1, sig(), 'KG')).rejects.toThrow('schema id')
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('uses modern search on a first-page miss, never after an access denial or a terminal page', async () => {
  const call = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { lists: [] } }))
    .mockResolvedValueOnce(
      Response.json({
        status: 1,
        data: {
          lists: [{ ID: '42', MixSongID: '42', SongName: '星光', SingerName: '歌手', FileHash: hash }]
        }
      })
    )
    .mockResolvedValueOnce(Response.json({ data: { lists: [] } }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', call)
  expect((await search('星光', 1, sig()))[0].remote?.kgMixId).toBe('42')
  expect(new URL(call.mock.calls[1][0]).pathname).toBe('/v2/search/song')
  expect(await search('星光', 2, sig())).toEqual([])
  await expect(search('星光', 1, sig())).rejects.toThrow()
  expect(call).toHaveBeenCalledTimes(4)
})
it('skips malformed and mismatched lyrics, then retries the next timed version', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url)
    if (u.pathname === '/search')
      return Response.json({
        candidates: [
          {},
          { id: 1, accesskey: 'a', duration: 30000 },
          { id: 2, accesskey: 'b', song: '星光', duration: 240000 },
          { id: 3, accesskey: 'c' }
        ]
      })
    const id = u.searchParams.get('id')
    calls.push(id + '-' + u.searchParams.get('fmt'))
    return Response.json({ content: id === '3' ? Buffer.from('[00:01.00]歌词').toString('base64') : '' })
  })
  expect((await lyrics(song(), sig()))?.lyric).toContain('歌词')
  expect(calls).toEqual(['2-krc', '2-lrc', '3-krc'])
})
it('preserves nested likes and binds a floor to the child and top comment IDs', async () => {
  const reply = {
    id: 23,
    tid: 7,
    special_child_id: 8,
    content: '评论',
    user_name: '乙',
    like: { likenum: 3 }
  }
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        status: 1,
        list: [
          { id: 7, special_id: 9, special_child_id: 8, reply_num: 9, content: '主楼', replys: [reply] }
        ]
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        status: 1,
        err_code: 0,
        hot_word_list: [{ content: '词' }],
        classify_list: [{ label: '分类' }]
      })
    )
    .mockResolvedValueOnce(
      Response.json({ status: 1, tid: 7, childrenid: 8, list: [reply, { ...reply, tid: 100 }] })
    )
    .mockResolvedValueOnce(Response.json({ status: 1, err_code: 60102, list: [] }))
  vi.stubGlobal('fetch', f)
  const d = await comments('KG', 'hot.song.42~' + hash, 1, sig())
  expect(d.threads?.[0].replies[0]).toMatchObject({ author: '乙', likes: 3 })
  expect(d.topics).toEqual(['词'])
  const term = d.threads![0].floor!.term
  expect(term).toBe('floor.8.7.42')
  expect((await comments('KG', term, 1, sig())).threads).toHaveLength(1)
  await expect(comments('KG', term, 2, sig())).rejects.toThrow('schema 60102')
})
it('accepts only a public sheet for the current mix and never exports file details', async () => {
  const row = {
    mixsongid: '42',
    opern_id: '42_1_2',
    opern_name: '曲谱',
    can_play: 1,
    privacy: 1,
    status: 1,
    opern_file: 'private'
  }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      status: 1,
      data: {
        mixsongid: 42,
        list: [
          row,
          { ...row, privacy: 0, opern_id: '42_1_3' },
          { ...row, mixsongid: 13, opern_id: '13_1_4' }
        ]
      }
    })
  )
  const data = await sheets(song())
  expect(data.rows).toHaveLength(1)
  expect(data.images).toEqual([])
  expect(JSON.stringify(data)).not.toContain('private')
  await expect(sheets(song(), row.opern_id)).rejects.toThrow()
})
it('binds public clips to the song, instrument and level without exposing file addresses', async () => {
  const t = song()
  const clip = 'https://opern.kugou.com/v1/qupu/musicxml_clip?filename=public_sample&instruments='
  const valid =
    '<score-partwise><part-list><score-part id="P1"><part-name>G</part-name></score-part></part-list><part id="P1"><measure><note><rest/></note></measure></part></score-partwise>'
  let xml =
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">' +
    valid
  let hits = 0
  vi.stubGlobal('fetch', async (raw: string, init: RequestInit) => {
    const url = new URL(raw)
    if (url.hostname === 'opern.kugou.com') {
      expect(init).toMatchObject({ credentials: 'omit', redirect: 'error' })
      expect(raw).toBe(clip + '3')
      hits++
      return new Response(xml, { headers: { 'Content-Type': 'application/octet-stream' } })
    }
    const instruments = Number(url.searchParams.get('instruments'))
    const row = {
      instruments,
      mixsongid: 42,
      opern_id: '42_5_0',
      opern_name: 'G',
      status: 1,
      can_play: 1,
      privacy: 1,
      use_level: 2,
      opern_level_file_encrypt: 'private',
      basis_chord: ['F:maj', 'F:maj', '<script>', 'https://bad'],
      forward_chord: ['G7'],
      pre_download_file: {
        0: { clip_url: clip + instruments, url: 'private' },
        1: { clip_url: clip.replace('.com/', '.com.example/') + instruments },
        2: { clip_url: clip + instruments }
      }
    }
    return Response.json({
      status: 1,
      data: {
        mixsongid: 42,
        list:
          instruments < 3
            ? []
            : [
                row,
                { ...row, opern_id: '42_5_1', instruments: 1 },
                {
                  ...row,
                  opern_id: '42_5_2',
                  pre_download_file: { 0: { url: clip + instruments }, 1: { clip_url: clip + '1' } }
                },
                { ...row, opern_id: '42_5_3', can_play: 0 }
              ]
      }
    })
  })
  const result = await sheets(t)
  expect(result.rows.map((r) => [r.instrument, r.catalogueOnly])).toEqual([
    [3, false],
    [3, true],
    [4, false],
    [4, true]
  ])
  expect(JSON.stringify(result)).not.toMatch(/private|filename|public_sample|https:/)
  const { id, levels } = result.rows[0]
  expect(result.rows[0].chordSets).toEqual({ basic: ['F:maj'], advanced: ['G7'] })
  expect(levels?.map((l) => l.level)).toEqual([0, 2])
  expect(id).toBe(levels?.[1].id)
  await expect(sheets(song(), id)).rejects.toThrow('Unknown sheet')
  await expect(sheets(t, '123')).rejects.toThrow('Unknown sheet')
  expect(hits).toBe(0)
  expect((await sheets(t, id)).musicXml).toBe(valid)
  for (const bad of [
    '<html>login</html>',
    '<!DOCTYPE score-partwise [<!ENTITY a "x">]>' + valid,
    '<?xml-stylesheet href="bad"?>' + valid,
    valid.replace('<rest/>', '<image src="bad"/>'),
    valid.replace('<rest/>', '<rest onclick="bad"/>'),
    valid.replace('<rest/>', '<script/>'),
    valid.replace('<rest/>', '<foo>'.repeat(70)),
    valid.replace('<note>', '<note></note>'),
    'x'.repeat(2 * 1024 * 1024 + 1)
  ]) {
    xml = bad
    await expect(sheets(t, id)).rejects.toThrow()
  }
  await sheets(t)
  await expect(sheets(t, id)).rejects.toThrow('Unknown sheet')
})

it('preserves chart positions after unpublished or mismatched releases and checks the chart id', async () => {
  let chart = 195303
  const entry = (id: number, published = 1) => ({
    album_audio_id: id,
    song: { ...detail(id), base: { ...detail(id).base, is_publish: published, songname: '歌' + id } }
  })
  vi.stubGlobal('fetch', async () =>
    Response.json({
      status: 1,
      data: {
        rank_info: { rank_id: chart },
        total: 34,
        songlist: [entry(1), entry(2, 0), { ...entry(3), album_audio_id: 30 }, entry(4)]
      }
    })
  )
  const d = await discover('rankId', '195303', 2, sig(), 'KG')
  expect(d.songs.map((t) => d.chart?.[t.id]?.rank)).toEqual([31, 34])
  expect(d.kg?.unavailablePositions).toEqual([32, 33])
  expect(d.more).toBe(false)
  chart = 8
  await expect(discover('rankId', '195303', 2, sig(), 'KG')).rejects.toThrow('schema id')
})

it('keeps the AI chart in rank order and rejects conflicting audio hashes and IDs', async () => {
  const entry = (rank: number, id: number) => ({
    rank,
    mixsongid: id,
    kmrInfo: { album_audio_id: id, hash }
  })
  const list = [entry(1, 3), entry(2, 2), entry(3, 1), { ...entry(4, 4), mixsongid: 40 }]
  const state = { homeData: { data: { rank_id: 3, rankData: { list } } } }
  vi.stubGlobal('fetch', async (raw: string) => {
    if (new URL(raw).hostname === 'm.kugou.com')
      return new Response(
        '<script type="application/json" id="__NEXT_DATA__">' +
          JSON.stringify({ props: { pageProps: { state } } }) +
          '</script>'
      )
    return Response.json({
      status: 1,
      data: [1, 2, 3, 4].map((id) => ({
        ...detail(id),
        base: { ...detail(id).base, songname: '歌' + id },
        audio_info: { hash: id === 2 ? other : hash, timelength: 5000 }
      }))
    })
  })
  const d = await discover('rankId', '82754', 1, sig(), 'KG')
  expect(d.songs.map((t) => [t.remote?.id, d.chart?.[t.id]?.rank])).toEqual([
    ['3', 1],
    ['1', 3]
  ])
  expect(d.more).toBe(false)
  expect(d.kg).toMatchObject({ special: 'ai', partial: true, unavailablePositions: [2, 4] })
  state.homeData.data.rank_id = 1
  await expect(discover('rankId', '82754', 1, sig(), 'KG')).rejects.toThrow('schema id')
})
it('requires a published Wave issue and preserves source ranks across conflicting identities', async () => {
  const fetch = vi.fn(async (raw: string) => {
    const url = new URL(raw)
    if (url.pathname.endsWith('/all/charts'))
      return Response.json({
        code: 0,
        data: [
          { chartId: 5, title: '五月' },
          { chartId: 6, title: '六月', isCurrent: true }
        ]
      })
    if (url.pathname.endsWith('/range/list'))
      return Response.json({
        code: 0,
        data: {
          totalCount: 4,
          content: [
            { rank: 1, kugouSongId: 3 },
            { rank: 2, kugouSongId: 3 },
            { rank: 3, kugouSongId: 7 },
            { rank: 4, kugouSongId: 2 }
          ]
        }
      })
    return Response.json({
      status: 1,
      data: [2, 3, 7, 7, 19].map((id) => ({
        ...detail(id),
        base: { ...detail(id).base, songname: '歌' + id }
      }))
    })
  })
  vi.stubGlobal('fetch', fetch)
  const d = await discover('kgChartsId', 'wave', 1, sig(), 'KG')
  expect(d.songs.map((t) => [t.remote?.kgMixId, d.chart?.[t.id]?.rank])).toEqual([
    ['3', 1],
    ['2', 4]
  ])
  expect(d.kg).toMatchObject({ chartIssue: 'wave_6', issue: '六月', unavailablePositions: [2, 3] })
  await expect(discover('kgChartsId', 'wave_9', 1, sig(), 'KG')).rejects.toThrow('schema id')
  expect(fetch.mock.calls.filter(([url]) => new URL(url).pathname.endsWith('/range/list'))).toHaveLength(1)
})
it('rejects a score collection outside the selected shelf before looking up any recordings', async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      status: 1,
      data: {
        good_selection: {
          list: [
            { collection_id: 23, title: '精选', song_list: [{ song_name: '曲目', album_audio_id: 8 }] }
          ]
        }
      }
    })
  )
  vi.stubGlobal('fetch', fetch)
  await expect(discover('kgSheetsId', 'pick_2_7', 1, sig(), 'KG')).rejects.toThrow('schema id')
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('accepts only the expected album sales callback and never evaluates it', async () => {
  let body = 'albumRankingCrossDomainOneDay({"status":1,"list":[{"albumid":12,"albumname":"唱片"}]})'
  vi.stubGlobal('fetch', async () => new Response(body))
  const d = await discover('rankId', '67149', 1, sig(), 'KG')
  expect(d.items[0]).toMatchObject({ id: '12', kind: 'album', source: 'KG' })
  expect(d.songs).toEqual([])
  await expect(discover('kgChartsId', 'salesAll', 1, sig(), 'KG')).rejects.toThrow('schema')
  body += ';untrusted()'
  await expect(discover('rankId', '67149', 1, sig(), 'KG')).rejects.toThrow()
})
it.each([
  { status: 0 },
  { trialInfo: { end: 20 } },
  { freeTrialInfo: { start: 0 } },
  { hash: other },
  { is_trial: 1 },
  { timeLength: 30 }
])('rejects suspect tracker arrays for both purposes %o', async (diff) => {
  const f = vi.fn(async () =>
    Response.json({
      status: 1,
      priv_status: 1,
      timeLength: 240,
      hash,
      url: ['https://cdn.kugou.com/test.mp3'],
      ...diff
    })
  )
  vi.stubGlobal('fetch', f)
  for (const purpose of ['play', 'download'] as const)
    await expect(resolveMedia(song(), sig(), 128000, purpose)).rejects.toBeInstanceOf(NotAvailable)
  expect(f).toHaveBeenCalledTimes(2)
})
it.each([128000, 320000, 999000] as const)(
  'distinguishes a purchase-only KG download from a playback refusal at %i',
  async (quality) => {
    const f = vi.fn(async () => Response.json({ status: 2, priv_status: 0, fail_process: ['buy'] }))
    vi.stubGlobal('fetch', f)
    await expect(resolveMedia(song(), sig(), quality, 'download')).rejects.toMatchObject({
      detail: 'audio-download'
    })
    await expect(resolveMedia(song(), sig(), quality, 'play')).rejects.toMatchObject({
      detail: 'unavailable'
    })
    expect(f).toHaveBeenCalledTimes(2)
  }
)
it.each([
  { fail_process: [1, 2] },
  { fail_process: ['buy', 'unknown'] },
  { trial_url: 'https://cdn.kugou.com/trial.mp3' },
  { is_trial: 1 },
  { isDrm: 1 },
  { needLogin: 1 },
  { priv_status: 1 },
  { error_code: 403 },
  { errcode: '0', err_code: 429 },
  { pay_type: 1 },
  { hash: other },
  { url: ['https://cdn.kugou.com/test.mp3'] }
])('keeps a KG refusal terminal for ambiguous or restricted replies %o', async (diff) => {
  const f = vi.fn(async () => Response.json({ status: 2, priv_status: 0, fail_process: ['buy'], ...diff }))
  vi.stubGlobal('fetch', f)
  await expect(resolveMedia(song(), sig(), 128000, 'download')).rejects.toMatchObject({
    detail: 'trial_url' in diff || 'is_trial' in diff ? 'preview' : 'unavailable'
  })
  expect(f).toHaveBeenCalledTimes(1)
})
it('rejects the all-zero placeholder hash before requesting any media', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  const t = song()
  t.remote!.hash = '0'.repeat(32)
  await expect(resolveMedia(t, sig(), 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(f).not.toHaveBeenCalled()
})
it('sends verified release IDs and keeps listening and downloading separate', async () => {
  const url = 'https://cdn.kugou.com/test.mp3',
    queries: URLSearchParams[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    queries.push(new URL(input).searchParams)
    return Response.json({ status: 1, priv_status: 1, timeLength: 240, hash, can_download: 0, url: [url] })
  })
  expect(await resolveMedia(song(), sig(), 128000, 'play')).toBe(url)
  expect(queries[0].get('album_audio_id')).toBe('42')
  expect(queries[0].get('album_id')).toBe('7')
  await expect(resolveMedia(song(), sig(), 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(queries.map((q) => q.get('behavior'))).toEqual(['play', 'download'])
})
it('keeps the download intent across tier negotiation and never consults playInfo for an empty download', async () => {
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    requests.push(u.pathname + ':' + u.searchParams.get('behavior') + ':' + u.searchParams.get('quality'))
    return Response.json(
      requests.length === 1
        ? { status: 2, priv_status: 0, fail_process: ['pkg'] }
        : { status: 1, priv_status: 1, hash, timeLength: 240, url: [] }
    )
  })
  await expect(resolveMedia(song(), sig(), 320000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(requests).toEqual(['/v5/url:download:320', '/v5/url:download:128'])
})
it('exposes only published download tiers of the same mix, album and original hash', async () => {
  const row = {
    album_audio_id: 42,
    album_id: '7',
    hash,
    level: 2,
    _errno: 0,
    is_publish: 1,
    status: 1,
    pay_type: 0,
    info: { filesize: 64000 }
  }
  vi.stubGlobal('fetch', async (_input: string, init: RequestInit) => {
    expect(JSON.parse(String(init.body)).behavior).toBe('download')
    return Response.json({
      status: 1,
      data: [
        {
          ...row,
          relate_goods: [
            { ...row, hash: other, level: 4, pay_type: 3 },
            { ...row, hash: other, level: 5, album_audio_id: 44 },
            { ...row, hash: other, level: 6, status: 0 }
          ]
        }
      ]
    })
  })
  expect(await downloadTiers('42', '7', hash, sig())).toEqual(['128 kbps'])
  expect(await downloadTiers('42', '7', other, sig())).toBeUndefined()
})
it.each(['ok', 'mismatch', 'denied', 'size'] as const)(
  'verifies MV grants and exact rendition size (%s)',
  async (variant) => {
    const t = remoteTrack('KG', hash, '星光', '歌手', 'MV', 240, true)[0]
    const seen: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const u = new URL(input)
      seen.push(u.pathname)
      if (u.hostname === 'm.kugou.com')
        return Response.json({ mvdata: { sq: { hash: other, filesize: 8000 } } })
      if (u.pathname === '/v1/get_video_privilege') {
        expect(JSON.parse(String(init.body)).behavior).toBe('download')
        return Response.json({
          status: 1,
          data: [
            {
              id: 34,
              status: 1,
              hash: variant === 'mismatch' ? other : hash,
              pay_type: variant === 'denied' ? 3 : 0,
              _errno: 0
            }
          ]
        })
      }
      expect(u.searchParams.get('hash')).toBe(other)
      return Response.json({
        status: 1,
        data: {
          [other]: {
            filesize: variant === 'size' ? 7900 : 8000,
            downurl: 'https://cdn.kugou.com/track.mp4'
          }
        }
      })
    })
    const request = resolveMedia(t, sig(), 720, 'download')
    if (variant === 'ok') await expect(request).resolves.toBe('https://cdn.kugou.com/track.mp4')
    else await expect(request).rejects.toBeInstanceOf(NotAvailable)
    expect(seen.length).toBe(variant === 'denied' || variant === 'mismatch' ? 2 : 3)
  }
)
it.each(['ok', 'stale', 'unavailable', 'mobile'] as const)(
  'requires a public issue and a matching period on every row (%s)',
  async (variant) => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const u = new URL(input)
      calls.push(u.pathname)
      if (u.pathname.endsWith('/rank/info'))
        return Response.json({
          status: 1,
          data: {
            rankid: 8888,
            rank_cid: 12,
            is_publish: 1,
            is_limit_view_vol: variant === 'unavailable' ? 1 : 0
          }
        })
      if (u.pathname.endsWith('/rank/vol'))
        return Response.json({
          status: 1,
          data: { rank_cid: 13, info: [{ vols: [{ volid: 12, outer_text: '第 12 期' }] }] }
        })
      if (u.pathname.endsWith('/rank/song')) {
        expect(u.searchParams.get('rank_cid')).toBe('12')
        return Response.json({
          status: 1,
          data: {
            total: 1,
            info: [
              {
                rank_cid: 12,
                album_audio_id: 42,
                songname: '星光',
                hash,
                duration: 240,
                album_name: '星光',
                authors: [{ author_name: '甲', author_id: 7 }]
              }
            ]
          }
        })
      }
      if (u.pathname !== '/openapi/kmr/v2/rank/audio') return Response.json({ status: 1, data: [] })
      expect(new Headers(init.headers).get('kg-tid')).toBe('369')
      expect(JSON.parse(String(init.body))).toMatchObject({ rank_id: '8888', rank_cid: '12', page: 1 })
      if (variant === 'mobile') return new Response(null, { status: 502 })
      return Response.json({
        status: 1,
        data: {
          total: 1,
          songlist: [
            {
              rank_cid: variant === 'stale' ? 13 : 12,
              album_audio_id: 42,
              songname: '星光',
              audio_info: { duration_128: 240000, hash_128: hash }
            }
          ]
        }
      })
    })
    const p = discover('kgPeriodId', '8888_12', 1, sig(), 'KG')
    if (variant === 'ok' || variant === 'mobile') {
      const d = await p
      expect(d.kg?.issue).toBe('第 12 期')
      expect(d.songs[0].remote?.kgMixId).toBe('42')
      expect(d.more).toBe(false)
    } else await expect(p).rejects.toThrow(variant === 'stale' ? 'schema id' : 'restricted')
    expect(calls.includes('/api/v3/rank/song')).toBe(variant === 'mobile')
  }
)
it('joins score rows by mix ID and excludes private or mislabelled entries', async () => {
  const entry = (mixsongid: number, privacy = 1, instruments = 1) => ({
    mixsongid,
    list: [{ mixsongid, privacy, instruments, status: 1, can_play: 1 }]
  })
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('get_tags')) return Response.json({ status: 1, data: [] })
    if (u.pathname.endsWith('get_rank_opern'))
      return Response.json({
        status: 1,
        data: { list: [entry(2), entry(3, 0), entry(4, 1, 3), entry(1)], have_next_page: 0 }
      })
    return Response.json({
      status: 1,
      data: [1, 2, 3, 4].map((id) => ({
        ...detail(id),
        base: { ...detail(id).base, songname: '歌曲' + id }
      }))
    })
  })
  const d = await discover('kgSheetsId', 'rank_1_0', 1, sig(), 'KG')
  expect(d.songs.map((t) => t.remote?.id)).toEqual(['2', '1'])
  await expect(discover('kgSheetsId', 'rank_5_0', 1, sig(), 'KG')).rejects.toThrow('id')
})
it('passes cancellation through optional repairs without mutating data afterwards', async () => {
  const t = song(),
    abort = new AbortController()
  vi.stubGlobal('fetch', async () => {
    abort.abort()
    return Response.json({ status: 1, data: [detail(42)] })
  })
  await expect(enrich([t], abort.signal)).rejects.toThrow()
  expect(t.album).toBe('')
})
