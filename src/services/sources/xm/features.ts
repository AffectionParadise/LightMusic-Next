import { picture } from '../../../shared/picture'
import {
  asRows,
  playlistPage,
  resultCount,
  tiles,
  type Context,
  type Results,
  type Row
} from '../../catalogue/catalogue'
import { clean, obj, rowsOf } from '../../media/remote'
import type { XmGroup, XmOption } from '../../../shared/ximalaya'
import { albums, numeric, optional, uniqueRows, web } from './web'
import { decode, sitePage } from './search'

const episodes = (docs: Row[]): Results => ({ items: [], songs: decode({ data: { track: { docs } } }) })
function hosts(data: unknown) {
  return tiles(
    'XM',
    'user',
    uniqueRows(data, (t) => t.uid ?? t.id),
    (t) => [
      t.uid ?? t.id,
      t.nickname || t.anchorName || t.anchorNickName,
      t.personalDescription || t.description || t.pTitle,
      t.cover || t.coverPath || t.logoPic,
      {
        trackCount: resultCount(t.trackCount ?? t.tracksCount),
        albumCount: resultCount(t.albumCount),
        userStats: {
          fans: resultCount(t.fansCount ?? t.followerCount ?? t.followersCount),
          following: resultCount(t.followsCount ?? t.followingCount ?? t.followingsCount)
        }
      }
    ]
  )
}
const choices = (label: string, en: string, selected: string, options: XmOption[]): XmGroup => ({
  label,
  en,
  selected,
  options
})
function named(term: string, label: string, en: string): XmOption {
  return { term, label, en }
}
function pageOf(data: Row, page: number, groups: XmGroup[]): Results {
  if (Number(data.pageNum) !== page || Number(data.pageSize) !== 30) throw Error('schema page')
  const list = asRows(data.albums)
  return { ...playlistPage(albums(list), page, data.total, list.length), xm: { groups } }
}

async function home({ term, page, signal }: Context): Promise<Results> {
  if (term && !/^(?:guess|channels|subjects|words|(?:card|soar|group)_\d+)$/.test(term)) throw Error('id')
  const groups = [
    choices('发现', 'Discover', term.split('_')[0] || 'card', [
      named('', '分区精选', 'Featured'),
      named('soar_0', '上升榜', 'Rising'),
      named('guess', '公开推荐', 'Recommended'),
      named('channels', '频道', 'Channels'),
      named('subjects', '专题', 'Collections'),
      named('words', '随便搜搜', 'Explore searches')
    ])
  ]
  if (term === 'words') {
    const words = rowsOf((await web('/seo-service/search/random/words/v2?size=20', signal)).words)
    const tags = [...new Set(words.map((t) => clean(t.searchWord)).filter(Boolean))].slice(0, 20)
    return { items: [], songs: [], more: false, xm: { groups, tags } }
  }
  if (term === 'guess')
    return {
      ...albums((await web('explore/guessYouLike', signal)).recommendInfoList),
      xm: { groups },
      more: false
    }
  if (term === 'subjects') {
    const data = await web('subject/latestList?pageNum=' + page + '&pageSize=10', signal)
    const subjects = uniqueRows(data.latestSubjects, (t) => t.id).map((t) => ({
      id: clean(t.id),
      cover: picture(t.coverImgUrl || t.coverPathSmall),
      title: clean(t.title),
      category: clean(t.categoryName),
      count: resultCount(t.dataCount)
    }))
    return { songs: [], items: [], xm: { groups, subjects }, more: subjects.length === 10 }
  }
  if (term === 'channels' || term.startsWith('group_')) {
    const list = uniqueRows((await web('metadata/v2/recommend/line', signal)).groups, (t) => t.groupId)
    const active = term === 'channels' ? list[0] : list.find((t) => 'group_' + t.groupId === term)
    if (!active) throw Error('schema id')
    groups[0].selected = 'channels'
    groups.push(
      choices(
        '频道',
        'Channel',
        'group_' + active.groupId,
        list.map((t) => ({ term: 'group_' + t.groupId, label: clean(t.groupName) }))
      )
    )
    return pageOf(
      await web(
        'metadata/v2/channel/albums?groupId=' +
          active.groupId +
          '&pageNum=' +
          page +
          '&pageSize=30&sort=1&metadata=',
        signal
      ),
      page,
      groups
    )
  }
  const cards = asRows((await web('explore/v2/getRecommend?useCache=true&clientType=1', signal)).cards)
  const soar = term.startsWith('soar_'),
    mode = soar ? 'soar_' : 'card_'
  const id = Number(term.split('_')[1] || 0)
  const active = id ? cards.find((t) => Number(t.categoryId) === id) : cards[0]
  if (!active) throw Error('schema id')
  groups[0].selected = soar ? 'soar_0' : ''
  groups.push(
    choices(
      '分区',
      'Section',
      mode + active.categoryId,
      cards.map((t) => ({ term: mode + t.categoryId, label: clean(t.title) }))
    )
  )
  return { ...albums(soar ? active.soar : active.albumList), xm: { groups }, more: false }
}
// Reuse only completed, validated directories. In-flight requests are owned
// by their view and can be aborted when the user changes category.
const menus = new Map<string, { until: number; options: XmOption[] }>()
async function menu(id: string, signal: AbortSignal, read: () => Promise<XmOption[]>) {
  const hit = menus.get(id)
  if (hit && hit.until > Date.now()) return hit.options
  const options = await read()
  signal.throwIfAborted()
  if (options.length) {
    if (menus.size >= 32) menus.delete(menus.keys().next().value!)
    menus.set(id, { until: Date.now() + 300000, options })
  }
  return options
}
function categories(signal: AbortSignal) {
  return menu('all', signal, async () =>
    uniqueRows((await web('category/v2/allCategory', signal)).categories, (t) => t.id)
      .filter((t) => t.isDisplay !== false)
      .map((t) => ({ term: clean(t.id), label: clean(t.title) }))
  )
}

