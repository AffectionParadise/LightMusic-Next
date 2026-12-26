import { deniesDownload, hasPlaybackBlock } from '../../shared/access'
import { playCount } from '../../shared/playCount'
import { clean, obj, remoteTrack, rowsOf } from '../media/remote'
import {
  asRows,
  get,
  metadata,
  resultCount,
  seconds,
  tiles,
  tracks,
  type Context,
  type Results,
  type Row
} from './catalogue'
import { kgCatalogue } from './kgCatalogue'
import { qiCards, qiPage } from './qiCards'
import { qiDirectory } from './qiDirectory'
import { feedRows, localPage, pageRows } from './tagResults'
import { kgMedia } from './taggedKugou'
import { requireSource } from '../sources/registry'

const numeric = (value: unknown) => /^[1-9]\d{0,23}$/.test(String(value))
const empty = (): Results => ({ items: [], songs: [], more: false })

async function albums(home: boolean, page: number, signal: AbortSignal) {
  if (home && page > 1) return empty()
  const data = home
    ? asRows((await qiDirectory('index', { type: 'song', pageSize: '12' }, signal)).data).find(
        (t) => t.type === 'album'
      )
    : obj(
        (
          await qiDirectory(
            'album/xdpublish',
            {
              type: 'showstart',
              module_name: '秀动发行',
              moreApi: 'v1/album/xdpublish',
              pageSize: '30',
              pageNo: String(page)
            },
            signal
          )
        ).data
      )
  if (!data) return empty()
  const rows = asRows(data.result).filter((t) => /^P\d{1,24}$/.test(String(t.albumAssetCode)))
  const result = qiCards(
    'album',
    rows.map((t) => ({ ...t, releaseDate: t.releaseDate || t.pushTime }))
  )
  return home ? { ...result, more: false } : qiPage(result, data, page)
}

async function dramas(period: number, page: number, signal: AbortSignal) {
  const path = period
    ? 'reward/drama-reward-rank?period=' + period + '&page=' + page + '&page_size=30'
    : 'dramaapi/summerdrama'
  const r = await get('https://www.missevan.com/' + path, signal)
  if (r.success !== true) throw Error('schema')
  const ranks = obj(obj(r.info).ranks)
  const pagination = obj(ranks.pagination)
  if (period && pagination.p != null && Number(pagination.p) !== page) throw Error('schema page')
  if (!period && !Array.isArray(r.info)) throw Error('schema')
  const raw = period
    ? asRows(ranks.Datas)
    : (r.info as unknown[]).flatMap((group, i) => asRows(group).map((t) => ({ ...t, group: i + 1 })))
  const list = raw.filter((t) => numeric(t.id))
  const result = tiles('ME', 'radio', period ? list : pageRows(list, page), (t) => [
    t.id,
    t.name,
    t.author || t.type_name,
    t.cover,
    period ? {} : { description: '夏季专题 · 第 ' + t.group + ' 组' }
  ])
  if (!period) return localPage(result, list.length, page)
  const total = resultCount(pagination.count)
  return {
    ...result,
    total,
    more:
      list.length > 0 &&
      (pagination.maxpage != null
        ? page < Number(pagination.maxpage)
        : total != null
          ? page * 30 < total
          : list.length >= 30)
  }
}

async function discovery(signal: AbortSignal) {
  const data = await kgCatalogue(
    '/homediscoverrec/v1/client/home_discover_rec',
    signal,
    {
      module_key: 'home_discover_rec',
      module_id: '1',
      area_code: '1',
      platform: 'android',
      userid: '0',
      clientver: '20809'
    },
    {
      support: 'only_song',
      userid: 0,
      recall_type: 'song',
      today_play_num: 0,
      pagesize: 30,
      go_ky_extra: [
        { key: 'network', val: '2' },
        { key: 'play_mode', val: '2' },
        { key: 'no_mv_ret', val: '1' }
      ]
    }
  )
  const result = tracks(data.song_info_list, (t) => {
    if (!numeric(t.album_audio_id)) return []
    const hash = clean(t.hash_128)
    return kgMedia({
      ...t,
      hash: '',
      hash_128: /^[a-f\d]{32}$/i.test(hash) && !/^0+$/.test(hash) ? hash : '',
      cover: t.album_cover || t.cover,
      album_id: t.ori_album_id || t.album_id
    })
  })
  return { ...result, more: false }
}

async function effects(page: number, signal: AbortSignal) {
  const data = await kgCatalogue('/pubsongs/v1/get_sound_effect_list', signal, {}, { page, pagesize: 30 })
  const list = asRows(data.info).filter(
    (t) =>
      /^collection_[\w-]{1,69}$/.test(String(t.global_collection_id)) &&
      !Number(t.deleted_or_404) &&
      !Number(t.is_pri)
  )
  const result = tiles('KG', 'playlist', list, (t) => [
    t.global_collection_id,
    t.name,
    t.list_create_username,
    clean(t.pic).replace('{size}', '400'),
    {
      kgGlobalId: clean(t.global_collection_id),
      trackCount: resultCount(t.count),
      creatorId: numeric(t.list_create_userid) ? String(t.list_create_userid) : undefined,
      description: clean(t.intro) || undefined
    }
  ])
  return { ...result, total: resultCount(data.total), more: Number(data.has_next) === 1 }
}

