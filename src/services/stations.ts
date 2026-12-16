import {
  asRows,
  get,
  tiles,
  tracks,
  metadata,
  seconds,
  type Row,
  type Context,
  type Results
} from './catalogue'
import { biliAudio } from './biliAudio'
import { recommendationParam } from '../shared/recommendations'
import { remoteTrack, rowsOf, obj, field, clean, credits } from './remote'
import type { Local } from '../shared/model'

export function miguTrack(entry: Row) {
  const t = { ...entry, ...obj(entry.songItem) }
  return metadata(
    remoteTrack(
      'MG',
      t.copyrightId,
      t.songName || t.txt,
      t.singers || t.singer || t.singerList || clean(t.txt2).replace(/\|/g, ' / '),
      t.album || t.txt3,
      seconds(t.length || t.duration)
    ),
    t.img || t.img2 || t.img1 || rowsOf(t.albumImgs)[0]?.img,
    {
      contentId: t.contentId,
      vip: t.vip,
      releaseId: t.albumId,
      credits: credits(t.singerList || t.singers, 'singerId'),
      mvId: t.mvId
    }
  )
}
// A small index of public programme pages. Never retain resolved media links or search text.
const directory = new Map<string, { until: number; data: Results }>()
const remember = (ctx: Context, data: Results) => {
  if (
    ![
      'singers',
      'artistId',
      'new',
      'hotSongs',
      'newAlbum',
      'recommended',
      'rankId',
      'playlistId',
      'albumId'
    ].includes(ctx.kind) ||
    (!data.items.length && !data.songs.length)
  )
    return
  const term = ctx.kind.endsWith('Id') || ctx.kind === 'singers' ? ctx.term : ''
  const key = [ctx.kind, term, ctx.page].join('/')
  directory.delete(key)
  if (directory.size >= 32) directory.delete(directory.keys().next().value!)
  directory.set(key, { until: Date.now() + 180000, data })
}
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim()
async function catalogueMatches(
  kind: string,
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const query = normalize(term)
  if (!query) return { items: [], songs: [] }
  const words = query.split(/\s+/)
  const matches = (s: string) => words.every((w) => normalize(s).includes(w))
  const load = async (kind: Context['kind'], term = '') => {
    const saved = directory.get([kind, term, 1].join('/'))
    if (saved && saved.until > Date.now()) return saved.data
    return migu({ source: 'MG', kind, term, page: 1, signal })
  }
  const pages = () => [...directory.values()].filter((p) => p.until > Date.now()).map((p) => p.data)
  if (kind === 'song' || kind === 'artist') {
    const cat = /^[\x20-\x7e]+$/.test(query) ? '欧美' : '华语'
    const lists = await Promise.allSettled([
      load('singers', cat + '男'),
      load('singers', cat + '女'),
      ...(kind === 'artist' ? [load('singers', cat + '组合')] : [load('hotSongs')])
    ])
    signal.throwIfAborted()
    if (kind === 'song') {
      const artists = lists
        .flatMap((r) => (r.status === 'fulfilled' ? r.value.items : []))
        .filter((t) => t.kind === 'artist')
      const named = artists.filter((t) => query.includes(normalize(t.name)))
      const featured = lists.flatMap((r) =>
        r.status === 'fulfilled' && r.value.items[0]?.kind === 'artist' ? r.value.items.slice(0, 1) : []
      )
      const chosen = (named.length ? named : featured).slice(0, 2)
      await Promise.allSettled(chosen.map((t) => load('artistId', t.id)))
    }
  } else await load(kind === 'album' ? 'newAlbum' : 'recommended')
  signal.throwIfAborted()
  const start = (page - 1) * 30
  if (kind === 'song') {
    const entries = pages()
      .flatMap((t) => t.songs)
      .filter((t) => matches([t.title, t.artist, t.album].join(' ')))
    const unique = [...new Map(entries.map((t) => [t.id, t])).values()].sort(
      (a, b) => Number(normalize(b.title) === query) - Number(normalize(a.title) === query)
    )
    return {
      items: [],
      songs: unique.slice(start, start + 30).map(markDirectory),
      total: unique.length,
      more: unique.length > start + 30
    }
  }
  const entries = pages()
    .flatMap((t) => t.items)
    .filter((t) => t.kind === kind && matches(t.name + ' ' + (t.by || '')))
  const unique = [...new Map(entries.map((t) => [t.id, t])).values()]
  return {
    items: unique.slice(start, start + 30).map((t) => ({ ...t, catalogueMatch: true })),
    songs: [],
    total: unique.length,
    more: unique.length > start + 30
  }
}
function markDirectory(t: Local): Local {
  return { ...t, remote: { ...t.remote, catalogueMatch: true } }
}
export async function publicMiguResults(
  kind: string,
  term: string,
  page: number,
  signal: AbortSignal,
  error: unknown
) {
  signal.throwIfAborted()
  if (!(error instanceof Error) || !/^HTTP 403$/.test(error.message)) throw error
  const result = await catalogueMatches(kind, term, page, signal).catch(() => undefined)
  signal.throwIfAborted()
  if (!result?.total) throw error
  return result
}
export async function migu(ctx: Context): Promise<Results> {
  try {
    const data = await miguPage(ctx)
    ctx.signal.throwIfAborted()
    remember(ctx, data)
    return data
  } catch (error) {
    if (!['artist', 'album', 'playlist'].includes(ctx.kind)) throw error
    return publicMiguResults(ctx.kind, ctx.term, ctx.page, ctx.signal, error)
  }
}
const albumArtists = new Map<string, string[]>()
function saveAlbumArtists(album: Row) {
  const id = clean(album.albumId)
  const singers = clean(album.singerId)
    .split('|')
    .filter((s) => /^[1-9]\d{0,22}$/.test(s))
    .slice(0, 2)
  if (!/^\d{1,23}$/.test(id) || !singers.length) return
  if (albumArtists.size >= 200) albumArtists.delete(albumArtists.keys().next().value!)
  albumArtists.set(id, singers)
}
async function indexedAlbum(term: string, signal: AbortSignal): Promise<Results> {
  const artists = albumArtists.get(term) || []
  const parts = await Promise.allSettled(
    artists.map((artist) => migu({ kind: 'artistId', page: 1, source: 'MG', term: artist, signal }))
  )
  signal.throwIfAborted()
  const rows = parts.flatMap((r) => (r.status === 'fulfilled' ? r.value.songs : []))
  const selected = rows.filter((t) => String(t.remote?.releaseId) === term)
  const songs = [...new Map(selected.map((t) => [t.id, markDirectory(t)])).values()]
  return { items: [], songs, more: false }
}
async function miguPage({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://app.c.nf.migu.cn/' + path, signal)
    if (String(r.code) !== '000000') throw Error('schema ' + r.code)
    return r
  }
  const slice = '&pageNo=' + page + '&pageSize=30'
  if (kind === 'singers') {
    const data = await req('pc/bmw/singer-index/list/v1.0?tab=' + recommendationParam('MG', kind, term))
    const artists = asRows(obj(data.data).contents)
    return {
      total: artists.length,
      more: page * 30 < artists.length,
      ...tiles('MG', 'artist', artists.slice((page - 1) * 30, page * 30), (t) => [
        t.resId,
        t.txt,
        t.txt2,
        t.img
      ])
    }
  }
  if (kind === 'hotSongs') {
    const ranks = await migu({ kind: 'rank', term: '', page: 1, signal, source: 'MG' })
    const rank = ranks.items.find((t) => /热歌|热榜|最热/.test(t.name)) || ranks.items[0]
    if (!rank) throw Error('schema')
    return migu({ kind: 'rankId', term: rank.id, page, signal, source: 'MG' })
  }
  if (kind === 'newRadio' || kind === 'hotRadio') {
    const data = obj(
      (
        await req(
          kind === 'newRadio'
            ? 'pc/bmw/page-data/music-radio/v1.0?templateVersion=1'
            : 'pc/bmw/music-radio/category/list/v1.0?recommendStatus=1'
        )
      ).data
    )
    const stations =
      kind === 'newRadio'
        ? asRows(data.contents).find((t) => t.title === '时序电台')?.contents
        : Object.values(data).flatMap(rowsOf)
    return tiles('MG', 'radio', stations, (t) => [t.resId, t.txt, t.txt2, t.img])
  }
  if (kind === 'radioId')
    return tracks(
      field(
        await req(
          'pc/column/music-radio/scene/song/v3.0?remain=0&actionId=1&radioId=' + term + '&pageNo=' + page
        ),
        'data',
        'songItems'
      ),
      miguTrack
    )
  if (kind === 'artistId') {
    const data = await req('MIGUM3.0/bmw/singer/song/v1.0?singerId=' + term + '&pageNo=' + page + '&type=1')
    const rows = asRows(field(data, 'data', 'contents') || data.list).flatMap((t) =>
      Array.isArray(t.contents) ? rowsOf(t.contents) : [t]
    )
    const result = tracks(rows, miguTrack)
    return { ...result, more: result.songs.length >= 50 }
  }
  if (kind === 'artist' || kind === 'album' || kind === 'playlist') {
    const category = kind === 'artist' ? 'singer' : kind === 'playlist' ? 'songlist' : 'album'
    const searchSwitch = encodeURIComponent(JSON.stringify({ [category]: 1 }))
    const data = await get(
      'https://jadeite.migu.cn/music_search/v3/search/searchAll?text=' +
        encodeURIComponent(term) +
        slice +
        '&isCopyright=1&searchSwitch=' +
        searchSwitch,
      signal
    )
    const list = obj(data[category + 'ResultData'] || data.songListResultData).resultList
    return tiles('MG', kind, Array.isArray(list) ? list.flat() : list, (t) => [
      t.id || t.musicListId,
      t.name || t.musicListName,
      t.singers || t.userName,
      t.img || t.cover
    ])
  }
  if (kind === 'rank')
    return tiles(
      'MG',
      'rank',
      asRows(field(await req('pc/bmw/rank/rank-index/v1.0'), 'data', 'contents')).flatMap((t) =>
        rowsOf(t.contents)
      ),
      (t) => [t.rankId, t.rankName, t.rankDesc, t.imageUrl]
    )
  if (kind === 'rankId')
    return tracks(
      field(await req('pc/bmw/rank/rank-info/v1.0?rankId=' + term + slice), 'data', 'contents'),
      miguTrack
    )
  if (kind === 'newAlbum') {
    const list = asRows(
      field(await req('column/column-info/h5/v2.0?columnId=75577835'), 'data', 'columnInfo', 'contents')
    ).filter((t) => Number(t.relationType) === 4003)
    const result = tiles('MG', 'album', list.slice((page - 1) * 30, page * 30), (r) => {
      const t = obj(r.objectInfo)
      saveAlbumArtists(t)
      return [t.albumId, t.title, t.singer, rowsOf(t.imgItems)[0]?.img]
    })
    return { ...result, more: page * 30 < list.length, total: list.length }
  }
  if (kind === 'albumId') {
    const album = asRows(
      (await req('v1.0/content/resourceinfo.do?needSimple=01&resourceType=5&resourceId=' + term)).resource
    )[0]
    if (!album || !rowsOf(album.songItems).length) return indexedAlbum(term, signal)
    if (album.albumId != null && String(album.albumId) !== term) throw Error('schema')
    return tracks(album.songItems, miguTrack)
  }
  if (kind === 'playlistId')
    return tracks(
      (await req('MIGUM2.0/v1.0/user/queryMusicListSongs.do?musicListId=' + term + slice)).list,
      miguTrack
    )
  if (kind === 'hot') {
    const list = asRows(
      field(
        await req(
          'MIGUM2.0/v2.0/content/getMusicData.do?start=' + page + '&count=30&templateVersion=5&type=1'
        ),
        'data',
        'contentItemList'
      )
    )[0]
    return tiles('MG', 'playlist', list?.itemList, (t) => [
      clean(t.actionUrl).match(/id=(\d+)/i)?.[1],
      t.title,
      t.subTitle,
      t.imageUrl
    ])
  }
  const groups = asRows(
    field(await req('pc/bmw/page-data/music-index-show/v2.0?templateVersion=1'), 'data', 'contents')
  )
  const list = groups.flatMap((g) => rowsOf(g.contents))
  if (kind === 'new')
    return tracks(
      list.filter((t) => t.copyrightId && Number(t.resType) === 2),
      miguTrack
    )
  return tiles(
    'MG',
    'playlist',
    list.filter((t) => Number(t.resType) === 2021),
    (t) => [t.resId, t.txt, t.txt2, t.img]
  )
}