function topics(id: string, signal: AbortSignal) {
  return menu(id, signal, async () => {
    const tree = await web('category/v2/metadata/info?categoryId=' + id, signal)
    // A single branch (男频) has over 1,700 nodes. Walk level by level so
    // sibling roots (女频) win over duplicate labels in deeper branches.
    let level = rowsOf(tree.metadata)
    const labels = new Set<string>()
    const ids = new Set<string>()
    const options: XmOption[] = []
    let budget = 32768
    for (let depth = 0; depth < 7 && level.length && budget > 0; depth++) {
      const next: Row[] = []
      for (const parent of level) {
        for (const item of rowsOf(parent.metadataValues)) {
          if (--budget < 0) break
          next.push(item)
          const label = clean(item.displayName),
            key = clean(item.id)
          if (!label || !numeric.test(key) || labels.has(label) || ids.has(key)) continue
          labels.add(label)
          ids.add(key)
          options.push({ term: id + '_' + key, label })
        }
        if (budget <= 0) break
      }
      level = next
    }
    return options
  })
}
async function category({ term, page, signal }: Context) {
  const m = /^([1-9]\d{0,8})(?:_(\d{1,12})(?:_(.{1,50}))?)?$/.exec(term || '2')
  if (!m) throw Error('id')
  const [, id, child, title] = m
  const [cats, options] = await Promise.all([
    optional(signal, categories),
    child ? topics(id, signal) : optional(signal, (s) => topics(id, s))
  ])
  const groups = [choices('分类', 'Category', id, cats || [])]
  // Legacy channel links used a different ID space. Only accept labels
  // present in this category, never substitute an unrelated search.
  const selected = child && options?.find((o) => (title ? o.label === title : o.term === term))
  if (child && !selected) throw Error('schema category')
  const name = selected ? selected.label : ''
  if (options?.length)
    groups.push(
      choices('细分', 'Topic', selected ? selected.term : id, [named(id, '全部', 'All'), ...options])
    )
  return pageOf(
    await web(
      'category/v2/albums?categoryId=' +
        id +
        '&sort=1&pageNum=' +
        page +
        '&pageSize=30' +
        (name ? '&metadataValues=' + encodeURIComponent(name) : ''),
      signal
    ),
    page,
    groups
  )
}
// The latest track index can be populated for "all" but return total=0
// for every category. Use the category's actual update order, never the
// unfiltered feed. Each public album summary identifies its latest episode.
async function latestByAlbum(
  category: string,
  page: number,
  groups: XmGroup[],
  signal: AbortSignal
): Promise<Results> {
  const size = 9
  const data = await web(
    'category/v2/albums?categoryId=' + category + '&sort=2&pageNum=' + page + '&pageSize=' + size,
    signal
  )
  const rows = asRows(data.albums)
  if (Number(data.pageNum) !== page || Number(data.pageSize) !== size || rows.length > size)
    throw Error('schema page')
  const list = uniqueRows(rows, (t) => t.albumId)
  const docs: Row[] = []
  let missed = 0
  for (let i = 0; i < list.length; i += 3) {
    signal.throwIfAborted()
    const batch = await Promise.all(
      list.slice(i, i + 3).map(async (album) => {
        const id = clean(album.albumId)
        const summary = await optional(signal, (s) => web('/tdk-web/seo/search/albumInfo?albumId=' + id, s))
        if (
          !summary ||
          String(summary.albumId) !== id ||
          !numeric.test(clean(summary.lastUptrackId)) ||
          !clean(summary.trackTitle)
        )
          return
        return {
          albumId: id,
          anchorId: album.anchorId,
          albumCoverPath: album.albumCoverPath || summary.coverPath,
          trackId: summary.lastUptrackId,
          trackTitle: summary.trackTitle,
          anchorName: album.albumUserNickName,
          albumTitle: album.albumTitle || summary.albumTitle
        }
      })
    )
    for (const item of batch) {
      if (item) docs.push(item)
      else missed++
    }
  }
  if (rows.length && !docs.length) throw Error('unavailable')
  const total = resultCount(data.total)
  return {
    ...episodes(uniqueRows(docs, (t) => t.trackId)),
    more: rows.length === size && (total == null || page * size < total),
    xm: { groups, latestByAlbum: true, missingUpdates: missed }
  }
}
async function latest({ term, page, signal }: Context): Promise<Results> {
  if (term && term !== 'albums' && !numeric.test(term)) throw Error('id')
  const groups = [
    choices('更新', 'Updates', term === 'albums' ? term : '', [
      named('', '最新声音', 'New episodes'),
      named('albums', '最新专辑', 'New albums')
    ])
  ]
  if (term === 'albums')
    return {
      ...albums((await web('/web-glue-server/latest/album?size=7', signal)).albums),
      xm: { groups },
      more: false
    }
  const [data, cats] = await Promise.all([
    web('/web-glue-server/search/track?categoryId=' + term + '&pageNo=' + page + '&pageSize=30', signal),
    optional(signal, categories)
  ])
  groups.push(choices('分类', 'Category', term, [named('', '全部', 'All'), ...(cats || [])]))
  const docs = asRows(data.trackInfos)
  if (!docs.length && (data.total === 0 || data.total === '0') && cats?.some((c) => c.term === term))
    return latestByAlbum(term, page, groups, signal)
  return {
    ...playlistPage(episodes(uniqueRows(docs, (t) => t.trackId)), page, data.total, docs.length),
    xm: { groups }
  }
}
async function chart({ term, page, signal }: Context): Promise<Results> {
  const clusters = rowsOf((await web('rank/v3/cluster', signal)).clusterType).filter(
    (t) => Number(t.rankType) === 3
  )
  const list = clusters.flatMap((c) =>
    rowsOf(c.rankClusterCategories)
      .filter(
        (t) =>
          Number(t.rankType) === 3 &&
          numeric.test(clean(t.rankClusterId)) &&
          numeric.test(clean(c.rankClusterTypeId))
      )
      .map((t) => ({
        term: c.rankClusterTypeId + '_' + t.rankClusterId,
        label: clean(t.rankClusterTitle),
        rankId: t.rankId
      }))
  )
  const selected = term || list[0]?.term
  const pick = list.find((t) => t.term === selected)
  if (!pick) throw Error('schema id')
  const [type, id] = selected.split('_')
  const data = await web('rank/v3/element?typeId=' + type + '&clusterId=' + id, signal)
  const rank = asRows(data.rankList).find((t) => String(t.rankId) === String(pick.rankId))
  const rows = uniqueRows(rank?.anchors, (t) => t.id)
  return {
    ...hosts(rows.slice((page - 1) * 30, page * 30)),
    total: rows.length,
    more: page * 30 < rows.length,
    xm: {
      groups: [
        choices(
          '主播榜',
          'Host chart',
          selected,
          list.map(({ term, label }) => ({ term, label }))
        )
      ]
    }
  }
}

