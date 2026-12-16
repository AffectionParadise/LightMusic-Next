import { catalogueQuality } from './catalogueQuality'
import { combineTagged } from './tagResults'
import { withAlbum } from './collectionInfo'
import { userLink } from '../shared/user'
import { radioLink } from '../shared/radio'
import { artistLink } from '../shared/artist'
import { albumLink } from '../shared/album'
import { playlistLink } from '../shared/playlist'
import { sodaSearchUrl } from './searchApi'
import { sodaCover } from './sodaCover'
import { fiveSingSearch, fiveSingVideoList } from './fiveSingApi'
import { fiveSingDirectory, fiveSingMatches } from './fiveSing'
import { qiDirectory } from './qiDirectory'
import { recommendationParam } from '../shared/recommendations'
import { sodaArtist } from './sodaArtist'
import {
  asRows,
  get,
  tiles,
  tracks,
  metadata,
  resultCount,
  userStats,
  type Context,
  type Results
} from './catalogue'
import { auxiliary, body, clean, field, forumSongs, obj, remoteTrack, rowsOf } from './providers'
import { credits, json } from './remote'
import type { Entity } from '../shared/model'

export function entityPage(t: Entity) {
  if (t.kind === 'user') return userLink(t.source || 'NC', t.id)
  if (t.kind === 'radio' && t.source !== 'DB') return radioLink(t.source || 'NC', t.id)
  if (t.kind === 'artist' && t.source !== 'DB') return artistLink(t.source || 'NC', t.id)
  if (t.kind === 'album' && t.source !== 'DB') return albumLink(t.source || 'NC', t.id)
  if (t.kind === 'playlist') return playlistLink(t.source || 'NC', t.id)
  if (!/^[\w-]{1,120}$/.test(t.id)) return
  if (t.source === 'DB' && t.kind === 'radio' && /^game_\d+$/.test(t.id))
    return 'https://www.douban.com/game/' + t.id.slice(5) + '/'
  if (t.source === 'DB' && t.kind === 'radio' && /^book_\d+$/.test(t.id))
    return 'https://book.douban.com/subject/' + t.id.slice(5) + '/'
  const urls: Record<string, string> = {
    'DB-radio': 'https://movie.douban.com/subject/',
    'DB-album': 'https://music.douban.com/subject/',
    'DB-artist': 'https://movie.douban.com/celebrity/',
    'DT-album': 'https://www.duitang.com/album/?id='
  }
  const prefix = urls[t.source + '-' + t.kind]
  if (prefix) return prefix + t.id
}
async function thousand({ kind, term, page, signal }: Context): Promise<Results> {
  const [letter = '', region = '', gender = ''] = recommendationParam('QI', kind, term).split(' ')
  const routes: Record<string, [string, Record<string, string>]> = {
    rank: ['bd/category', {}],
    rankId: ['bd/list', { bdid: term }],
    albumId: ['album/info', { albumAssetCode: term }],
    artistId: ['artist/song', { artistCode: term }],
    playlistId: ['tracklist/info', { id: term }],
    album: ['search', { type: '3', word: term }],
    artist: ['search', { type: '2', word: term }],
    new: ['index', { type: 'song' }],
    singers: ['artist/list', { artistFristLetter: letter, artistGender: gender, artistRegion: region }],
    newAlbum: ['album/list', {}],
    recommended: ['index', { type: 'song' }],
    hot: ['tracklist/list', {}],
    mvTop: ['video/list', {}]
  }
  if (!Object.hasOwn(routes, kind)) throw Error('unsupported')
  const [path, params] = routes[kind]
  if (path === 'index') params.pageSize = '12'
  else if (kind !== 'rank' && kind !== 'albumId')
    Object.assign(params, { pageNo: String(page), pageSize: '30' })
  const r = await qiDirectory(path, params, signal)
  const data = obj(r.data)
  const paged = (result: Results): Results => {
    if (path === 'index' || kind === 'rank') return { ...result, more: false }
    const n = Number(data.total ?? data.trackCount)
    if (Number.isSafeInteger(n) && n >= 0) return { ...result, total: n, more: n > page * 30 }
    return data.haveMore == null ? result : { ...result, more: !!Number(data.haveMore) }
  }
  if (kind === 'rank') return tiles('QI', 'rank', r.data, (t) => [t.bdid, t.title, t.desc, t.pic])
  if (kind === 'album' || kind === 'newAlbum')
    return paged(
      tiles('QI', 'album', data.typeAlbum || data.result, (t) => [
        t.albumAssetCode,
        t.title,
        t.artist,
        t.pic
      ])
    )
  if (kind === 'artist' || kind === 'singers')
    return paged(
      tiles('QI', 'artist', data.typeArtist || data.result, (t) => [t.artistCode, t.name, t.country, t.pic])
    )
  if (kind === 'recommended' || kind === 'hot')
    return paged(
      tiles(
        'QI',
        'playlist',
        kind === 'hot'
          ? data.result
          : asRows(r.data)
              .filter((t) => /歌单/.test(clean(t.title || t.module_name)))
              .flatMap((t) => rowsOf(t.result)),
        (t) => [t.id, t.title, t.desc, t.pic]
      )
    )
  const mv = kind === 'mvTop'
  const items =
    kind === 'new'
      ? asRows(r.data)
          .flatMap((t) => rowsOf(t.result))
          .filter((t) => t.TSID)
      : data.result || data.trackList
  // The album endpoint always returns its entire ordered track list.
  const list = asRows(items)
  const album = kind === 'albumId'
  if (album && data.albumAssetCode != null && String(data.albumAssetCode) !== term) throw Error('schema id')
  const found = tracks(album ? list.slice((page - 1) * 30, page * 30) : list, (t) =>
    metadata(
      remoteTrack(
        'QI',
        mv ? t.assetCode || t.assetId : album ? t.assetId || t.TSID : t.TSID,
        t.title,
        t.artist || (album ? data.artist : undefined),
        mv ? 'MV' : t.albumTitle || (album ? data.title : undefined),
        mv ? Number(t.duration) / 1000 : t.duration,
        mv
      ),
      t.pic || t.albumPic || (album ? data.pic : undefined),
      {
        qualityType: mv ? undefined : catalogueQuality('QI', t),
        credits: credits(t.artist || (album ? data.artist : undefined), 'artistCode'),
        releaseId: album ? term : t.albumAssetCode,
        isVip: t.isVip,
        canDownload: t.canDownload
      }
    )
  )
  if (!album) return paged(found)
  const artists = rowsOf(data.artist)
  return withAlbum({ ...found, total: list.length, more: page * 30 < list.length }, 'QI', term, {
    id: data.albumAssetCode,
    name: data.title,
    by: data.artist,
    owner: artists.length === 1 ? artists[0].artistCode : undefined,
    image: data.pic,
    text: data.introduce,
    published: data.releaseDate,
    language: data.lang,
    tags: data.genre
  })
}