export function sound(t: Row) {
  return metadata(
    remoteTrack(
      'ME',
      t.sound_id || t.id,
      t.soundstr || t.name,
      t.username || t.author,
      t.albumTitle,
      Number(t.duration) / 1000
    ),
    t.front_cover || t.cover_image,
    { download: t.download, payType: t.pay_type, needPay: t.need_pay }
  )
}
export async function missevan({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://www.missevan.com/' + path, signal)
    if (r.success === false) throw Error('restricted')
    return r
  }
  const size = '&page_size=30',
    query = encodeURIComponent(term)
  const info = async (path: string) => obj((await req(path)).info)
  const album = (t: Row): [unknown, unknown, unknown, unknown] => [
    t.id,
    t.title,
    t.username,
    t.front_cover || t.cover_image
  ]
  if (kind === 'rank')
    return tiles('ME', 'rank', (await req('mobileWeb/albumList')).info, (t) => album(obj(t.album)))
  if (kind === 'recommended') return tiles('ME', 'playlist', (await info('site/homepage')).albums, album)
  if (kind === 'hot')
    return tiles('ME', 'playlist', (await req('explore/tagalbum?order=hot&p=' + page + size)).albums, album)
  if (kind === 'program') return tracks(obj((await info('site/homepage')).sounds).day3, sound)
  if (kind === 'playlistId' || kind === 'rankId')
    return tracks((await info('sound/soundalllist?albumid=' + term)).sounds, sound)
  if (kind === 'userId')
    return tracks((await info('person/getusersound?user_id=' + term + '&p=' + page + size)).Datas, sound)
  if (kind === 'user' || kind === 'artist' || kind === 'singers') {
    const data = await info(
      kind === 'singers'
        ? 'organization/getseiys?p=' + page + size
        : 'sound/getsearch?type=' + (kind === 'user' ? 1 : 4) + '&p=' + page + size + '&s=' + query
    )
    return tiles('ME', kind === 'user' ? 'user' : 'artist', data.Datas, (t) => [
      t.id,
      t.username || t.name,
      t.userintro || t.profile,
      t.avatar || t.icon
    ])
  }
  if (kind === 'radioId') {
    const data = await info('dramaapi/getdrama?drama_id=' + term)
    return tracks(
      Object.values(obj(data.episodes))
        .flatMap(rowsOf)
        .filter((t) => Number(t.sound_id) > 0),
      (t) => sound({ ...t, albumTitle: obj(data.drama).name })
    )
  }
  const list =
    kind === 'artistId'
      ? asRows(
          obj((await info('dramaapi/cvinfo?cv_id=' + term + '&page=' + page + size)).dramas).Datas
        ).map((t) => t.drama)
      : (
          await info(
            (kind === 'radio'
              ? 'dramaapi/search?s=' + query
              : 'dramaapi/filter?order=' + (kind === 'newRadio' ? 2 : 1)) +
              '&page=' +
              page +
              size
          )
        ).Datas
  return tiles('ME', 'radio', list, (t) => [t.id, t.name, t.author || t.type_name, t.cover])
}