async function host({ term, signal }: Context): Promise<Results> {
  const m = /^([1-9]\d{0,19})(?:_(pub|tracks|sub|follow|fans|rec))?$/.exec(term)
  if (!m) throw Error('id')
  const [, uid, view = 'pub'] = m
  const data = await web('user?uid=' + uid, signal)
  if (String(data.uid) !== uid) throw Error('schema id')
  const pub = obj(data.pubPageInfo),
    tracks = obj(data.trackPageInfo),
    sub = obj(data.subscriptionPageInfo),
    following = obj(data.followingPageInfo),
    fans = obj(data.fansPageInfo)
  const tabs: [string, string, string, Row][] = [
    ['pub', '专辑', 'Albums', pub],
    ['tracks', '声音', 'Episodes', tracks],
    ['sub', '订阅', 'Subscriptions', sub],
    ['follow', '关注', 'Following', following],
    ['fans', '粉丝', 'Followers', fans],
    ['rec', '相关推荐', 'Recommended', {}]
  ]
  const groups = [
    choices(
      '主播速览',
      'Host preview',
      uid + '_' + view,
      tabs
        .filter(([key]) => key !== 'sub' || !sub.privateSub)
        .map(([key, zh, en, t]) => {
          const n = resultCount(t.totalCount)
          return named(
            uid + '_' + key,
            zh + (n == null ? '' : ' · ' + n.toLocaleString('zh-CN')),
            en + (n == null ? '' : ' · ' + n.toLocaleString('en-US'))
          )
        })
    )
  ]
  const result =
    view === 'rec'
      ? albums((await web('rank/user/recommend/album?clusterTypeId=12&count=10&uid=' + uid, signal)).ranks)
      : view === 'tracks'
        ? episodes(
            uniqueRows(tracks.trackInfoList || [], (t) => t.trackId).filter(
              (t) => String(t.anchorUid) === uid
            )
          )
        : view === 'sub'
          ? albums(sub.privateSub ? [] : sub.subscribeInfoList || [])
          : view === 'follow'
            ? hosts(following.followInfoList || [])
            : view === 'fans'
              ? hosts(fans.fansInfoList || [])
              : albums(rowsOf(pub.pubInfoList).filter((t) => String(t.anchorUid) === uid))
  return { ...result, xm: { groups }, more: false }
}
async function siteSearch({
  term,
  page,
  signal
}: Pick<Context, 'term' | 'page' | 'signal'>): Promise<Results> {
  const m = /^(track|album|user)_(.{1,170})$/.exec(term)
  if (!m) throw Error('id')
  const q = m[2],
    core = m[1] === 'user' ? 'user' : m[1] === 'album' ? 'album' : 'track'
  const { docs, total, received } = await sitePage(core, q, page, signal)
  const result = core === 'user' ? hosts(docs) : core === 'album' ? albums(docs) : episodes(docs)
  const groups = [
    choices('网页搜索 · ' + q, 'Website search · ' + q, term, [
      named('track_' + q, '声音', 'Episodes'),
      named('album_' + q, '专辑', 'Albums'),
      named('user_' + q, '主播', 'Hosts')
    ])
  ]
  return { ...playlistPage(result, page, total, received), xm: { groups } }
}
export async function features(ctx: Context): Promise<Results> {
  switch (ctx.kind) {
    case 'xmHome':
      return home(ctx)
    case 'xmCategory':
      return category(ctx)
    case 'xmLatest':
      return latest(ctx)
    case 'xmAnchors':
      return chart(ctx)
    case 'xmHost':
      return host(ctx)
    case 'xmSearch':
      return siteSearch(ctx)
    default:
      throw Error('source')
  }
}
