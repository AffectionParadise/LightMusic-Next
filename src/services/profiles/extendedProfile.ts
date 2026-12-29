import { hkVideos } from '../sources/hk/author'
import { dtProfile } from './dtProfile'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import { qiDirectory, qiId } from '../catalogue/qiDirectory'
import { qiCards, qiPage } from '../catalogue/qiCards'
import { forumAuthor } from '../catalogue/forumCatalogue'

import { biliAuthor } from '../media/biliAudio'
import { load } from 'cheerio'
import {
  get,
  asRows,
  tiles,
  resultCount,
  type Results,
  type Row
} from '../catalogue/catalogue'
import { obj, field, clean, body } from '../media/remote'
import { fiveSingDirectory } from '../integrations/fiveSing'
import { filmPictures } from '../catalogue/gallery'
import { filmography } from '../sources/db/filmography'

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
  if (kind === 'playlistSubscribersId' && source === 'NC') return subscribers(id, page, signal)
  if (kind === 'userFansId' || kind === 'userFollowsId')
    return connections(source, id, kind === 'userFansId', page, signal)
  if (source === 'FS' && (kind === 'userId' || kind === 'userCoversId' || kind === 'userBackingId'))
    return fiveSingDirectory({ source, kind, term: id, page, signal })
  if (source === 'DB' && kind === 'artistId') return filmography(id, page, signal)
  if (source === 'DB' && ['artistFansId', 'artistPartnersId', 'radioArtistsId'].includes(kind))
    return filmPeople(kind, id, page, signal)
  if (kind === 'artistPhotosId' && source === 'DB') return filmPictures(id, page, 'artist', signal)
  if ((source === 'HF' || source === 'GG') && kind === 'userId')
    return forumAuthor(source, id, page, signal)
  if (source === 'BI' && ['userId', 'userHotId', 'userAudioSavedId'].includes(kind))
    return biliAuthor(id, page, signal, kind === 'userHotId' ? 2 : kind === 'userAudioSavedId' ? 3 : 1)
  if (kind === 'userId' && source === 'HK') return hkVideos(id, page, signal)
  if (
    source === 'ME' &&
    (kind === 'artistPartnersId' ||
      kind === 'artistFansId' ||
      (kind === 'artistId' && id.startsWith('org_')))
  )
    return organization(kind, id, page, signal)
  if (
    kind === 'radioSubscribersId' ||
    kind === 'radioArtistsId' ||
    kind === 'artistFansId' ||
    (source === 'QI' && kind === 'artistAlbumsId')
  )
    return credits(source, kind, id, page, signal)
}
async function organization(kind: string, id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!/^org_[1-9]\d{0,23}$/.test(id)) throw Error('id')
  const group = kind === 'artistPartnersId' ? 'cast' : kind === 'artistFansId' ? 'staff' : 'drama'
  const r = await get(
    'https://www.missevan.com/organization/' + group + '?organization_id=' + id.slice(4) + '&page=' + page,
    signal
  )
  if (r.success === false) throw Error('restricted')
  const data = obj(r.info),
    pagination = obj(data.pagination)
  if (pagination.page != null && Number(pagination.page) !== page) throw Error('schema page')
  const list = asRows(data[group]).filter((t) => /^[1-9]\d{0,23}$/.test(String(t.id)))
  const result =
    group === 'drama'
      ? tiles('ME', 'radio', list, (t) => [t.id, t.name, t.abstract, t.cover])
      : tiles('ME', group === 'staff' ? 'user' : 'artist', list, (t) => [t.id, t.name, '', t.avatar])
  const total = resultCount(pagination.count)
  const size = resultCount(pagination.page_size) || 20
  return {
    ...result,
    total,
    more: list.length > 0 && (total === undefined ? list.length === size : page * size < total)
  }
}
async function subscribers(id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!/^[1-9]\d{0,19}$/.test(id)) throw Error('id')
  const offset = (page - 1) * 30
  const data = await ncWeapi('playlist/subscribers', { id, offset, limit: 30 }, signal)
  const rows = asRows(data.subscribers)
  const result = tiles(
    'NC',
    'user',
    rows.filter((t) => /^[1-9]\d{0,19}$/.test(String(t.userId))),
    (t) => [
      t.userId,
      t.nickname,
      t.signature,
      t.avatarUrl,
      {
        userStats: {
          gender: Number(t.gender) === 1 ? 'male' : Number(t.gender) === 2 ? 'female' : undefined
        }
      }
    ]
  )
  const count = Number(data.total)
  const total = Number.isSafeInteger(count) && count >= offset + rows.length ? count : undefined
  return {
    ...result,
    total,
    more:
      rows.length > 0 &&
      (typeof data.more === 'boolean'
        ? data.more
        : total == null
          ? rows.length === 30
          : offset + rows.length < total)
  }
}
async function credits(source: string, kind: string, id: string, page: number, signal: AbortSignal) {
  const start = (page - 1) * 30
  if (source === 'QI') {
    const artistCode = await qiId('artist', id, signal)
    const r = await qiDirectory('artist/album', { artistCode, pageNo: String(page), pageSize: '30' }, signal)
    const data = obj(r.data)
    return qiPage(qiCards('album', data.result), data, page)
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
    const r = fans
      ? await ncEapi(
          `/api/user/getfolloweds/${id}`,
          { userId: id, time: 0, offset: start, limit: 30, getcounts: true },
          signal
        )
      : await ncWeapi(`user/getfollows/${id}`, { offset: start, limit: 30, order: true }, signal)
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
    if ([-403, -352, -412].includes(Number(r.code))) throw Error('restricted')
    if (r.code !== 0) throw Error('schema ' + r.code)
    return paged(
      tiles(source, 'user', field(r, 'data', 'list'), (t) => [t.mid, t.uname, t.sign, t.face]),
      field(r, 'data', 'total'),
      page
    )
  }
  if (source === 'DT') return dtProfile(fans ? 'fans' : 'follows', id, page, signal)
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

async function filmPeople(kind: string, id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const cast = kind === 'radioArtistsId',
    fans = kind === 'artistFansId'
  const path = cast
    ? 'subject/' + id + '/celebrities/'
    : 'celebrity/' + id + '/' + (fans ? 'fans' : 'partners') + '?start=' + (page - 1) * (fans ? 20 : 10)
  const html = await body('https://movie.douban.com/' + path, signal)
  if (/captcha|access denied|安全验证/i.test(html)) throw Error('restricted')
  const $ = load(html)
  const rows: Row[] = []
  for (const el of $(
    cast ? 'li.celebrity' : fans ? 'dl.obu' : '.partners.item'
  ).toArray()) {
    const box = $(el),
      a = box.find(cast ? 'span.name a' : fans ? 'dd a' : '.info a').first()
    const href = a.attr('href') || ''
    const id = href.match(fans ? /\/people\/([\w-]+)/ : /\/celebrity\/(\d+)/)?.[1]
    rows.push({
      id,
      name: clean(a.text()),
      by: clean(box.find('.role').first().text()),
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
    ...tiles('DB', fans ? 'user' : 'artist', rows, (t) => [t.id, t.name, t.by, t.pic]),
    more: !cast && !!$('.paginator .next a').length
  }
}
