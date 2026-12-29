import { load } from 'cheerio'
import { userLink, validUserId } from '../../shared/user'
import type { PlaylistInfo } from '../../shared/playlist'
import type { Entity } from '../../shared/model'
import { collectionInfo, type CollectionFields } from './collectionInfo'
import { checkForumMaintenance } from './forum'
import { get, resultCount } from './catalogue'
import { body, clean, field, obj } from '../media/remote'
import { hkAuthor } from '../sources/hk/author'
import { ncWeapi } from '../integrations/neteaseApi'

type Details = CollectionFields & {
  level?: unknown
  fans?: unknown
  following?: unknown
  works?: unknown
  playlists?: unknown
  radios?: unknown
}

export async function userInfo(
  source: string,
  id: string,
  signal: AbortSignal,
  previous?: Entity
): Promise<PlaylistInfo> {
  if (!validUserId(source, id)) throw Error('id')
  function profile(d: Details) {
    const r = collectionInfo(source, id, d, 'user')
    r.item.userStats = {
      following: resultCount(d.following),
      works: resultCount(d.works),
      fans: resultCount(d.fans)
    }
    r.level = resultCount(d.level)
    r.playlists = resultCount(d.playlists)
    r.radios = resultCount(d.radios)
    return r
  }
  if (source === 'QQ') {
    // 自建歌单会附带经编号核验的公开资料。单独刷新只复用同一用户的卡片。
    if (previous?.kind !== 'user' || previous.source !== source || previous.id !== id)
      throw Error('restricted')
    return { item: previous, tags: [], description: previous.by }
  }
  if (source === 'NC') {
    const r = await ncWeapi(`v1/user/detail/${id}`, {}, signal)
    const t = obj(r.profile)
    return profile({
      id: clean(t.userId),
      name: t.nickname,
      image: t.avatarUrl,
      level: r.level,
      text: t.signature,
      following: t.follows,
      fans: t.followeds,
      playlists: t.playlistCount
    })
  }
  if (source === 'BI') {
    const r = await get('https://api.bilibili.com/x/web-interface/card?mid=' + id + '&photo=true', signal)
    if (r.code !== 0) throw Error('schema ' + r.code)
    const t = obj(field(r, 'data', 'card'))
    if (clean(t.mid) !== id) throw Error('schema id')
    let stats:Record<string,unknown>={}
    if (t.attention == null || t.fans == null) {
      const extra=await get('https://api.bilibili.com/x/relation/stat?vmid='+id,
        AbortSignal.any([signal,AbortSignal.timeout(1500)])).catch(()=>undefined)
      signal.throwIfAborted()
      if(extra?.code===0 && String(obj(extra.data).mid)===id)stats=obj(extra.data)
    }
    return profile({
      id: clean(t.mid),
      name: t.name,
      image: t.face,
      text: t.sign,
      level: field(t, 'level_info', 'current_level'),
      following: t.attention ?? stats.following,
      fans: t.fans ?? stats.follower,
      works: field(r, 'data', 'archive_count')
    })
  }
  if (source === 'XM') {
    const r = await get('https://www.ximalaya.com/revision/user/basic?uid=' + id, signal)
    const t = obj(r.data)
    if (t.riskLevel || r.ret !== 200) throw Error('restricted')
    return profile({
      id: clean(t.uid),
      name: t.nickName,
      image: t.cover,
      text: t.personalSignature,
      level: t.anchorGrade,
      following: t.followingCount,
      fans: t.fansCount,
      works: t.tracksCount,
      radios: t.albumsCount
    })
  }
  if (source === 'HK') {
    const { author: t } = await hkAuthor(id, signal)
    return profile({
      id,
      name: t.name,
      image: t.avatar,
      text: t.wishes,
      fans: t.fansCnt,
      works: t.videoCnt
    })
  }
  const url =
    source === 'HF' && !id.startsWith('singer_')
      ? 'https://www.hifiti.net/user-' + id + '.htm'
      : userLink(source, id)!
  const raw = await body(url, signal)
  const $ = load(raw)
  const text = (s: string) => $(s).first().text().trim()
  const img = (s: string) => $(s).first().attr('src')
  if (source === 'ME') {
    return profile({
      name: text('#t_u_n a'),
      text: text('#t_u_n_a'),
      image: img('#topusermainicon img'),
      level: text('span.level').replace(/^LV\s*/i, ''),
      following: text('.home-follow span'),
      fans: text('.home-fans span')
    })
  }
  if (source === 'FS') {
    return profile({
      name:
        text('h1.lt,h1.user_name,.my_name,.user_name,.u_name,.user-name').replace(/^音乐人[：:]\s*/, '') ||
        text('title').match(/^(.{1,160}?)音乐空间(?:\([^()]{1,160}\))?\s*-\s*5sing音乐$/i)?.[1],
      image: img(
        '.m_about.lt dt img,.user_pic img,.photo img,.b_con.c_wap dt img,.my_pic img,.head_pic img'
      ),
      text: text('.home_fullTxt') || text('.rig.intro p,.simpleTxt,.resurm,.intr_box')
    })
  }
  if (source === 'DB') {
    return profile({
      name: $('#db-usr-profile h1').first().clone().children().remove().end().text(),
      text: text('#intro_display'),
      image: img('#db-usr-profile img,.basic-info img')
    })
  }
  if (source === 'DT') {
    return profile({
      name: text('.people-name'),
      image: img('.people-avatar img'),
      text: text('.people-desc'),
      works: $('.people-nav li a').eq(1).find('u').text()
    })
  }
  if (source === 'HF' && id.startsWith('singer_')) {
    if (!$('.singer-list-title,.singer-brief-container').length) {
      checkForumMaintenance(source, $)
      throw Error('schema')
    }
    return profile({
      name: text('h1').replace(/\s*歌曲合集.*$/, ''),
      text: text('.singer-brief-container'),
      image: img('.singer-avatar img,img.singer-avatar')
    })
  }
  const card = $('.col-md-2.text-center,.user-info').first()
  if (!card.length) {
    checkForumMaintenance(source, $)
    throw Error('restricted')
  }
  const image = card.find('img').first().attr('src')
  return profile({
    name: card.find('b,.username').first().text(),
    text: text('.user-sign'),
    image: image && URL.parse(image, url)?.href
  })
}
