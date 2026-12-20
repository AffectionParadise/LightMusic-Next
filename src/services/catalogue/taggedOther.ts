import { artistCards } from './kuwo'
import { load } from 'cheerio'
import { get, asRows, tiles, tracks, metadata, seconds, type Context, type Results } from './catalogue'
import { field, body, json, obj, remoteTrack, clean } from '../media/remote'
import { qiDirectory } from './qiDirectory'
import { qiCards, qiPage } from './qiCards'
import { combineTagged, localPage, pageRows } from './tagResults'
import { fiveSingDirectory } from '../integrations/fiveSing'
import { rankedRadio } from './radioGroups'
import { kwTagPlaylists } from './playlistTags'

const me = 'https://www.missevan.com/'
async function programs(ctx: Context, tag: string, order?: number) {
  const explore = order === undefined
  const path = explore ? 'explore/' + tag + '?' : 'sound/m?id=' + tag + '&order=' + order + '&'
  const $ = load(await body(me + path + 'p=' + ctx.page + '&pagesize=20', ctx.signal))
  const selector = explore
    ? '.video-box'
    : '.vw-subcatalog-contant a[target=_player], .vw-weibo-title a, .vw-right-content a'
  const list = $(selector)
    .toArray()
    .flatMap((el) => {
      const a = $(el)
      const id = a.attr('data-id') || a.attr('href')?.match(/\/sound\/(\d+)/)?.[1]
      const name =
        a.attr('title') || a.find('.video-title,.vw-rank-title').first().text() || a.find('img').attr('alt')
      if (!id || !name) return []
      const duration = a.find('.video-duration,.vw-frontsound-time').last().text().trim()
      const img = a.find('img').first()
      return metadata(
        remoteTrack(
          'ME',
          id,
          name,
          a.find('.video-auther a').text(),
          '',
          seconds(duration.replace(/[时分]/g, ':').replace(/秒/g, ''))
        ),
        img.attr('data-src') || img.attr('src')
      )
    })
  return { items: [], songs: list, more: !!$('li.next a,li.last a').length || list.length >= 20 }
}
export async function otherTag(ctx: Context, key: string, p: string): Promise<Results> {
  const { signal, page } = ctx,
    offset = (page - 1) * 30
  const q = encodeURIComponent(p.trim()),
    [a, b, c, d] = p.split(' ')
  if (key === 'NEW_PLAYLIST_FS' || key === 'HOT_PLAYLIST_FS')
    return fiveSingDirectory(ctx, { tag: p.trim() })
  if (key === 'RECOMMEND_NEW_SONG_FS') {
    return combineTagged(
      ['yc', 'fc'].flatMap((type) =>
        [-1, 1, 2].map((sort) => fiveSingDirectory(ctx, { tag: p, route: type + '/' + sort }))
      ),
      signal
    )
  }
  if (key === 'CAT_PLAYLIST_KW') return kwTagPlaylists(a, b === '43', page, signal)
  if (key === 'ARTIST_LIST_KW' || key === 'ALL_ARTIST_KW') {
    const prefix = b === undefined ? '' : '&prefix=' + encodeURIComponent(b)
    const data = await get(
      'https://wapi.kuwo.cn/api/www/artist/artistInfo?category=' +
        encodeURIComponent(a) +
        prefix +
        '&pn=' +
        page +
        '&rn=30&httpsStatus=1',
      signal
    )
    if (data.success === false || (data.code != null && Number(data.code) !== 200)) throw Error('restricted')
    return artistCards(obj(data.data))
  }
  if (key === 'CAT_PLAYLIST_QI' || key === 'CAT_ARTIST_QI') {
    const list = key === 'CAT_PLAYLIST_QI'
    const data = await qiDirectory(
      list ? 'tracklist/list' : 'artist/list',
      {
        pageNo: String(page),
        pageSize: '30',
        ...(list ? { subCateId: p.trim() } : { artistFristLetter: a, artistGender: c, artistRegion: b })
      },
      signal
    )
    const response = obj(data.data)
    return qiPage(qiCards(list ? 'playlist' : 'artist', response.result), response, page)
  }
  if (key === 'CAT_PLAYLIST_MG') {
    const data = await get(
      'https://app.c.nf.migu.cn/MIGUM3.0/v1.0/template/musiclistplaza-listbytag?tagId=' +
        q +
        '&pageNumber=' +
        page +
        '&templateVersion=1',
      signal
    )
    return tiles('MG', 'playlist', field(data, 'data', 'contentItemList', 'itemList'), (t) => [
      obj(t.logEvent).contentId || clean(t.actionUrl).match(/id=(\d+)/i)?.[1],
      t.title,
      t.subTitle,
      t.imageUrl
    ])
  }
  if (key === 'CAT_RADIO_MG') {
    const data = await get(
      'https://app.c.nf.migu.cn/pc/bmw/music-radio/category/list/v1.0?recommendStatus=1',
      signal
    )
    const list = asRows(field(data, 'data', p))
    return localPage(
      tiles('MG', 'radio', pageRows(list, page), (t) => [t.resId, t.txt, t.txt2, t.img]),
      list.length,
      page
    )
  }
  if (key === 'CAT_RADIO_XM' || key === 'RANK_RADIO_XM') {
    return rankedRadio({ category: a, sub: b, rank: key === 'RANK_RADIO_XM' }, page, signal)
  }
  if (key === 'CAT_RADIO_ME') {
    const filters = (d === undefined ? [c, 0, a, b, 0] : [a, b, c, d, 0]).join('_')
    const r = await get(
      me +
        'dramaapi/filter?filters=' +
        encodeURIComponent(filters) +
        '&order=1&page=' +
        page +
        '&page_size=30',
      signal
    )
    return tiles('ME', 'radio', field(r, 'info', 'Datas'), (t) => [
      t.id,
      t.name,
      t.author || t.type_name,
      t.cover
    ])
  }
  if (key === 'CAT_CV_ME') {
    return combineTagged(
      ['getseiys', 'getorganizations'].map(async (route) => {
        const r = await get(
          me + 'organization/' + route + '?initial=' + q + '&p=' + page + '&page_size=30',
          signal
        )
        if (r.success === false) throw Error('restricted')
        const info = obj(r.info)
        const pagination = obj(info.pagination)
        if (pagination.p != null && Number(pagination.p) !== page) throw Error('schema page')
        const organization = route === 'getorganizations'
        const result = tiles('ME', 'artist', info.Datas, (t) => [
          organization ? (/^[1-9]\d{0,23}$/.test(String(t.id)) ? 'org_' + t.id : '') : t.id,
          t.name || t.username,
          organization ? '社团' + (t.intro ? ' · ' + clean(t.intro) : '') : t.profile,
          t.avatar
        ])
        return { ...result, more: typeof pagination.hasMore === 'boolean' ? pagination.hasMore : undefined }
      }),
      signal
    )
  }
  if (key === 'NEW_PLAYLIST_ME' || key === 'CAT_PLAYLIST_ME' || key === 'EXP_PLAYLIST_ME') {
    const explore = key === 'EXP_PLAYLIST_ME'
    const path = explore
      ? 'explore/getAlbumFromTag/' + q
      : 'explore/tagalbum?order=' +
        (key === 'NEW_PLAYLIST_ME' ? 1 : 0) +
        '&tid=' +
        q +
        '&p=' +
        page +
        '&pagesize=30'
    const data = json(await body(me + path, signal))
    const list = asRows(explore ? data : obj(data).albums)
    const result = tiles('ME', 'playlist', explore ? pageRows(list, page) : list, (t) => [
      t.id,
      t.title,
      t.username,
      t.front_cover || t.cover_image
    ])
    return explore ? localPage(result, list.length, page) : result
  }
  if (key === 'EXP_PROGRAM_ME') return programs(ctx, q)
  if (key === 'INDEX_CAT_PROGRAM_ME')
    return combineTagged([programs(ctx, q, 1), programs(ctx, q, 0)], signal)
  if (key === 'CAT_ALBUM_DB') {
    const $ = load(
      await body('https://music.douban.com/tag/' + q + '?start=' + (page - 1) * 20 + '&type=T', signal)
    )
    const rows = $('tr.item')
      .toArray()
      .map((el) => {
        const link = $(el).find('.pl2 a').first()
        return {
          id: link.attr('href')?.match(/subject\/(\d+)/)?.[1],
          name: link.text(),
          artist: $(el).find('p.pl').text().split('/')[0],
          cover: $(el).find('img').attr('src')
        }
      })
    if (!rows.length && /验证|登录豆瓣|异常请求/.test($('title').text())) throw Error('restricted')
    return {
      ...tiles('DB', 'album', rows, (t) => [t.id, t.name, t.artist, t.cover]),
      more: !!$('.next a,a[rel=next]').length
    }
  }
  if (key === 'CAT_RADIO_DB') {
    const rows = json(
      await body(
        'https://movie.douban.com/j/chart/top_list?type=' +
          q +
          '&interval_id=100:90&action=&start=' +
          offset +
          '&limit=30',
        signal
      )
    )
    return tiles('DB', 'radio', rows, (t) => [t.id, t.title, t.release_date, t.cover_url])
  }
  if (key === 'CAT_GAME_RADIO_DB') {
    const data = await get(
      'https://www.douban.com/j/ilmen/game/search?genres=' +
        encodeURIComponent(a) +
        '&platforms=' +
        encodeURIComponent(b) +
        '&more=' +
        page +
        '&sort=rating',
      signal
    )
    return {
      ...tiles('DB', 'radio', data.games, (t) => ['game_' + t.id, t.title, t.platforms || '游戏', t.cover]),
      more: Number(data.more) > page
    }
  }
  if (key === 'VIDEO_FA') {
    const videos = async (type: string, category: string) => {
      const $ = load(
        await body(
          'https://www.chatcyf.com/' +
            type +
            '/' +
            (category ? encodeURIComponent(category) + '/' : '') +
            (page > 1 ? 'page/' + page + '/' : ''),
          signal
        )
      )
      const items = $('.post.list')
        .toArray()
        .flatMap((el) => {
          const a = $(el).find('.con h3 a')
          return metadata(
            remoteTrack(
              'FA',
              a.attr('href')?.match(/topics\/(\d+)/)?.[1],
              a.text(),
              $(el).find('.author a').text() || '发姐',
              'MV',
              0,
              true
            ),
            $(el).find('.img img').attr('src')
          )
        })
      return {
        items: [],
        songs: items,
        more: !!$('.next,.nextpostslink,.next-page').length || items.length >= 10
      }
    }
    if (a) return videos('video', a)
    if (b) return videos('teaparty', b)
    return combineTagged([videos('video', ''), videos('teaparty', '')], signal)
  }
  if (key === 'VIDEO_LZ') {
    // Java translates 24-item provider pages into 30-item result pages.
    const perPage = 24,
      first = Math.floor(offset / perPage) + 1,
      skip = offset % perPage
    const rows = []
    let total = 0
    for (let n = first; rows.length < 30 && n <= first + 2; n++) {
      const r = await get('https://www.lizhinb.com/api/v1/videos?category=' + q + '&page=' + n, signal)
      const chunk = asRows(r.items)
      total = Number(r.total) || 0
      rows.push(...chunk.slice(n === first ? skip : 0))
      if (!chunk.length || n >= Number(r.pages) || !r.pages) break
    }
    const result = tracks(rows.slice(0, 30), (t) =>
      metadata(remoteTrack('LZ', t.slug || t.id, t.title, '李志', 'MV', 0, true), t.image)
    )
    return localPage(result, total || offset + result.songs.length, page)
  }
  throw Error('schema ' + key)
}