import { radioGroups, rankedRadio } from './radioGroups'
export async function ximalaya(ctx: Context): Promise<Results> {
  if (ctx.kind !== 'hotRadio') return xmPage(ctx)
  const dynamic = await radioGroups(ctx.signal)
  if (dynamic.has(ctx.term)) {
    const row = dynamic.get(ctx.term)!
    const result = await rankedRadio(row, ctx.page, ctx.signal)
    return { ...result, categories: [...dynamic.keys()] }
  }
  return { ...(await xmPage(ctx)), categories: [...dynamic.keys()] }
}
async function xmPage({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://www.ximalaya.com/revision/' + path, signal)
    if (r.ret !== 200 || obj(r.data).riskLevel) throw Error('restricted')
    return obj(r.data)
  }
  const group = recommendationParam('XM', kind, term)
  if (kind === 'hotRadio' && group) {
    const data = await req(
      'metadata/v2/channel/albums?groupId=' + group + '&pageNum=' + page + '&pageSize=30&sort=1&metadata='
    )
    const result = tiles('XM', 'radio', data.albums, (t) => {
      const cover = clean(t.albumCoverPath)
      return [
        t.albumId,
        t.albumTitle,
        t.albumUserNickName,
        cover && !/^https?:/i.test(cover) ? 'https://imagev2.xmcdn.com/' + cover.replace(/^\/+/, '') : cover
      ]
    })
    return {
      ...result,
      more: typeof data.hasMore === 'boolean' ? data.hasMore : result.items.length === 30
    }
  }
  if (kind === 'hotRadio')
    return tiles(
      'XM',
      'radio',
      (
        await req(
          'category/queryCategoryPageAlbums?category=yinyue&subcategory=&meta=&sort=0&page=' +
            page +
            '&perPage=30&useCache=false'
        )
      ).albums,
      (t) => [t.albumId, t.title, t.nickname, t.coverPath]
    )
  if (kind === 'radioId' || kind === 'userId') {
    const data = await req(
      (kind === 'radioId' ? 'album/v1/getTracksList?sort=0&albumId=' : 'user/track?uid=') +
        term +
        '&pageNum=' +
        page +
        '&pageSize=30'
    )
    return tracks(data.tracks || data.trackList || data.list, (t) =>
      remoteTrack(
        'XM',
        t.trackId || t.id,
        t.title || t.trackName,
        t.nickname || t.anchorName,
        t.albumTitle,
        t.duration
      )
    )
  }
  const core = kind === 'radio' ? 'album' : 'user'
  const data = await req(
    'search/main?kw=' +
      encodeURIComponent(term) +
      '&core=' +
      core +
      '&condition=relation&spellchecker=true&device=iPhone&rows=30' +
      (core === 'album' ? '&fq=&paidFilter=false' : '') +
      '&page=' +
      page
  )
  return tiles('XM', kind === 'radio' ? 'radio' : 'user', obj(data[core]).docs, (t) => [
    t.id || t.uid,
    t.title || t.nickname,
    t.intro,
    t.coverPath || t.avatarPath
  ])
}

