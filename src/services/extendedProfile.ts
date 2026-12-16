import { biliAuthor } from './biliAudio'
import { load } from 'cheerio'
import { get, asRows, tiles, tracks, metadata, seconds, type Results, type Row } from './catalogue'
import { obj, field, clean, body, remoteTrack } from './remote'
import { fiveSingDirectory } from './fiveSing'
import { filmPictures } from './gallery'

function paged(data: Results, total: unknown, page: number, size = 30): Results {
  const count = Number(total)
  const more =
    Number.isSafeInteger(count) && count >= 0
      ? page * size < count
      : data.items.length + data.songs.length >= size
  return { ...data, more }
}
export function extendedProfile(
  source: string,
  kind: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> | undefined {
  if (kind === 'userFansId' || kind === 'userFollowsId')
    return connections(source, id, kind === 'userFansId', page, signal)
  if (source === 'FS' && (kind === 'userId' || kind === 'userCoversId' || kind === 'userBackingId'))
    return fiveSingDirectory({ source, kind, term: id, page, signal })
  if (source === 'DB' && ['artistId', 'artistFansId', 'artistPartnersId', 'radioArtistsId'].includes(kind))
    return filmPeople(kind, id, page, signal)
  if (kind === 'artistPhotosId' && source === 'DB') return filmPictures(id, page, 'artist', signal)
  if (source === 'BI' && kind === 'userId') return biliAuthor(id, page, signal)
  if ((kind === 'userVideosId' && source === 'BI') || (kind === 'userId' && source === 'HK'))
    return videos(source, id, page, signal)
  if (
    kind === 'radioSubscribersId' ||
    kind === 'radioArtistsId' ||
    kind === 'artistFansId' ||
    (source === 'QI' && kind === 'artistAlbumsId')
  )
    return credits(source, kind, id, page, signal)
}
async function credits(source: string, kind: string, id: string, page: number, signal: AbortSignal) {
  const start = (page - 1) * 30
  if (source === 'QI') {
    const r = await get(
      'https://music.91q.com/v1/artist/album?artistCode=' + id + '&pageNo=' + page + '&pageSize=30',
      signal
    )
    if (Number(r.errno) !== 22000) throw Error('schema ' + r.errno)
    return paged(
      tiles(source, 'album', field(r, 'data', 'result'), (t) => [
        t.albumAssetCode,
        t.title,
        t.artist || t.releaseDate,
        t.pic
      ]),
      field(r, 'data', 'total'),
      page
    )
  }
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  if (source === 'ME') {
    const r = await get('https://www.missevan.com/dramaapi/getdrama?drama_id=' + id, signal)
    if (r.success === false) throw Error('restricted')
    return {
      ...tiles(source, 'artist', field(r, 'info', 'cvs'), (row) => {
        const t = obj(row.cv_info)
        return [t.id, t.name, row.character || row.role || t.role, t.icon]
      }),
      more: false
    }
  }
  if (source !== 'NC') throw Error('source')
  const radio = kind === 'radioSubscribersId'
  const path = radio
    ? 'djradio/subscriber?id=' + id + '&time=-1&limit=1000&total=true'
    : 'artist/fans/get?id=' + id + '&limit=30&offset=' + start
  const r = await get('https://music.163.com/api/' + path, signal)
  if (r.code !== 200) throw Error('schema ' + r.code)
  const list = asRows(radio ? r.subscribers : r.data)
  const entries = tiles(source, 'user', radio ? list.slice(start, start + 30) : list, (row) => {
    const t = radio ? row : obj(row.userProfile)
    return [t.userId, t.nickname, t.signature, t.avatarUrl]
  })
  return radio
    ? { ...entries, total: list.length, more: start + 30 < list.length }
    : paged(entries, r.total, page)
}

async function connections(
  source: string,
  id: string,
  fans: boolean,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const start = (page - 1) * 30
  const pull = (url: string) => get(url, signal)
  if (source === 'NC') {
    const r = await pull(
      'https://music.163.com/api/user/' +
        (fans ? 'getfolloweds/' : 'getfollows/') +
        id +
        '?offset=' +
        start +
        '&limit=30&order=true'
    )
    if (r.code !== 200) throw Error('schema ' + r.code)
    const result = tiles(source, 'user', fans ? r.followeds : r.follow, (t) => [
      t.userId,
      t.nickname,
      t.signature,
      t.avatarUrl
    ])
    return typeof r.more === 'boolean' ? { ...result, more: r.more } : paged(result, r.size, page)
  }
  if (source === 'ME') {
    const r = await pull(
      'https://www.missevan.com/person/getuserattention?type=' +
        (fans ? 1 : 0) +
        '&user_id=' +
        id +
        '&p=' +
        page +
        '&page_size=30'
    )
    if (r.success === false) throw Error('restricted')
    return paged(
      tiles(source, 'user', field(r, 'info', 'Datas'), (t) => [
        t.id,
        t.username,
        t.userintro,
        t.boardiconurl2 || t.avatar
      ]),
      field(r, 'info', 'pagination', 'count'),
      page
    )
  }
  if (source === 'BI') {
    const r = await pull(
      'https://api.bilibili.com/x/relation/' +
        (fans ? 'followers' : 'followings') +
        '?vmid=' +
        id +
        '&pn=' +
        page +
        '&ps=30'
    )
    if (r.code !== 0) throw Error('schema ' + r.code)
    return paged(
      tiles(source, 'user', field(r, 'data', 'list'), (t) => [t.mid, t.uname, t.sign, t.face]),
      field(r, 'data', 'total'),
      page
    )
  }
  if (source === 'XM') {
    const r = await pull(
      'https://www.ximalaya.com/revision/user/' +
        (fans ? 'fans' : 'following') +
        '?uid=' +
        id +
        '&page=' +
        page +
        '&pageSize=30&keyWord='
    )
    if (r.ret !== 200 || obj(r.data).riskLevel) throw Error('restricted')
    return paged(
      tiles(source, 'user', field(r, 'data', fans ? 'fansPageInfo' : 'followingsPageInfo'), (t) => [
        t.uid,
        t.anchorNickName,
        t.personalSignature,
        t.coverPath
      ]),
      field(r, 'data', 'totalCount'),
      page
    )
  }
  if (source === 'DT') {
    const r = await pull(
      'https://www.duitang.com/napi/friendship/' +
        (fans ? 'fans' : 'follows') +
        '/?user_id=' +
        id +
        '&start=' +
        start +
        '&limit=30'
    )
    if (Number(r.status) !== 1) throw Error('restricted')
    return paged(
      tiles(source, 'user', field(r, 'data', 'object_list'), (t) => [
        t.id,
        t.username,
        t.signature,
        t.avatar
      ]),
      field(r, 'data', 'total'),
      page
    )
  }
  if (source === 'FS') {
    const host = 'https://5sing.kugou.com/'
    const $ = load(await body(host + id + '/' + (fans ? 'fans' : 'friend') + '/' + page + '.html', signal))
    const list = $(
      '.follow_list li a,.friend_list li a,.fans_list li a,dl.c_wap h2 a,.single_care li a,dl.c_ft h2 a'
    )
      .toArray()
      .map((el) => {
        const a = $(el),
          url = URL.parse(a.attr('href') || '', host)
        if (!url || url.hostname !== '5sing.kugou.com') return {}
        return {
          id: url.pathname.match(/^\/(\d+)\/?(?:default\.html)?$/)?.[1],
          name: a.attr('title') || a.text(),
          cover: a.find('img').first().attr('src')
        }
      })
    return {
      ...tiles('FS', 'user', list, (t) => [t.id, t.name, '', t.cover]),
      more:
        !!$('a.page_t_next').length ||
        $('a')
          .toArray()
          .some((el) => /下一页/.test($(el).text()))
    }
  }
  throw Error('source')
}

const videoCursors = new Map<string, { next: string; until: number }>()
async function videos(source: string, id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  if (source === 'BI') {
    const r = await get(
      'https://api.bilibili.com/x/space/wbi/arc/search?order=pubdate&mid=' + id + '&pn=' + page + '&ps=30',
      signal
    )
    if (r.code !== 0) throw Error('schema ' + r.code)
    const list = tracks(field(r, 'data', 'list', 'vlist'), (t) =>
      metadata(
        remoteTrack('BI', t.bvid, t.title, t.author, 'MV', seconds(t.length || t.duration), true),
        t.pic,
        { credits: [{ id, name: t.author }] }
      )
    )
    return paged(list, field(r, 'data', 'page', 'count'), page)
  }
  const key = (n: number) => id + '/' + n
  const prev = videoCursors.get(key(page))
  if (page > 1 && (!prev || prev.until < Date.now())) throw Error('cursor')
  const cursor = page === 1 ? '' : prev!.next
  const r = await get(
    'https://haokan.baidu.com/web/author/listall?app_id=' + id + '&rn=20&ctime=' + cursor,
    signal
  )
  if (Number(r.errno)) throw Error('schema ' + r.errno)
  const data = obj(r.data),
    next = clean(data.ctime)
  const result = tracks(data.results, (row) => {
    const t = obj(row.content || row)
    return metadata(
      remoteTrack('HK', t.vid, t.title, t.author || t.authorName, 'MV', seconds(t.duration), true),
      t.poster,
      { credits: [{ id, name: t.author || t.authorName }] }
    )
  })
  signal.throwIfAborted()
  const more =
    result.songs.length > 0 &&
    /^\d{1,22}$/.test(next) &&
    next !== cursor &&
    next !== '0' &&
    Number(data.has_more) !== 0
  if (more) {
    if (videoCursors.size >= 256) videoCursors.delete(videoCursors.keys().next().value!)
    videoCursors.set(key(page + 1), { next, until: Date.now() + 600000 })
  } else videoCursors.delete(key(page + 1))
  return { ...result, more }
}

async function filmPeople(kind: string, id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const cast = kind === 'radioArtistsId',
    fans = kind === 'artistFansId',
    films = kind === 'artistId'
  const path = cast
    ? 'subject/' + id + '/celebrities/'
    : 'celebrity/' +
      id +
      '/' +
      (fans ? 'fans' : films ? 'movies' : 'partners') +
      '?start=' +
      (page - 1) * (fans ? 20 : 10) +
      (films ? '&format=pic&sortby=time' : '')
  const html = await body('https://movie.douban.com/' + path, signal)
  if (/captcha|access denied|安全验证/i.test(html)) throw Error('restricted')
  const $ = load(html)
  const rows: Row[] = []
  for (const el of $(
    cast ? 'li.celebrity' : fans ? 'dl.obu' : films ? '.grid_view > ul > li > dl' : '.partners.item'
  ).toArray()) {
    const box = $(el),
      a = box.find(cast ? 'span.name a' : fans ? 'dd a' : films ? 'h6 a' : '.info a').first()
    const href = a.attr('href') || ''
    const id = href.match(
      fans ? /\/people\/([\w-]+)/ : films ? /\/subject\/(\d+)/ : /\/celebrity\/(\d+)/
    )?.[1]
    rows.push({
      id,
      name: clean(a.text()),
      by: clean(box.find('.role,h6 span').first().text()),
      pic:
        box.find('img').first().attr('src') ||
        box
          .find('.avatar')
          .attr('style')
          ?.match(/url\(['"]?([^'")]+)/)?.[1]
    })
  }
  if (!rows.length && !$('#content').length) throw Error('schema')
  return {
    ...tiles('DB', fans ? 'user' : films ? 'radio' : 'artist', rows, (t) => [t.id, t.name, t.by, t.pic]),
    more: !cast && !!$('.paginator .next a').length
  }
}