// Page 1 refreshes the editorial snapshot. Never run the full square through tiles' 120-item limit.
async function playlistSquare(page: number, signal: AbortSignal) {
  const list = await feedRows('mgSquare', page, signal, async () => {
    const r = await get(
      'https://app.c.nf.migu.cn/pc/bmw/page-data/playlist-square-recommend/v1.0?templateVersion=2',
      signal
    )
    if (r.code !== '000000') throw Error('schema')
    const seen = new Set<string>()
    const list: Row[] = []
    for (const group of asRows(obj(r.data).contents)) {
      for (const entry of rowsOf(group.contents)) {
        for (const t of Array.isArray(entry.contents) ? rowsOf(entry.contents) : [entry]) {
          const id = clean(t.resId)
          if (Number(t.resType) !== 2021 || !numeric(id) || !clean(t.txt) || seen.has(id)) continue
          seen.add(id)
          list.push({
            id,
            name: t.txt,
            by: t.txt2,
            image: t.img,
            section: clean(entry.title || group.title)
          })
        }
      }
    }
    return list
  })
  return localPage(
    tiles('MG', 'playlist', pageRows(list, page), (t) => [
      t.id,
      t.name,
      t.by,
      t.image,
      { description: clean(t.section) || undefined }
    ]),
    list.length,
    page
  )
}

async function precious(page: number, signal: AbortSignal) {
  const list = await feedRows('biPrecious', page, signal, async () => {
    const r = await get('https://api.bilibili.com/x/web-interface/popular/precious', signal)
    if (r.code !== 0) throw Error('schema ' + Number(r.code))
    return asRows(obj(r.data).list).filter(
      (t) => /^BV[a-zA-Z0-9]{10}$/.test(String(t.bvid)) && numeric(t.aid) && numeric(t.cid)
    )
  })
  const result = tracks(pageRows(list, page), (t) => {
    const owner = obj(t.owner)
    const rights = obj(t.rights)
    const songs = metadata(
      remoteTrack('BI', t.bvid, t.title, owner.name, 'MV', seconds(t.duration), true),
      t.pic,
      {
        credits: [{ id: owner.mid, name: clean(owner.name) }],
        playCount: playCount(obj(t.stat).view)
      }
    )
    for (const item of songs) {
      if (
        hasPlaybackBlock(t) ||
        Number(rights.pay) ||
        Number(t.is_upower_exclusive) ||
        Number(t.is_pay) ||
        Number(t.ugc_pay)
      )
        item.restricted = true
      if (
        deniesDownload(t) ||
        deniesDownload(rights) ||
        (rights.download != null && !Number(rights.download))
      )
        item.noDownload = true
    }
    return songs
  })
  return localPage(result, list.length, page)
}

async function suggestions(signal: AbortSignal) {
  const r = await get('https://haokan.baidu.com/videoui/api/Getvideolandfeed?time=' + Date.now(), signal)
  if (Number(r.errno) !== 0) throw Error('schema')
  const result = tracks(obj(r.data).apiData, (t) => {
    if (!numeric(t.id)) return []
    const cover = clean(t.poster || t.poster_webp).split(/[?#]/, 1)[0]
    return metadata(
      remoteTrack('HK', t.id, t.title, t.author, 'MV', seconds(t.time_length), true),
      cover.startsWith('//') ? 'https:' + cover : cover,
      { playCount: playCount(t.fmplaycnt) }
    )
  })
  return { ...result, more: false }
}

export async function catalogueFeed({ source, page, signal }: Context, code: string): Promise<Results> {
  switch (code) {
    case 'qiHome':
    case 'qiShow':
      return albums(code === 'qiHome', page, signal)
    case 'meWeek':
      return dramas(1, page, signal)
    case 'meMonth':
      return dramas(2, page, signal)
    case 'meAll':
      return dramas(3, page, signal)
    case 'meSummer':
      return dramas(0, page, signal)
    case 'kgDiscovery':
      return page === 1 ? discovery(signal) : empty()
    case 'kgEffects':
      return effects(page, signal)
    case 'mgSquare':
      return playlistSquare(page, signal)
    case 'biPrecious':
      return precious(page, signal)
    case 'hkGuess':
      return page === 1 ? suggestions(signal) : empty()
    default: {
      const feed = requireSource(source).recommendation
      if (!feed) throw Error('schema unknown feed')
      return feed(code, page, signal)
    }
  }
}