export async function bilibili({ kind, term, page, signal }: Context): Promise<Results> {
  if(kind==='partsId'){
    if(!/^BV[a-zA-Z0-9]{1,40}$/.test(term))throw Error('id')
    const r=await get('https://api.bilibili.com/x/player/pagelist?bvid='+term,signal)
    if(r.code!==0)throw Error('schema '+r.code)
    const rows=asRows(r.data).filter(t=>/^[1-9]\d{0,22}$/.test(String(t.cid))&&/^[1-9]\d{0,4}$/.test(String(t.page)))
    const start=(page-1)*30
    return {...tracks(rows.slice(start,start+30),t=>remoteTrack('BI',term+'_p'+t.page+'_'+t.cid,'P'+t.page+' · '+(clean(t.part)||term),'',term,seconds(t.duration),true)),total:rows.length,more:start+30<rows.length}
  }
  if (['recommended', 'hot', 'allPlaylists', 'playlistId'].includes(kind))
    return biliAudio({ kind, term, page, signal, source: 'BI' })
  const region = recommendationParam('BI', kind, term)
  const path =
    kind === 'mvTop'
      ? region
        ? 'ranking/v2?type=all&rid=' + region
        : 'popular?ps=20&pn=' + page
      : 'search/type?search_type=' +
        (kind === 'mv' ? 'video' : 'bili_user') +
        '&keyword=' +
        encodeURIComponent(term) +
        '&page=' +
        page
  const r = await get('https://api.bilibili.com/x/web-interface/' + path, signal)
  if (r.code !== 0) throw Error('schema ' + r.code)
  const data = obj(r.data)
  if (kind === 'user') return tiles('BI', 'user', data.result, (t) => [t.mid, t.uname, t.usign, t.upic])
  const videos = asRows(data.list || data.result)
  const result = tracks(region ? videos.slice((page - 1) * 30, page * 30) : videos, (t) =>
    metadata(
      remoteTrack('BI', t.bvid, t.title, t.author || obj(t.owner).name, 'MV', seconds(t.duration), true),
      t.pic
    )
  )
  return region ? { ...result, total: videos.length, more: page * 30 < videos.length } : result
}

export async function lizhi({ kind, term, page, signal }: Context): Promise<Results> {
  const api = 'https://www.lizhinb.com/api/v1/'
  if (kind === 'mvTop')
    return tracks((await get(api + 'videos?page=' + page + '&limit=24', signal)).items, (t) =>
      metadata(remoteTrack('LZ', t.slug || t.id, t.title, '李志', 'MV', 0, true), t.image)
    )
  if (kind === 'newAlbum' || kind === 'album') {
    const data = asRows((await get(api + 'music/albums?per_page=30&page=' + page, signal)).items)
    return tiles(
      'LZ',
      'album',
      data.filter((t) => kind === 'newAlbum' || clean(t.title).toLowerCase().includes(term.toLowerCase())),
      (t) => [t.slug || t.id, t.title, t.artist || '李志', t.image]
    )
  }
  const data = await get(api + 'music/albums/' + term, signal)
  return tracks(data.tracks, (t) =>
    metadata(
      remoteTrack(
        'LZ',
        t.id || t.track_id,
        t.title,
        t.artist || '李志',
        t.album || obj(data.album).title,
        t.seconds || t.duration
      ),
      t.image,
      { slug: t.slug }
    )
  )
}
