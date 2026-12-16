import { fiveSingDirectory, fiveSingMatches } from './fiveSing'
import { recommendationParam } from '../shared/recommendations'
import { sodaArtist } from './sodaArtist'
import { asRows, get, tiles, tracks, metadata, type Context, type Results } from './catalogue'
import { auxiliary, body, clean, field, forumSongs, obj, remoteTrack, rowsOf } from './providers'
import { credits, json } from './remote'
import type { Entity } from '../shared/model'

export function entityPage(t: Entity) {
  if (!/^[\w-]{1,120}$/.test(t.id)) return
  const urls: Record<string, string> = {
    'DB-radio': 'https://movie.douban.com/subject/',
    'DB-album': 'https://music.douban.com/subject/',
    'DB-artist': 'https://movie.douban.com/celebrity/',
    'DB-user': 'https://www.douban.com/people/',
    'DT-album': 'https://www.duitang.com/album/?id=',
    'DT-user': 'https://www.duitang.com/people/',
    'BI-user': 'https://space.bilibili.com/',
    'HK-user': 'https://haokan.baidu.com/author/',
    'QQ-user': 'https://y.qq.com/n/ryqq/profile/',
    'FS-user': 'https://5sing.kugou.com/'
  }
  const prefix = urls[t.source + '-' + t.kind]
  if (prefix) return prefix + t.id
}
async function thousand({ kind, term, page, signal }: Context): Promise<Results> {
  const q = encodeURIComponent(term)
  const [letter, region, gender] = recommendationParam('QI', kind, term).split(' ').map(encodeURIComponent)
  const urls: Record<string, string> = {
    rank: 'bd/category?',
    rankId: 'bd/list?bdid=' + q,
    albumId: 'album/info?albumAssetCode=' + q,
    artistId: 'artist/song?artistCode=' + q,
    playlistId: 'tracklist/info?id=' + q,
    album: 'search?type=3&word=' + q,
    artist: 'search?type=2&word=' + q,
    new: 'index?type=song',
    singers:
      'artist/list?artistFristLetter=' + letter + '&artistGender=' + gender + '&artistRegion=' + region,
    newAlbum: 'album/list?',
    recommended: 'index?type=song',
    hot: 'tracklist/list?',
    mvTop: 'video/list?'
  }
  const r = await get('https://music.91q.com/v1/' + urls[kind] + '&pageNo=' + page + '&pageSize=30', signal)
  if (r.errno && Number(r.errno) !== 22000) throw Error('schema ' + r.errno)
  const data = obj(r.data)
  if (kind === 'rank') return tiles('QI', 'rank', r.data, (t) => [t.bdid, t.title, t.desc, t.pic])
  if (kind === 'album' || kind === 'newAlbum')
    return tiles('QI', 'album', data.typeAlbum || data.result, (t) => [
      t.albumAssetCode,
      t.title,
      t.artist,
      t.pic
    ])
  if (kind === 'artist' || kind === 'singers')
    return tiles('QI', 'artist', data.typeArtist || data.result, (t) => [
      t.artistCode,
      t.name,
      t.country,
      t.pic
    ])
  if (kind === 'recommended' || kind === 'hot')
    return tiles(
      'QI',
      'playlist',
      kind === 'hot'
        ? data.result
        : asRows(r.data)
            .filter((t) => /歌单/.test(clean(t.title || t.module_name)))
            .flatMap((t) => rowsOf(t.result)),
      (t) => [t.id, t.title, t.desc, t.pic]
    )
  const mv = kind === 'mvTop'
  const items =
    kind === 'new'
      ? asRows(r.data)
          .flatMap((t) => rowsOf(t.result))
          .filter((t) => t.TSID)
      : data.result || data.trackList
  return tracks(items, (t) =>
    metadata(
      remoteTrack(
        'QI',
        mv ? t.assetCode || t.assetId : t.TSID,
        t.title,
        t.artist,
        mv ? 'MV' : t.albumTitle,
        t.duration,
        mv
      ),
      t.pic,
      {
        credits: credits(t.artist, 'artistCode'),
        releaseId: t.albumAssetCode,
        isVip: t.isVip,
        canDownload: t.canDownload
      }
    )
  )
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
      return [
        t.id,
        t.title,
        obj(t.owner).nickname,
        rowsOf(t.cover)[0]?.url || rowsOf(obj(t.cover).urls)[0]?.url
      ]
    })
  }
  const paths: Record<string, string> = {
    rankId: 'pc/charts/' + q,
    albumId: 'pc/albums/' + q,
    playlistId: 'pc/playlist/detail?playlist_id=' + q
  }
  const path = paths[kind] || 'search/' + kind + '?q=' + q
  const artist = kind === 'artistId' ? await sodaArtist(term, page, false, signal) : undefined
  const raw = artist
    ? ''
    : await body(
        'https://api.qishui.com/luna/' +
          path +
          (kind === 'playlistId' || kind === 'albumId'
            ? ''
            : (path.includes('?') ? '&' : '?') + 'count=30&cursor=' + (page - 1) * 30),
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
    const entries = tracks(rows, (r) => {
      const t = obj(r.track || obj(obj(r.entity).track_wrapper).track || obj(r.media_resource).track || r)
      return metadata(
        remoteTrack('QS', t.id, t.name, t.artists, obj(t.album).name, Number(t.duration) / 1000),
        undefined,
        {
          credits: credits(t.artists),
          releaseId: obj(t.album).id,
          onlyVipPlay: obj(t.label_info).only_vip_playable,
          onlyVipDownload: obj(t.label_info).only_vip_download
        }
      )
    })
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
      rowsOf(t.cover)[0]?.url
    ]
  })
  if (suggestion) for (const item of found.items) item.suggestion = true
  return found
}
async function fiveSing({ kind, page, term, signal }: Context): Promise<Results> {
  if (kind === 'mvTop') {
    const data = await get(
      'https://service.5sing.kugou.com/mv/listNew?type=3&sortType=2&pageIndex=' + page + '&pageSize=30',
      signal
    )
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
      r = await get(
        'https://search.5sing.kugou.com/home/json?keyword=' +
          encodeURIComponent(term) +
          '&sort=1&filter=' +
          (kind === 'playlist' ? '0&type=1' : '1&type=2') +
          '&page=' +
          page,
        signal
      )
    } catch (error) {
      if (kind === 'playlist') return fiveSingMatches('playlist', term, page, signal, error)
      throw error
    }
    if (kind === 'user')
      return tiles('FS', 'user', r.list, (t) => [t.id, t.userName || t.name, t.intro, t.headUrl])
    return tiles('FS', 'playlist', r.list, (t) => [
      t.userId + '_' + t.songListId,
      t.title,
      t.userName,
      t.pictureUrl
    ])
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
    const mode = (kind === 'album' ? 'album' : 'people') + '/list/by_search/'
    const data = field(
      await get(
        'https://www.duitang.com/napi/' + mode + '?kw=' + q + '&limit=30&start=' + (page - 1) * 30,
        signal
      ),
      'data',
      'object_list'
    )
    return tiles('DT', kind === 'user' ? 'user' : 'album', data, (r) => {
      const t = obj(r.album || r)
      return [
        t.id,
        t.name || t.username,
        obj(r.user).username || t.bio,
        t.avatar || obj(r.photo).path || obj(rowsOf(t.covers)[0]).path
      ]
    })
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
      const r = await get(
        'https://www.douban.com/j/search?cat=' +
          (kind === 'album' ? 1003 : kind === 'radio' ? 1002 : 1005) +
          '&q=' +
          q +
          '&start=' +
          (page - 1) * 15,
        signal
      )
      if (!Array.isArray(r.items)) throw Error('schema')
      return tiles(
        'DB',
        kind,
        r.items.map((html) => {
          const $ = load(String(html)),
            a = $('.result h3 a')
          return {
            id: a.attr('onclick')?.match(/sid:\s*(\d+)/)?.[1],
            title: a.text(),
            artist: $('.subject-cast').text(),
            image: $('img').attr('src')
          }
        }),
        (t) => [t.id, t.title, t.artist, t.image]
      )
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
          'https://haokan.baidu.com/haokan/ui-search/pc/search/author?query=' + q + '&rn=30&pn=' + page,
          signal
        )
      ).data
    )
    return tiles('HK', 'user', data.list, (t) => [t.appid || t.id, t.author || t.name, t.intro, t.avatar])
  }
  return { items: [], songs: await auxiliary(source, term, page, signal) }
}
