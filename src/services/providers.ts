import { fiveSingSearch } from './fiveSingApi'
import { catalogueQuality } from './catalogueQuality'
import { qiDirectory } from './qiDirectory'
import { sodaCover } from './sodaCover'
import { videoPart } from '../shared/related'
import JSON5 from 'json5'
import { createHash } from 'node:crypto'
import { kuwoSongs, qqSearch, miguSearch, sodaSearchUrl } from './searchApi'
import { qqSong, kwSong, metadata } from './catalogue'
import { miguTrack, bilibili } from './stations'
import type { Local } from '../shared/model'
import { body, clean, field, json, obj, remoteTrack, rowsOf, credits } from './remote'
export { body, clean, field, json, names, obj, remoteTrack, rowsOf } from './remote'
export function providerResults(key: string, data: unknown): Local[] {
  const list: Record<string, unknown> = {
    QQ: field(data, 'req', 'data', 'body', 'song', 'list'),
    KW: field(data, 'abslist'),
    MG: field(data, 'songResultData', 'resultList'),
    XM: field(data, 'data', 'track', 'docs'),
    QI: field(data, 'data', 'typeTrack'),
    ME: field(data, 'info', 'Datas'),
    FS: field(data, 'list') ?? field(data, 'data', 'list'),
    QS: rowsOf(field(data, 'result_groups'))[0]?.data
  }
  const items = list[key]
  if (key === 'QQ') {
    for (const code of [obj(data).code, field(data, 'req', 'code')]) {
      if (code != null && Number(code) !== 0) throw Error('schema ' + String(code))
    }
    if (items == null && field(data, 'req', 'data', 'meta', 'sum') === 0) return []
  }
  if (
    (key === 'XM' && field(data, 'data', 'riskLevel')) ||
    (key === 'QI' && Number(obj(data).errno) === 22001)
  )
    throw Error('restricted')
  if (!Array.isArray(items)) throw Error('schema ' + String(obj(data).code ?? ''))
  return items
    .flat(1)
    .slice(0, 100)
    .flatMap((v) => {
      const t = obj(v)
      switch (key) {
        case 'QQ':
          return qqSong(t)
        case 'KW':
          return kwSong(t)
        case 'MG':
          return miguTrack(t)
        case 'XM':
          return metadata(
            remoteTrack(
              key,
              t.id || t.trackId,
              t.title || t.trackName,
              t.nickname || t.anchorName,
              t.albumTitle,
              t.duration
            ),
            t.coverPath || t.cover || t.albumCoverPath,
            {
              isPaid: t.isPaid,
              canDownload: t.canDownload,
              credits: [{ id: t.uid || t.anchorId, name: clean(t.nickname || t.anchorName) }],
              releaseId: t.albumId
            }
          )
        case 'QI':
          return metadata(remoteTrack(key, t.TSID, t.title, t.artist, t.albumTitle, t.duration), t.pic, {
            qualityType: catalogueQuality('QI', t),
            credits: credits(t.artist, 'artistCode'),
            releaseId: t.albumAssetCode,
            isVip: t.isVip,
            canDownload: t.canDownload
          })
        case 'ME':
          return metadata(
            remoteTrack(key, t.id, t.soundstr, t.username, t.drama_name, Number(t.duration) / 1000),
            t.front_cover,
            {
              releaseId: t.drama_id,
              payType: t.pay_type,
              needPay: t.need_pay || t.episode_vip,
              download: t.download,
              credits: [{ id: t.user_id || t.userId, name: clean(t.username) }]
            }
          )
        case 'FS':
          return t.songId
            ? metadata(
                remoteTrack(
                  key,
                  clean(t.typeEname || t.songType || t.type) + '_' + t.songId,
                  t.songName,
                  t.singer
                ),
                undefined,
                {
                  credits: [{ id: t.singerId, name: clean(t.singer) }],
                  canDownload: t.canDownload ?? t.can_download,
                  allowDownload: t.allowDownload,
                  downloadPage: t.status === 1 && !!t.downloadurl
                }
              )
            : []
        case 'QS': {
          const track = obj(field(t, 'entity', 'track'))
          const songs = remoteTrack(
            key,
            track.id,
            track.name,
            track.artists,
            obj(track.album).name,
            Number(track.duration) / 1000
          )
          return metadata(songs, sodaCover(track) || sodaCover(track.album), {
            qualityType: catalogueQuality('QS', track),
            credits: credits(track.artists),
            releaseId: obj(track.album).id,
            onlyVipPlay: obj(track.label_info).only_vip_playable,
            onlyVipDownload: obj(track.label_info).only_vip_download
          })
        }
        default:
          return []
      }
    })
}
export async function querySource(
  key: string,
  q: string,
  page: number,
  signal: AbortSignal,
  categoryId = ''
) {
  if (key === 'QQ') return providerResults('QQ', await qqSearch(q, 0, page, signal))
  if (key === 'MG') {
    try {
      return providerResults('MG', await miguSearch(q, 'song', page, signal))
    } catch (error) {
      signal.throwIfAborted()
      const { publicMiguResults } = await import('./stations')
      return (await publicMiguResults('song', q, page, signal, error)).songs
    }
  }
  if (key === 'QI')
    return providerResults(
      key,
      await qiDirectory('search', { type: '1', pageSize: '30', pageNo: String(page), word: q }, signal)
    )
  if (key === 'FS') {
    try {
      return providerResults(key, await fiveSingSearch(q, 'music', page, signal))
    } catch (error) {
      signal.throwIfAborted()
      const { fiveSingMatches } = await import('./fiveSing')
      return (await fiveSingMatches('song', q, page, signal, error)).songs
    }
  }
  const term = encodeURIComponent(q)
  const routes: Record<string, string> = {
    KW: kuwoSongs(q, page),
    XM:
      'https://www.ximalaya.com/revision/search/main?kw=' +
      term +
      '&core=track&condition=relation&spellchecker=true&device=iPhone&fq=&paidFilter=false&rows=30&page=' +
      page,
    ME:
      'https://www.missevan.com/sound/getsearch?cid=' +
      encodeURIComponent(categoryId) +
      '&type=3&page_size=30&p=' +
      page +
      '&s=' +
      term,
    HF: 'https://www.hifiti.net/search' + (page === 1 ? '?keyword=' + term : '/' + term + '/' + page),
    GG: 'https://www.gggmusic.com/search-' + term.replace(/-/g, '%2D').replace(/%/g, '_') + '.htm',
    QS: key === 'QS' ? sodaSearchUrl('track', q, page) : ''
  }
  if (!Object.hasOwn(routes, key)) throw Error('source')
  let text: string
  try {
    text = await body(routes[key], signal)
  } catch (error) {
    signal.throwIfAborted()
    if (
      key === 'QS' &&
      error instanceof Error &&
      /^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT)$/.test(String(obj(error.cause).code))
    )
      return sodaSearchFallback(term, page, signal)
    throw error
  }
  if (key === 'QS' && !text.trim()) return sodaSearchFallback(term, page, signal)
  if (key === 'HF') return forumSongs(key, text)
  if (key === 'GG') {
    const { forumListings } = await import('./forumCatalogue')
    return forumListings(key, text, undefined, page * 30).slice((page - 1) * 30)
  }
  return providerResults(key, key === 'KW' ? JSON5.parse(text) : json(text))
}
// The public backup ignores real_offset. Java requests one bounded result set and slices it locally.
async function sodaSearchFallback(term: string, page: number, signal: AbortSignal) {
  if (page > 7) return []
  const response = json(
    await body(
      'https://api-vehicle.volcengine.com/v2/search/type?keyword=' +
        term +
        '&search_type=music&real_offset=0&limit=200&search_source=qishui',
      signal
    )
  )
  const list = field(response, 'data', 'list')
  if (!Array.isArray(list)) throw Error('schema')
  return rowsOf(list.slice((page - 1) * 30, Math.min(200, page * 30))).flatMap((t) => {
    const author = obj(t.author_info),
      flags = obj(t.qishui_label_info)
    return metadata(
      remoteTrack('QS', t.item_id, t.title, author.name, t.collection_name, t.duration),
      sodaCover(t),
      {
        credits: credits([author], 'user_id'),
        onlyVipPlay: flags.only_vip_playable,
        onlyVipDownload: flags.only_vip_download
      }
    )
  })
}
export async function forumSongs(key: string, text: string) {
  const { forumListings } = await import('./forumCatalogue')
  return forumListings(key, text)
}