async function soda({ kind, term, page, signal }: Context): Promise<Results> {
  // The Java client also ships the public chart directory. Entries contain no songs.
  if (kind === 'rank')
    return tiles(
      'QS',
      'rank',
      [
        { id: '7036274230471712007', name: '热歌榜' },
        { id: '7060812597884869927', name: '新歌榜' },
        { id: '7061475546400005410', name: '欧美榜' },
        { id: '7415959718721494311', name: '音乐人歌曲榜' }
      ],
      (t) => [t.id, t.name, '内置目录']
    )
  const q = encodeURIComponent(term)
  if (kind === 'recommended' || kind === 'hot') {
    const path = kind === 'recommended' ? 'feed/playlist-square' : 'pc/discover/mix'
    const result = obj(json(await body('https://api.qishui.com/luna/' + path, signal, null)))
    const data =
      kind === 'recommended' ? result.items : asRows(result.inner_block).flatMap((g) => rowsOf(g.resources))
    return tiles('QS', 'playlist', data, (r) => {
      const t = obj(obj(r.entity).playlist)
      return [t.id, t.title, obj(t.owner).nickname, sodaCover(t)]
    })
  }
  const paths: Record<string, string> = {
    rankId: 'pc/charts/' + q,
    albumId: 'pc/albums/' + q,
    playlistId: 'pc/playlist/detail?playlist_id=' + q
  }
  const path = paths[kind]
  const artist = kind === 'artistId' ? await sodaArtist(term, page, false, signal) : undefined
  const raw = artist
    ? ''
    : await body(
        path
          ? 'https://api.qishui.com/luna/' +
              path +
              (kind === 'rankId' ? '?count=30&cursor=' + (page - 1) * 30 : '')
          : sodaSearchUrl(kind, term, page),
        signal
      )
  const data = raw.trim() ? obj(json(raw)) : {}
  if (data.status_code && Number(data.status_code) !== 0) throw Error('restricted')
  if (kind.endsWith('Id')) {
    const rows =
      artist?.rows ||
      obj(data.chart).track_ranks ||
      data.track_ranks ||
      data.media_resources ||
      data.tracks ||
      obj(data.album).tracks
    const whole = kind === 'playlistId' || kind === 'albumId'
    const all = asRows(rows)
    const entries = tracks(whole ? all.slice((page - 1) * 30, page * 30) : all, (r) => {
      const t = obj(r.track || obj(obj(r.entity).track_wrapper).track || obj(r.media_resource).track || r)
      return metadata(
        remoteTrack('QS', t.id, t.name, t.artists, obj(t.album).name, Number(t.duration) / 1000),
        sodaCover(t) || sodaCover(t.album),
        {
          credits: credits(t.artists),
          releaseId: obj(t.album).id,
          qualityType: catalogueQuality('QS', t),
          onlyVipPlay: obj(t.label_info).only_vip_playable,
          onlyVipDownload: obj(t.label_info).only_vip_download
        }
      )
    })
    if (whole) {
      const result = { ...entries, total: all.length, more: page * 30 < all.length }
      if (kind !== 'albumId') return result
      const a = obj(data.album_info || data.album),
        artists = rowsOf(a.artists)
      return withAlbum(result, 'QS', term, {
        id: a.id,
        name: a.name,
        by: a.artists,
        owner: artists.length === 1 ? artists[0].id : undefined,
        image: sodaCover(a),
        published: a.release_date,
        tracks: a.count_tracks,
        text: a.description
      })
    }
    return artist ? { ...entries, more: artist.more } : entries
  }
  const key = kind
  let dataList = rowsOf(data.result_groups)[0]?.data || data.playlists || data.items
  let suggestion = false
  if (!Array.isArray(dataList) || !dataList.length) {
    if (page > 1) return { items: [], songs: [] }
    const r = await get('https://api.qishui.com/luna/pc/sug?q=' + q, signal)
    dataList = asRows(r.sugs).filter((t) => t.content_type === key && obj(t.entity)[key])
    suggestion = true
  }
  const found = tiles('QS', key as Entity['kind'], dataList, (r) => {
    const t = obj(obj(r.entity)[key] || r[key] || r)
    return [
      t.id,
      t.name || t.title || (suggestion ? r.suggestion : ''),
      t.artists || obj(t.owner).nickname,
      sodaCover(t)
    ]
  })
  if (suggestion) for (const item of found.items) item.suggestion = true
  const more = rowsOf(data.result_groups)[0]?.has_more
  return { ...found, more: !suggestion && (typeof more === 'boolean' ? more : found.items.length >= 20) }
}
async function fiveSing({ kind, page, term, signal }: Context): Promise<Results> {
  if (kind === 'mvTop') {
    const data = await fiveSingVideoList(page, signal)
    return tracks(obj(data.data).list, (t) =>
      metadata(
        remoteTrack('FS', t.id, t.title, t.user_name || obj(t.user).name, 'MV', t.duration, true),
        t.cover_url
      )
    )
  }
  if (kind === 'playlist' || kind === 'user') {
    let r
    try {
      r = await fiveSingSearch(term, kind, page, signal)
    } catch (error) {
      if (kind === 'playlist') return fiveSingMatches('playlist', term, page, signal, error)
      throw error
    }
    if (kind === 'user')
      return {
        ...tiles('FS', 'user', r.list, (t) => [
          t.id,
          t.nickName || t.userName || t.name,
          t.description || t.intro,
          t.pictureUrl || t.headUrl,
          { userStats: userStats('FS', t) }
        ]),
        more: r.more
      }
    return {
      ...tiles('FS', 'playlist', r.list, (t) => [
        t.userId + '_' + t.songListId,
        t.title,
        t.userName,
        t.pictureUrl,
        { trackCount: resultCount(t.songCnt), creatorId: clean(t.userId) }
      ]),
      more: r.more
    }
  }
  return fiveSingDirectory({ source: 'FS', kind, term, page, signal })
}
export async function otherCatalogue(ctx: Context): Promise<Results> {
  const { source, kind, term, page, signal } = ctx,
    q = encodeURIComponent(term)
  if (source === 'QS') return soda(ctx)
  if (source === 'QI') return thousand(ctx)
  if (source === 'FS') return fiveSing(ctx)
  const param = recommendationParam(source, kind, term)
  if (source === 'GG' || source === 'HF') {
    const period = param.startsWith('index-0-')
    if (period && page > 1) return { items: [], songs: [], more: false }
    const url =
      source === 'GG'
        ? 'https://www.gggmusic.com/' +
          (period ? param + '.htm' : param === 'index' && page === 1 ? '' : param + '-' + page + '.htm') +
          (kind === 'new' ? '?orderby=tid' : '')
        : 'https://www.hifiti.net/' + (kind === 'new' ? 'music' : 'top/week/download') + '?page=' + page
    const songs = await forumSongs(source, await body(url, signal))
    return { items: [], songs, more: !period && songs.length > 0 }
  }
  if (source === 'FA' && kind === 'mvTop') {
    const { load } = await import('cheerio')
    const $ = load(
      await body('https://www.chatcyf.com/video/' + (page > 1 ? 'page/' + page + '/' : ''), signal)
    )
    const list = $('.post.list')
      .toArray()
      .map((el) => {
        const a = $(el).find('.con h3 a')
        return {
          id: a.attr('href')?.match(/topics\/(\d+)/)?.[1],
          title: a.text(),
          by: $(el).find('.author a').text(),
          image: $(el).find('.img img').attr('src')
        }
      })
    return tracks(list, (t) =>
      metadata(remoteTrack('FA', t.id, t.title, t.by || '发姐', 'MV', 0, true), t.image)
    )
  }
  if (source === 'DT') {
    if (kind === 'newAlbum') {
      const path = param
        ? 'blog/list/by_filter_id/?filter_id=' + encodeURIComponent(param) + '&'
        : 'index/hot/?'
      const data = obj(
        (
          await get(
            'https://www.duitang.com/napi/' +
              path +
              'include_fields=sender,album&limit=30&start=' +
              (page - 1) * 30,
            signal
          )
        ).data
      )
      const result = tiles('DT', 'album', data.object_list, (r) => {
        const t = obj(r.album || r)
        const cover = Array.isArray(t.covers) ? t.covers[0] : undefined
        return [
          t.id,
          t.name,
          obj(r.sender || r.user).username || t.bio,
          typeof cover === 'string' ? cover : obj(cover).path || obj(r.photo).path
        ]
      })
      return {
        ...result,
        more: typeof data.more === 'boolean' ? data.more : rowsOf(data.object_list).length === 30
      }
    }
    const results = async (type: 'album' | 'people' | 'feed') => {
      const params = new URLSearchParams({
        kw: term,
        start: String((page - 1) * 30),
        limit: '30',
        type,
        _type: '',
        _: String(Date.now())
      })
      if (type !== 'people')
        params.set(
          'include_fields',
          'is_root,source_link,item,buyable,root_id,status,like_count,sender,album,cover'
        )
      const data = field(
        await get(
          'https://www.duitang.com/napi/' +
            (type === 'feed' ? 'blogv2' : type) +
            '/list/by_search/?' +
            params,
          signal
        ),
        'data',
        'object_list'
      )
      return tiles('DT', type === 'people' ? 'user' : 'album', data, (r) => {
        const t = obj(r.album || r)
        return [
          t.id,
          t.name || t.username,
          obj(r.sender || r.user).username || t.bio,
          t.avatar || obj(r.photo).path || obj(rowsOf(t.covers)[0]).path || obj(t.cover).path
        ]
      })
    }
    return kind === 'user' ? results('people') : combineTagged([results('album'), results('feed')], signal)
  }
  if (source === 'DB') {
    const { load } = await import('cheerio')
    if (kind === 'hotRadio') {
      const $ = load(
        await body('https://movie.douban.com/top250?start=' + (page - 1) * 25 + '&filter=', signal)
      )
      const entries = $('.item')
        .toArray()
        .map((el) => {
          const a = $(el).find('.hd a')
          return {
            id: a.attr('href')?.match(/subject\/(\d+)/)?.[1],
            name: a.find('.title').first().text(),
            pic: $(el).find('img').attr('src')
          }
        })
      return tiles('DB', 'radio', entries, (t) => [t.id, t.name, '电影', t.pic])
    }
    if (kind === 'album' || kind === 'user' || kind === 'radio') {
      const search = async (cat: number) => {
        const r = await get(
          'https://www.douban.com/j/search?cat=' + cat + '&q=' + q + '&start=' + (page - 1) * 20,
          signal
        )
        if (!Array.isArray(r.items)) throw Error('schema')
        const prefix = cat === 1001 ? 'book_' : cat === 3114 ? 'game_' : ''
        const rows = r.items.flatMap((html) => {
          const $ = load(String(html)),
            a = $('.result h3 a')
          const id = a.attr('onclick')?.match(/sid:\s*(\d+)/)?.[1]
          return id
            ? [
                {
                  id: prefix + id,
                  title: a.text(),
                  artist: $('.subject-cast').text(),
                  image: $('img').attr('src')
                }
              ]
            : []
        })
        return {
          ...tiles('DB', kind, rows, (t) => [t.id, t.title, t.artist, t.image]),
          more: r.items.length >= 20
        }
      }
      return kind === 'radio'
        ? combineTagged([search(1002), search(1001), search(3114)], signal)
        : search(kind === 'album' ? 1003 : 1005)
    }
    const $ = load(
      await body(
        kind === 'artist'
          ? 'https://movie.douban.com/celebrities/search?search_text=' + q + '&start=' + (page - 1) * 15
          : 'https://music.douban.com/top250?start=' + (page - 1) * 25,
        signal
      )
    )
    const rows = $('a[href*="/subject/"],a[href*="/celebrity/"],a[href*="/musician/"]')
      .toArray()
      .map((el) => {
        const a = $(el),
          box = a.closest('tr,li')
        return {
          id: a.attr('href')?.match(/\/(?:subject|musician|celebrity)\/(\d+)/)?.[1],
          name: a.attr('title') || a.text(),
          artist: box.find('p.pl').text().split('/')[0],
          pic: box.find('img').attr('src')
        }
      })
    if (!rows.length) throw Error('restricted')
    return tiles('DB', kind === 'artist' ? 'artist' : 'album', rows, (t) => [t.id, t.name, t.artist, t.pic])
  }
  if (source === 'HK' && kind === 'mvTop') {
    if (param) {
      const r = await get(
        'https://haokan.baidu.com/web/video/feed?tab=' +
          encodeURIComponent(param) +
          '&act=pcFeed&pd=pc&num=30',
        signal
      )
      const list = field(r, 'data', 'response', 'videos')
      return {
        ...tracks(list, (t) =>
          metadata(
            remoteTrack('HK', t.id || t.vid, t.title, t.source_name || t.author, 'MV', t.duration, true),
            t.poster_pc || t.poster_big || t.poster_small,
            { isPay: t.is_pay_column }
          )
        ),
        more: false
      }
    }
    const r = await get(
      'https://haokan.baidu.com/videoui/page/pc/toplist?type=hotvideo&sfrom=haokan_web_banner&page=' +
        page +
        '&pageSize=30&_format=json',
      signal
    )
    return tracks(field(r, 'apiData', 'response', 'video'), (t) =>
      metadata(remoteTrack('HK', t.vid, t.title, t.author, 'MV', t.duration, true), t.poster)
    )
  }
  if (source === 'HK' && kind === 'user') {
    const data = obj(
      (
        await get(
          'https://haokan.baidu.com/haokan/ui-search/pc/search/author?type=author&version=1&timestamp=1683718494563&query=' +
            q +
            '&rn=30&pn=' +
            page,
          signal
        )
      ).data
    )
    if (data.anti) throw Error('restricted')
    return tiles('HK', 'user', data.list, (t) => [t.appid || t.id, t.author || t.name, t.intro, t.avatar])
  }
  return { items: [], songs: await auxiliary(source, term, page, signal) }
}
