import { mvBinding } from '../media/mvBinding'
import { catalogueQuality } from './catalogueQuality'
import { asRows, get, metadata, tiles, tracks, type Context, type Results, type Row } from './catalogue'
import { field, obj, remoteTrack, rowsOf, clean, kugouAuthors } from '../media/remote'
import { kgCatalogue, kgClient, kgSpecial } from './kgCatalogue'
import { combineTagged, localPage, pageRows } from './tagResults'

export function kgMedia(t: Row, video = false) {
  const base = obj(t.base || t),
    audio = obj(t.audio_info || t)
  const hash = clean(video ? obj(t.h264).sd_hash || t.mvhash : audio.hash || audio.hash_128)
  const parts = clean(t.name || t.filename).split(' - ')
  const artists = kugouAuthors(t.authors || t.author_list || base.authors || t.singerinfo)
  const artist = artists.length
    ? artists
    : base.singername || base.author_name || base.singer_name || (parts.length > 1 ? parts.shift() : '')
  const title = base.mv_name || base.videoname || base.songname || base.song_name || parts.join(' - ')
  const id = video ? hash : base.album_audio_id || base.audio_id || hash
  const duration = video
    ? Number(base.duration) / 1000
    : audio.time_length ||
      audio.duration ||
      Number(audio.time || audio.timelength || audio.timelength_128) / 1000
  return metadata(
    remoteTrack('KG', id, title, artist, video ? 'MV' : base.album_name, duration, video),
    base.cover || base.hdpic || base.img || base.imgurl || field(t, 'trans_param', 'union_cover'),
    {
      hash,
      ...(!video &&
      /^[1-9]\d{0,15}$/.test(String(base.album_audio_id)) &&
      Number.isSafeInteger(Number(base.album_audio_id))
        ? { kgMixId: String(base.album_audio_id) }
        : {}),
      ...(!video && /^[a-f\d]{32}$/i.test(String(audio.hash_high)) && !/^0+$/.test(String(audio.hash_high))
        ? { hrHash: audio.hash_high }
        : {}),
      mvId: video ? undefined : mvBinding('KG', t) || mvBinding('KG', base) || mvBinding('KG', audio),
      qualityType: video ? undefined : catalogueQuality('KG', { ...t, ...audio }),
      credits: artists,
      releaseId: base.album_id
    }
  )
}
const mobile = 'https://mobiles.kugou.com/api/'
export async function kgTag({ page, signal }: Context, key: string, p: string): Promise<Results> {
  const client = kgClient(),
    { clienttime, clientver, appid, mid } = client
  const q = encodeURIComponent(p.trim()),
    query = '&page=' + page + '&pagesize=30'
  const spec = { is_publish: 1, ip_id: p, sort: 3, page, pagesize: 30, query: 1 }
  const ip = async (path: string) => (await kgCatalogue('/openapi/v1/ip/' + path, signal, {}, spec)).list
  if (key === 'IP_ALBUM_KG')
    return tiles('KG', 'album', await ip('albums'), (t) => {
      const b = obj(t.base)
      return [b.album_id, b.album_name, b.author_name, b.cover]
    })
  if (key === 'IP_ARTIST_KG')
    return tiles('KG', 'artist', await ip('author_list'), (t) => {
      const b = obj(t.base)
      return [b.author_id, b.author_name, b.intro, b.avatar]
    })
  if (key === 'IP_SONG_KG') return tracks(await ip('audios'), (t) => kgMedia(t))
  if (key === 'IP_MV_KG') return tracks(await ip('videos'), (t) => kgMedia(t, true))
  if (key === 'IP_PLAYLIST_KG') {
    const data = await kgCatalogue(
      '/ocean/v6/pubsongs/list_info_for_ip',
      signal,
      { ip: p, page: String(page), pagesize: '30' },
      {}
    )
    return tiles('KG', 'playlist', data.list || data.info, (t) => {
      const b = obj(t.base || t)
      return [
        b.specialid || b.special_id || b.global_collection_id,
        b.specialname || b.name || b.title,
        b.list_create_username || b.nickname,
        b.pic || b.img || b.cover
      ]
    })
  }
  if (key === 'NEW_ALBUM_KG') {
    const data = await kgCatalogue(
      '/musicadservice/v1/mobile_newalbum_sp',
      signal,
      {},
      { apiver: 20, token: '', page, pagesize: 30, withpriv: 1 }
    )
    const list = asRows(data[p])
    return localPage(
      tiles('KG', 'album', pageRows(list, page), (t) => [
        t.albumid,
        t.albumname,
        t.singername || t.author_name,
        t.imgurl
      ]),
      list.length,
      page
    )
  }
  if (key === 'RECOMMEND_MV_KG') {
    const data = await get(mobile + 'v5/video/list?sort=4&id=' + q + query, signal)
    return tracks(field(data, 'data', 'info'), (t) => kgMedia(t, true))
  }
  if (key === 'HOT_ARTIST_LIST_KG') {
    const [sex, area] = p.split(' ')
    const group = async (sort: number) => {
      const r = await get(
        mobile + 'v5/singer/list?sort=' + sort + '&sextype=' + sex + '&type=' + area + query,
        signal
      )
      return tiles('KG', 'artist', field(r, 'data', 'info'), (t) => [
        t.singerid,
        t.singername,
        t.intro,
        t.imgurl
      ])
    }
    return combineTagged([group(1), group(2)], signal)
  }
  if (key === 'RECOMMEND_CAT_PLAYLIST_KG' || key === 'TOP_PLAYLIST_KG' || key === 'COLLECTION_TAG_KG') {
    const parse = (rows: unknown) => {
      const result = tiles('KG', 'playlist', rows, (t) => [
        t.specialid || t.global_collection_id,
        t.specialname,
        t.nickname || t.username,
        t.img || t.imgurl
      ])
      return { ...result, more: result.items.length >= 20 }
    }
    const list = async (sort: number) => parse((await kgSpecial(signal, sort, p.trim(), page)).special_db)
    const top = async () => {
      const r = await kgCatalogue(
        '/specialrec.service/special_recommend',
        signal,
        {},
        {
          appid,
          mid,
          clientver,
          platform: 'android',
          clienttime: String(clienttime),
          userid: 0,
          module_id: 4,
          page,
          pagesize: 30,
          key: client.key,
          special_recommend: {
            withtag: 1,
            withsong: 1,
            sort: 1,
            ugc: 1,
            is_selected: 0,
            withrecommend: 1,
            area_code: 1,
            categoryid: p.trim() || '0'
          }
        }
      )
      if (!Array.isArray(r.special_list)) throw Error('schema')
      return parse(r.special_list)
    }
    if (key === 'COLLECTION_TAG_KG') return top()
    try {
      const requests = key === 'TOP_PLAYLIST_KG' ? [top(), list(6), list(3), list(8)] : [list(5), list(7)]
      return await combineTagged(requests, signal)
    } catch {
      signal.throwIfAborted()
      const r = await get(mobile + 'v3/tag/specialList?tagid=' + q + query, signal)
      return tiles('KG', 'playlist', field(r, 'data', 'info'), (t) => [
        t.specialid,
        t.specialname,
        t.username || t.singername,
        t.imgurl
      ])
    }
  }
  if (key === 'FM_SONG_KG') {
    const [fmid, fmtype] = p.split(' ')
    const r = await kgCatalogue(
      '/v1/app_song_list_offset',
      signal,
      {},
      {
        appid,
        area_code: 1,
        clienttime,
        clientver,
        data: [
          { fmid, fmtype: Number(fmtype), offset: String((page - 1) * 30), size: '30', singername: '' }
        ],
        get_tracker: 1,
        key: client.key,
        mid
      },
      'fm.service.kugou.com'
    )
    return tracks(rowsOf(r.list)[0]?.songs || r.songs, (t) => kgMedia(t))
  }
  const platform = 'android'
  let data: Row
  if (key === 'THEME_SONG_KG')
    data = await kgCatalogue(
      '/everydayrec.service/v1/theme_category_recommend',
      signal,
      {},
      { platform, clienttime, theme_category_id: p, show_theme_category_id: 0, userid: 0, module_id: 508 }
    )
  else if (key === 'STYLE_SONG_KG')
    data = await kgCatalogue('/everydayrec.service/everyday_style_recommend', signal, { tagids: p }, {})
  else if (key === 'THEME_PLAYLIST_SONG_KG')
    data = await kgCatalogue(
      '/v2/gettheme_songidlist',
      signal,
      {},
      { platform, clientver, clienttime, area_code: 1, module_id: 1, userid: 0, theme_id: Number(p) },
      'everydayrec.service.kugou.com'
    )
  else if (key === 'CARD_SONG_KG') {
    data = await kgCatalogue(
      '/singlecardrec.service/v1/single_card_recommend',
      signal,
      { card_id: p, area_code: '1', platform },
      { ...client, platform, area_code: 1, client_playlist: [] }
    )
  } else throw Error('schema kg tag')
  const list = asRows(data.song_list)
  return localPage(
    tracks(pageRows(list, page), (t) => kgMedia(t)),
    list.length,
    page
  )
}