// Unlike offset-based searches, the next page starts at the last returned video ID.
const yyCursors = new Map<string, { at: number; id: string }>()
async function yyVideos(url: string, q: string, page: number, signal: AbortSignal) {
  const key = (n: number) => JSON.stringify([q, n])
  let start = page
  while (start > 1) {
    const prev = yyCursors.get(key(start))
    if (prev && Date.now() - prev.at < 600000) break
    if (page - start >= 5) throw Error('cursor')
    start--
  }
  let cursor = start === 1 ? '0' : yyCursors.get(key(start))!.id
  let videos: Local[] = []
  for (let p = start; p <= page; p++) {
    signal.throwIfAborted()
    if (!cursor) return []
    const data = obj(
      json(
        await body(url, signal, {
          searchType: 'MV',
          key: q,
          size: 30,
          sinceId: cursor,
          requestTagRows: ['sortType', 'source', 'duration'].map((key, i) => ({
            key,
            chosenTags: [i === 0 ? 'COMPREHENSIVE' : '-1']
          }))
        })
      )
    )
    if ([401, 403, 451].includes(Number(data.code))) throw Error('restricted')
    if (!Array.isArray(data.data)) throw Error('schema')
    const list = rowsOf(data.data).slice(0, 60)
    videos = list.flatMap((r) =>
      metadata(
        remoteTrack(
          'YY',
          r.id,
          r.title || r.name,
          r.artists || r.artist || r.author,
          'MV',
          obj(r.fullClip).duration,
          true
        ),
        r.headImg,
        { credits: credits(r.artists), canDownload: r.canDownload, isVip: r.isVip }
      )
    )
    signal.throwIfAborted()
    const last = clean(list.at(-1)?.id)
    if (cursor === last) return []
    cursor = /^\d{1,24}$/.test(last) ? last : ''
    if (yyCursors.size >= 256) yyCursors.delete(yyCursors.keys().next().value!)
    yyCursors.set(key(p + 1), { id: cursor, at: Date.now() })
  }
  return videos
}
export async function auxiliary(source: string, q: string, page: number, signal: AbortSignal) {
  if (source === 'BI') return (await bilibili({ kind: 'mv', source, term: q, page, signal })).songs
  const t = encodeURIComponent(q)
  const routes: Record<string, string> = {
    HK:
      'https://haokan.baidu.com/haokan/ui-search/pc/search/video?query=' +
      t +
      '&type=video&rn=30&pn=' +
      page,
    DT:
      'https://www.duitang.com/napi/album/list/by_search/?kw=' +
      t +
      '&type=album&limit=30&start=' +
      (page - 1) * 30,
    DB: 'https://www.douban.com/j/search?cat=1003&q=' + t + '&start=' + (page - 1) * 20,
    YY: 'https://search-api.yinyuetai.com/search/get_search_result.json',
    LZ: 'https://www.lizhinb.com/api/v1/music/albums?per_page=30&page=' + page,
    FA: 'https://www.chatcyf.com/radio/'
  }
  if (!Object.hasOwn(routes, source)) throw Error('source')
  if (source === 'YY') return yyVideos(routes.YY, q, page, signal)
  const text = await body(routes[source], signal)
  if (source === 'FA') {
    const { load } = await import('cheerio')
    const $ = load(text),
      items: Local[] = []
    const player = $('#aplayer1'),
      musicset = player.attr('data-songs'),
      nonce = player.attr('data-_nonce')
    if (musicset && nonce) {
      const query = new URLSearchParams({ action: 'hermit', musicset, _nonce: nonce })
      const info = json(await body('https://www.chatcyf.com/wp-admin/admin-ajax.php?' + query, signal))
      const catalog = rowsOf(field(info, 'msg', 'songs'))
      for (const t of catalog.slice((page - 1) * 30, page * 30)) {
        const item = remoteTrack('FA', t.id, t.title, t.author)[0]
        if (item) {
          const link = typeof t.url === 'string' ? URL.parse(t.url)?.href : ''
          if (link && /^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(link))
            item.remote!.url = link
          items.push(item)
        }
      }
    }
    $('audio[src],audio source[src],a[href$=".mp3"]').each((_, el) => {
      const url = $(el).attr('src') || $(el).attr('href') || ''
      if (!/^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(url)) return
      const item = remoteTrack(
        source,
        createHash('sha256').update(url).digest('hex'),
        $(el).attr('title') || decodeURIComponent(url.split('/').pop()!.slice(0, -4)),
        '发姐'
      )[0]
      if (item) {
        item.remote!.url = url
        items.push(item)
      }
    })
    if (!items.length) throw Error('no public audio')
    return items
  }
  const data = json(text)
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(obj(data).code)))
    throw Error('restricted')
  if (source === 'DB') {
    const { load } = await import('cheerio')
    const results = obj(data).items
    if (!Array.isArray(results)) throw Error('schema')
    return results.flatMap((raw) => {
      const $ = load(String(raw)),
        a = $('.result h3 a')
      return remoteTrack(
        source,
        a.attr('onclick')?.match(/sid:\s*(\d+)/)?.[1],
        a.text(),
        $('.subject-cast').text(),
        '专辑'
      )
    })
  }
  const values =
    source === 'LZ' ? obj(data).items : field(data, 'data', source === 'DT' ? 'object_list' : 'list')
  if (!Array.isArray(values)) throw Error('schema')
  return rowsOf(values)
    .slice(0, 60)
    .flatMap((v) =>
      remoteTrack(
        source,
        v.bvid || v.vid || v.slug || v.id,
        v.name || v.title,
        v.author || obj(v.owner).name || v.artist || obj(v.user).username,
        ['DT', 'LZ'].includes(source) ? '专辑' : 'MV',
        0,
        ['HK', 'BI', 'YY'].includes(source)
      )
    )
}
export async function sourcePage(t: Local, signal: AbortSignal) {
  if (t.source === 'NC' && t.video) {
    const key =
      t.remote?.mlogId || (Number(t.remote?.videoType ?? t.remote?.type) === 2 ? t.remote?.id : undefined)
    if (key) {
      const { ncWeapi } = await import('./neteaseApi')
      if (!/^[\w-]{1,120}$/.test(String(key))) return
      const result = await ncWeapi('mlog/video/convert/id', { mlogId: String(key) }, signal)
      const id = String(result.data || '')
      if (/^[\w-]{1,120}$/.test(id)) return 'https://music.163.com/#/video?id=' + id
      return
    }
    if (
      Number(t.remote?.videoType ?? t.remote?.type) === 1 &&
      /^[\w-]{1,120}$/.test(String(t.remote?.id || ''))
    )
      return 'https://music.163.com/#/video?id=' + t.remote?.id
  }
  return pageFor(t)
}
export function pageFor(t: Local) {
  const id = String(t.remote?.id)
  if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return
  const part = t.video && t.source === 'BI' && videoPart(id)
  if (part) return 'https://www.bilibili.com/video/' + part.bvid + '?p=' + part.page
  const slug = String(t.remote?.slug || '')
  const pages: Record<string, string> = {
    NC: 'https://music.163.com/#/' + (t.video ? (/^\d+$/.test(id) ? 'mv' : 'video') : 'song') + '?id=' + id,
    KG: t.video
      ? 'https://www.kugou.com/mvweb/html/mv_' + id + '.html'
      : 'https://www.kugou.com/song/#hash=' +
        (/^[a-f0-9]{32}$/i.test(String(t.remote?.hash)) ? t.remote?.hash : id),
    FA: t.video ? 'https://www.chatcyf.com/topics/' + id + '/' : 'https://www.chatcyf.com/radio/',
    FS: t.video
      ? 'https://5sing.kugou.com/mv/' + id + '.html'
      : 'https://5sing.kugou.com/' + id.replace('_', '/') + '.html',
    QQ: 'https://y.qq.com/n/ryqq/' + (t.video ? 'mv' : 'songDetail') + '/' + id,
    KW: 'https://www.kuwo.cn/play_detail/' + id,
    MG: 'https://music.migu.cn/v3/music/song/' + id,
    QI: 'https://music.91q.com/' + (t.video ? 'video/' : 'song/') + id,
    XM: 'https://www.ximalaya.com/sound/' + id,
    ME: 'https://www.missevan.com/sound/player?id=' + id,
    QS: 'https://www.qishui.com/share/track?track_id=' + id,
    GG: 'https://www.gggmusic.com/thread-' + id + '.htm',
    HF: 'https://www.hifiti.net/music/' + id,
    BI: 'https://www.bilibili.com/' + (t.video ? 'video/' : 'audio/au') + id,
    HK: 'https://haokan.baidu.com/v?vid=' + id,
    DB: 'https://music.douban.com/subject/' + id + '/',
    DT: 'https://www.duitang.com/album/?id=' + id,
    LZ:
      'https://www.lizhinb.com/' +
      (t.video ? 'video/' : t.album === '专辑' ? 'album/' : 'gequ/') +
      (/^[a-z0-9_-]{1,120}$/i.test(slug) ? slug : id),
    YY: 'https://www.yinyuetai.com/video/' + id
  }
  if (t.source && Object.hasOwn(pages, t.source)) return pages[t.source]
}
