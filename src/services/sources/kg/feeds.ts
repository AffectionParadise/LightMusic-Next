import { accountCard, cardText } from '../../integrations/accountCards'
import type { PersonalFeed } from '../../../shared/sourceAccounts'
import type { Local } from '../../../shared/model'
import {
  recentTracks,
  cardImage,
  type AccountClient,
  type AccountItem,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { kugouSession } from '../../integrations/kgSession'
import { kgParamKey } from '../../catalogue/kgCatalogue'
import { metadata, type Row } from '../../catalogue/catalogue'
import { obj, rowsOf, remoteTrack, kugouAuthors } from '../../media/remote'
import { authorized, gateway, seal, seconds, request } from './api'
import { heartList, library, credentials, resolve, members, playlistMembers, ordinary } from './likes'
import { fileHash, numeric, tiers, videoDetails } from './records'
import { cloud } from './cloud'
import { decode } from './search'
export const feeds: PersonalFeed[] = [
  'daily',
  'fm',
  'recommended',
  'dailyHistory',
  'playlists',
  'likes',
  'recent',
  'week',
  'allTime',
  'videos',
  'likedVideos',
  'cloud',
  'purchases',
  'purchasedAlbums',
  'following',
  'friends',
  'followers',
  'membership'
]
const dailyRouter = 'everydayrec.service.kugou.com'
const cursors = new WeakMap<AbortSignal, Map<number, unknown>>()
function recommendations(rows: unknown) {
  if (!Array.isArray(rows)) throw Error('invalid')
  const lists = rowsOf(rows).map((r) => {
    const t = obj(r.audio_info ?? r)
    const base = obj(r.base)
    const album = obj(r.album_info)
    const singers = kugouAuthors(rowsOf(r.authors ?? r.singers).map((a) => a.base ?? a))
    const hashes = tiers({ ...r, ...t })
    const length = Number(t.timelength ?? t.duration ?? t.duration_128 ?? r.time_length ?? t.timelength_128)
    // Youth cards use the outer original title and author even when audio_info is present.
    // Never substitute the account nickname, channel name or a file ID for song metadata.
    const title = cardText(r.songname, r.song_name, r.songName, r.ori_audio_name, r.oriAudioName,
      r.audio_name, t.ori_audio_name, t.audio_name, base.audio_name)
    return {
      ID: numeric(r.mixsongid) || numeric(r.mix_song_id) || numeric(t.album_audio_id) ||
        numeric(r.album_audio_id) || numeric(base.album_audio_id) || undefined,
      SongName: title,
      SingerName: cardText(r.singername, r.singer_name, r.author_name, t.author_name, base.author_name) ??
        (singers.length ? singers.map((s) => s.name).join(' / ') : undefined),
      Singers: singers,
      SingerId: r.singerid ?? r.singer_id ?? r.author_id ?? t.author_id ?? base.author_id,
      AlbumID: r.album_id ?? base.album_id ?? album.album_id,
      AlbumName: r.album_name ?? album.album_name ?? base.album_name,
      FileHash: cardText(t.hash, t.file_hash, t.hash_128, r.hash),
      Duration: Number.isFinite(length) && length > 0 ? length / (length > 10000 ? 1000 : 1) : undefined,
      HQFileHash: hashes.hqHash,
      SQFileHash: hashes.sqHash,
      ResFileHash: hashes.hrHash,
      MvHash: r.mv_hash ?? t.mv_hash,
      Image: accountCard({ ...album, ...r }).image
    }
  })
  const items = decode({ data: { lists } }).map((song) => ({ song }))
  return { items, missing: rows.length - items.length, more: false }
}
async function savedVideos(rows: Row[], signal: AbortSignal, liked: boolean) {
  const missing = new Map<string, Local[]>()
  const items = rows.flatMap<AccountItem>((raw) => {
    const nested = obj(raw.video_info)
    const row = { ...raw, ...obj(raw.base), ...nested, ...obj(nested.base) }
    const title = cardText(
      row.videoname, row.video_name, row.video_title, row.mv_name, row.title, row.name, row.filename, row.file_name
    )
    if (!title) return []
    const card = accountCard(row, { video: true })
    const image = cardImage(row.hdpic, row.video_cover, row.img, row.cover, row.pic).image || card.image
    // Likes can omit mvhash and supply the same MKV identifiers as artist videos.
    const rendition = liked ? fileHash(row.mkv_sd_hash) || fileHash(row.mkv_qhd_hash) : ''
    const hash = (fileHash(row.mvhash) || fileHash(row.mv_hash) || rendition).toLowerCase()
    if (!hash) return [{ ...card, title, image }]
    const credits = kugouAuthors(rowsOf(row.authors ?? row.singers).map(author => author.base ?? author))
    const track = remoteTrack('KG', hash, title, credits.length ? credits : card.subtitle, 'MV',
      Number(row.duration ?? row.timelength) / 1000, true)
    const id = numeric(row.videoid) || numeric(row.video_id) || numeric(row.mvid) || numeric(row.mv_id) ||
      (liked && numeric(row.id))
    return metadata(track, image, { hash, playCount: card.plays, credits }).map((song) => {
      if (id && (!credits.some(author => author.id) || !song.duration)) {
        const group = missing.get(id) ?? []
        group.push(song)
        missing.set(id, group)
      }
      return { song }
    })
  })
  // A single optional public lookup per page. Match by both video and recording,
  // without sending the account session or granting playback to read-only rows.
  if (missing.size) {
    const details = await videoDetails([...missing.keys()].slice(0, 30), signal).catch(() => [])
    signal.throwIfAborted()
    for (const detail of details) {
      const group = missing.get(numeric(detail.video_id))
      if (!group || Number(detail.is_publish) !== 1 || Number(detail.deleted) !== 0) continue
      const authors = kugouAuthors(detail.authors)
      const artist = authors.map(a => a.name).join(' / ')
      const duration = Number(detail.timelength) / 1000
      const hashes = [detail.mkv_sd_hash, detail.mkv_qhd_hash, detail.mvhash].map((h) => fileHash(h).toLowerCase())
      for (const song of group) {
        const remote = song.remote
        if (!remote || !hashes.includes(String(remote.hash))) continue
        if (!song.duration && Number.isFinite(duration) && duration > 0) song.duration = remote.duration = duration
        if (artist && (!song.artist || artist === song.artist) && !rowsOf(remote.credits).some(a => a.id)) {
          song.artist = remote.artist = artist
          remote.credits = authors
        }
      }
    }
  }
  return items
}

async function songs(client: AccountClient, ids: string[], more: boolean) {
  const items = (await resolve(client, ids)).map((song) => ({ song }))
  return { items, missing: ids.length - items.length, more }
}
const cards=[
  {id:'3006',name:'VIP 专属推荐'},
  {id:'3001',name:'私人专属好歌'},
  {id:'3004',name:'小众宝藏佳作'},
  {id:'3014',name:'相似听众也喜欢'},
  {id:'3101',name:'概念新推'},
  {id:'3005',name:'潮流尝鲜'}
]
// Card responses vary between a top-level list and a nested song group.
function cardRows(value:unknown):Row[] {
  const work=[value]
  const keys=['song_list','songlist','songList','songs','audios','list','lists','info','items',
    'records','song_info','songInfo','data','result','response']
  let empty=false
  for(let i=0;i<work.length&&i<100;i++){
    const row=work[i]
    if(Array.isArray(row)){
      if(!row.length)empty=true
      const group=rowsOf(row.slice(0,30))
      if(group.some(item=>item.audio_info||item.mixsongid||item.mix_song_id||item.hash||item.album_audio_id))return group
      if(work.length<100)work.push(...group)
    }else if(row&&typeof row==='object'){
      const item=obj(row)
      for(const key of keys)if(item[key]&&typeof item[key]==='object')work.push(item[key])
    }
  }
  if(empty)return []
  throw Error('invalid')
}
function fmIdentity(song:Local){
  const hash=fileHash(song.remote?.hash)
  const songid=numeric(song.remote?.kgMixId??song.remote?.id)
  if(song.source==='KG'&&!song.video&&!song.path&&hash&&songid)return {hash,songid}
}
export const fmFeedback:NonNullable<ProviderAccount['fmFeedback']>={
  accepts:song=>!!fmIdentity(song),
  async submit(client,user,song){
    const reject=fmIdentity(song)
    if(!reject)throw Error('changed')
    const page=await personalRadio(client,user,reject)
    return page.items.find(item=>item.song.id!==song.id&&item.song.remote?.hash!==reject.hash)?.song
  }
}
async function personalRadio(client:AccountClient,user:Parameters<ProviderAccount['feed']>[1],reject?:{hash:string;songid:string}) {
  const { userid, token } = credentials(client, user)
  const { mid, vip } = kugouSession(client)
  const clienttime = Date.now()
  const data = await gateway(client, '/v2/personal_recommend', 'persnfm.service.kugou.com', {
    appid: 1005,
    clienttime,
    mid,
    action: reject?'garbage':'login',
    ...reject,
    recommend_source_locked: 0,
    song_pool_id: 0,
    callerid: 0,
    m_type: 1,
    platform: 'ios',
    area_code: 1,
    remain_songcnt: 0,
    clientver: 20489,
    is_overplay: 0,
    mode: 'normal',
    key: kgParamKey(20489, clienttime),
    userid,
    kguid: userid,
    token,
    vip_type: vip
  })
  const rows=data.song_list ?? data.songs ?? data.list
  return recommendations(reject&&rows==null?[]:rows)
}
export const feed: ProviderAccount['feed'] = async (client, user, feed, page, list) => {
  const { userid, token } = credentials(client, user)
  if (feed === 'fm') return personalRadio(client,user)
  if(feed==='recommended'&&list){
    const card=cards.find(item=>item.id===list)
    if(!card||page!==1)throw Error('unsupported')
    const data=await gateway(client,'/youth/v1/song/single_card_recommend',undefined,
      {tagid:'',u_info:'',source_mixsong:''},
      {card_id:card.id,area_code:'1',platform:'ios',module_id:'1',ver:'v2',pagesize:'30',clientver:'11490'})
    return {...recommendations(cardRows(data)),variants:cards,selectedVariant:card.id}
  }
  if (feed === 'daily' || feed === 'recommended') {
    const data =
      feed === 'daily'
        ? await gateway(client, '/everyday_song_recommend', dailyRouter, undefined, { platform: 'ios' })
        : await gateway(
            client,
            '/everydayrec.service/everyday_style_recommend',
            undefined,
            {},
            { tagids: '' }
          )
    return {...recommendations(data.song_list ?? data.songs ?? data.list),...(feed==='recommended'?{variants:cards}:{})}
  }
  if (feed === 'dailyHistory') {
    const result = await gateway(client, '/everyday/api/v1/get_history', dailyRouter, undefined, {
      platform: 'ios',
      mode: 'list'
    })
    if (!Array.isArray(result.lists)) throw Error('invalid')
    // A client-supplied date must resolve against this account's current list.
    // Keep the original date string and provider-specific name for the request.
    const groups = rowsOf(result.lists)
    const dates = new Map<string, (typeof groups)[number]>()
    for (const row of groups.slice(0, 366)) {
      if (typeof row.date !== 'string' && typeof row.date !== 'number') continue
      const id = String(row.date).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) continue
      const date = new Date(id)
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== id) continue
      if (!dates.has(id)) dates.set(id, row)
    }
    if (list && (page !== 1 || !dates.has(list))) throw Error('changed')
    const variants = [...dates.keys()].map(id => ({ id, name: id }))
    const group = list ? dates.get(list) : groups[page - 1]
    if (!group) return { items: [], more: false, variants }
    if (!group.date || typeof group.history_name !== 'string' || !group.history_name.trim() ||
      group.history_name.length > 256 || String(group.date).length > 32) throw Error('invalid')
    const detail = await gateway(client, '/everyday/api/v1/get_history', dailyRouter, undefined, {
      platform: 'ios',
      mode: 'song',
      date: String(group.date),
      history_name: String(group.history_name)
    })
    return {
      ...recommendations(detail.song_list ?? obj(rowsOf(detail.lists)[0]).song_list),
      group: group.history_name.trim().slice(0, 80),
      selectedVariant: list,
      variants,
      more: !list && page < groups.length
    }
  }
  if (feed === 'playlists') {
    const { rows, more } = await library(client, user, page)
    const counts = new Map<string, number>()
    for (const row of rows) {
      const id = numeric(row.listid)
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    const items = rows.flatMap((r) =>
      typeof r.name === 'string' && r.name && Number(r.is_del) === 0
        ? [
            {
              title: r.name,
              ...(ordinary(r, user) && counts.get(numeric(r.listid)) === 1 && { editable: true }),
              playlist: numeric(r.listid) || undefined,
              ...accountCard(r, { tracks: r.count ?? r.songcount })
            }
          ]
        : []
    )
    return { items, missing: rows.length - items.length, more }
  }
  if (feed === 'playlist' || feed === 'likes') {
    if (feed === 'playlist') {
      if (!list) throw Error('changed')
      const { ids, more } = await playlistMembers(client, user, list, page)
      return songs(client, ids, more)
    }
    const heart = await heartList(client, user)
    if (heart.count === 0 && page === 1) return { items: [], missing: 0, more: false }
    const chunk = await members(client, user, heart.list, page)
    if (
      (Number.isFinite(chunk.count) && chunk.count !== heart.count) ||
      chunk.rows.length !== Math.min(100, heart.count - (page - 1) * 100)
    )
      throw Error('changed')
    return songs(client, chunk.ids, heart.count > page * 100)
  }
  if (feed === 'week' || feed === 'allTime') {
    const { params, time } = authorized(client)
    params.set('plat', '0')
    const data = await request(client, '/v2/get_list', params, undefined, {
      t_userid: userid, userid, list_type: feed === 'week' ? 0 : 1,
      area_code: 1, cover: 2, p: seal({ clienttime: time, token })
    })
    for (const owner of [data.t_userid, data.userid])
      if (owner != null && numeric(owner) !== user.id) throw Error('changed')
    const rows = data.lists ?? data.list ?? data.songs ?? data.info
    if (!Array.isArray(rows)) throw Error('invalid')
    const offset = (page - 1) * 30
    const slice = rows.slice(offset, offset + 30)
    const plays = new Map<string, number>()
    const ids = slice.map((row) => {
      const r = obj(row)
      const id = numeric(r.mixsongid ?? r.mix_song_id ?? r.album_audio_id ?? r.mxid)
      const count = Number(r.play_count ?? r.playcount ?? r.listen_count)
      if (id && Number.isSafeInteger(count) && count > 0) plays.set(id, count)
      return id
    })
    return { ...(await songs(client, ids, offset + 30 < rows.length)), plays }
  }
  if (feed === 'recent') {
    const pages = page === 1 ? new Map<number, unknown>() : cursors.get(client.signal)
    if (!pages || (page > 1 && !pages.has(page))) throw Error('changed')
    const data = await gateway(client, '/playhistory/v1/get_songs', undefined, {
      token,
      userid,
      source_classify: 'app',
      to_subdivide_sr: 1,
      bp: pages.get(page)
    })
    if (String(data.userid) !== user.id || !Array.isArray(data.songs)) throw Error('changed')
    const more =
      !!Number(data.has_more) &&
      !Number(data.bp_finished) &&
      (typeof data.bp === 'string' ? data.bp.length > 0 && data.bp.length <= 2048 : Number.isSafeInteger(data.bp)) &&
      !Array.from(pages.values()).includes(data.bp) &&
      data.songs.length > 0
    if (more) pages.set(page + 1, data.bp)
    cursors.set(client.signal, pages)
    const rows = rowsOf(data.songs).map((r) => ({ id: numeric(r.mxid), time: r.play_time ?? r.playTime }))
    return recentTracks(
      await songs(
        client,
        rows.map((r) => r.id),
        more
      ),
      rows
    )
  }
  if (feed === 'membership') {
    const data = await gateway(client, '/v1/get_union_vip', undefined, undefined, { busi_type: 'concept' })
    if (String(data.userid) !== user.id || data.is_vip == null) throw Error('changed')
    return {
      items: [
        {
          title: Number(data.is_vip) ? 'VIP' : '普通用户',
          subtitle:
            Number(data.is_vip) && Number(data.vip_type)
              ? 'VIP ' + String(Number(data.vip_type))
              : undefined
        }
      ],
      more: false
    }
  }
  const goods = feed === 'purchases' || feed === 'purchasedAlbums'
  const fans = feed === 'followers'
  const social = fans || feed === 'following' || feed === 'friends'
  const size = goods ? 15 : 30
  const info = async () => {
    if (goods) {
      const params = { appid: 1005, userid, token, page, pagesize: size, clientver: '20489', deleted: 0 }
      return feed === 'purchases'
        ? gateway(client, '/openapi/copyright/v1/audio/get_goods', undefined, {
            ...params,
            need_audio_info: 1,
            area_code: '1'
          })
        : gateway(client, '/openapi/v1/copyright/get_album_goods', undefined, params)
    }
    if (social) {
      const clienttime = seconds()
      const p = seal({ clienttime, token })
      const { mid, dfid = '-' } = kugouSession(client)
      return fans || feed === 'friends'
        ? request(client, fans ? '/v2/fans_list' : '/v1/friends_list', new URLSearchParams({ dfid }), undefined, {
            userid,
            dfid,
            plat: 1,
            nickimg: 1,
            appid: 1005,
            clientver: 20489,
            mid,
            clienttime,
            key: kgParamKey(20489, clienttime),
            p
          })
        : gateway(
            client,
            '/v4/follow_list',
            'relationuser.kugou.com',
            {
              merge: 2,
              need_iden_type: 1,
              ext_params: 'k_pic,jumptype,singerid,score',
              userid,
              type: 0,
              id_type: 0,
              p
            },
            { plat: '1' }
          )
    }
    if (feed === 'cloud') return cloud(client, page)
    if (feed === 'likedVideos')
      return gateway(client, '/m.comment.service/v1/get_user_like_video', undefined, undefined, {
        kugouid: String(userid),
        pagesize: '30',
        load_video_info: '1',
        p: String(page),
        plat: '1'
      })
    if (feed !== 'videos') throw Error('unsupported')
    return gateway(
      client,
      '/collectservice/v2/collect_list_mixvideo',
      undefined,
      { userid, token, page, pagesize: size },
      { plat: '1' }
    )
  }
  const data = await info()
  if (data.userid != null && String(data.userid) !== user.id) throw Error('changed')
  const total = Number(data.total ?? data.count ?? data.list_count ?? data.ctotal)
  const raw =
    (social || feed === 'likedVideos' || feed === 'cloud') &&
    total === 0 &&
    ![data.info, data.list, data.lists, data.files, data.video_list, data.fans, data.friends].some(
      (rows) => Array.isArray(rows) && rows.length
    )
      ? []
      : (data.goods ?? data.info ?? data.list ?? data.lists ?? data.fans ?? data.friends ?? data.files ?? data.video_list)
  if (!Array.isArray(raw)) throw Error('invalid')
  const rows = rowsOf(raw)
  const more = !social && rows.length > 0 && total > page * size
  if (feed === 'videos' || feed === 'likedVideos') {
    const items = await savedVideos(rows, client.signal, feed === 'likedVideos')
    return { items, missing: raw.length - items.length, more }
  }
  if (feed === 'purchases')
    return songs(
      client,
      rows.map((r) => numeric(r.mixsongid ?? r.album_audio_id ?? obj(r.audio_info).album_audio_id)),
      more
    )
  const items = rows.flatMap<AccountItem>((r) => {
    const title =
      r.name ??
      r.nickname ??
      r.nick_name ??
      r.title ??
      r.file_name ??
      r.filename ??
      r.listname ??
      r.album_name ??
      obj(r.album_info).album_name
    const album = feed === 'purchasedAlbums' && numeric(r.album_id ?? obj(r.album_info).album_id)
    return typeof title === 'string' && title
      ? [
          {
            title,
            ...accountCard({ ...obj(r.album_info), ...r }, { people: social }),
            ...(album ? { entity: { kind: 'albumId' as const, id: album } } : {})
          }
        ]
      : []
  })
  return { items, missing: raw.length - items.length, more }
}
