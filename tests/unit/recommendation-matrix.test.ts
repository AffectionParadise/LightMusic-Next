import { javaRoot } from '../../scripts/java-root.mjs'
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it, expect, vi, afterEach } from 'vitest'
import * as feeds from '../../src/services/catalogue/tagFeeds'
import {
  clearTagCache,
  loaders,
  loadTagTable,
  snapshot,
  tagOptions
} from '../../src/services/catalogue/recommendationTags'
import { discover, plainPage } from '../../src/services/catalogue/discover'
import { taggedPage } from '../../src/services/catalogue/taggedPage'
import { presetTags, type TagParams } from '../../src/shared/recommendations'
import { sourcesFor, type BrowseKind } from '../../src/shared/catalogue'

const java = join(javaRoot(), 'src/main')
const kinds: Record<string, BrowseKind> = {
  rec_playlist: 'recommended',
  hot_playlist: 'hot',
  hot_song: 'hotSongs',
  new_song: 'new',
  new_album: 'newAlbum',
  artist: 'singers',
  radio: 'hotRadio',
  program: 'program',
  mv: 'mvTop'
}
const read = (file: string) => readFileSync(file, 'utf8')
const signal = () => new AbortController().signal
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  clearTagCache()
})

// Optional reference checkout. This never ships in the app or requires a JVM.
it.runIf(existsSync(java))(
  'matches every Java label, including empty defaults, whitespace and every registered tag loader',
  () => {
    const defs = read(java + '/java/net/doge/catalog/tag/TagModule.java')
    const sources = new Map(
      [...defs.matchAll(/([A-Z_0-9]+)\(Tags\.(\w+), NetResourceSource\.(\w+)\)/g)].map(
        ([, module, key, source]) => [key.toLowerCase() + '.' + module, source]
      )
    )
    const dir = java + '/java/net/doge/sdk/service'
    const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(
      (s) => s.includes('tag') && s.endsWith('TagReq.java')
    )
    let terms = 0,
      bindings = 0,
      defaults = 0,
      registrations = 0
    for (const [key, kind] of Object.entries(kinds)) {
      const labels: Record<string, TagParams> = JSON.parse(
        read(java + '/resources/catalog/tags/' + key + '.json')
      )
      for (const [name, values] of Object.entries(labels)) {
        const sites = new Set<string>()
        for (const [module, value] of Object.entries(values)) {
          const source = sources.get(key + '.' + module)!
          expect(sourcesFor(kind), module).toContain(source)
          expect(presetTags(source, kind)[name]?.[module], [key, source, name, module].join('/')).toBe(
            value
          )
          sites.add(source)
          if (name) bindings++
          else defaults++
        }
        if (name) terms += sites.size
      }
      const registered: string[] = []
      for (const f of files.filter((f) => !f.includes('impl'))) {
        const call = read(join(dir, f)).replace(/\/\/.*$/gm, '')
        if (call.match(/TagLoader\.load\(Tags\.(\w+)/)?.[1].toLowerCase() !== key) continue
        for (const [, cl, fn] of call.matchAll(/(\w+TagReq)\.getInstance\(\)::(\w+)/g)) {
          const code = read(
            join(
              dir,
              files.find((s) => s.endsWith(cl + '.java'))!
            )
          )
          const part = code
            .slice(code.indexOf('void ' + fn + '('))
            .split(/\n\s*(?:public|private|protected) [^\n]*\(/)[0]
          registered.push(part.match(/TagModule\.(\w+)/)![1])
          registrations++
        }
      }
      expect(
        loaders[kind].map(([module]) => module),
        kind
      ).toEqual(registered)
    }
    expect({ terms, bindings, registrations }).toEqual({ terms: 719, bindings: 742, registrations: 47 })
    console.log('Java defaults', defaults)
  }
)

it('shares a dynamic feed, preserves the last good table on errors and retries explicitly', async () => {
  const read = vi
    .spyOn(feeds, 'fetchTagFeed')
    .mockResolvedValueOnce(new Map([['华语', '88']]))
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValue(new Map([['民谣', '93']]))
  await Promise.all([tagOptions('new', 'NC'), tagOptions('newAlbum', 'NC')])
  expect(read).toHaveBeenCalledTimes(1)
  expect(snapshot('new', 'NC').table.get('NC')?.get('华语')).toEqual({
    FAST_NEW_SONG_NC: '7',
    STYLE_NEW_SONG_NC: '88'
  })
  const stale = await tagOptions('recommended', 'NC', true)
  expect(stale).toEqual({ tags: ['华语'], failed: ['NC'] })
  expect((await tagOptions('recommended', 'NC')).tags).toEqual(['华语'])
  expect((await tagOptions('recommended', 'NC', true)).tags).toEqual(['民谣'])
  expect(read).toHaveBeenCalledTimes(3)
  await expect(discover('recommended', '华语', 1, signal(), 'NC')).rejects.toThrow('unavailable tag')
})

it('maps singer initials across five sources and preserves the QQ version and area fields', async () => {
  vi.spyOn(feeds, 'fetchTagFeed').mockImplementation(async (name) =>
    name === 'artists'
      ? new Map([
          ['A', '-100 -100 1 -100'],
          ['#', '-100 -100 27 -100']
        ])
      : name === 'qqMv'
        ? new Map([['现场版', '8']])
        : new Map()
  )
  const { table } = await loadTagTable('singers', 'ALL')
  expect(table.get('NC')?.get('A')).toMatchObject({ CAT_ARTIST_NC: '-1 -1 65' })
  expect(table.get('KW')?.get('A')).toMatchObject({ ALL_ARTIST_KW: '0 A' })
  expect(table.get('KW')?.has('#')).toBe(false)
  expect(table.get('QI')?.get('#')).toMatchObject({ CAT_ARTIST_QI: 'other  ' })
  expect(table.get('ME')?.get('A')).toMatchObject({ CAT_CV_ME: '1' })
  expect(table.get('QQ')?.get('A')).toMatchObject({ ARTIST_RANK_QQ: '-100 -100 1 -100' })
  expect((await loadTagTable('mvTop', 'QQ')).table.get('QQ')?.get('现场版')).toEqual({
    RECOMMEND_MV_QQ: '15',
    RECOMMEND_MV_QQ_2: '8'
  })
})

it('mixes same-label sources without sending requests to unrelated providers', async () => {
  vi.spyOn(feeds, 'fetchTagFeed').mockResolvedValue(new Map())
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    if (url.includes('kugou.com'))
      return Response.json({ status: 1, data: { chn: [{ albumid: 33, albumname: '酷狗' }] } })
    if (url.includes('vipmall'))
      return Response.json({ albumProducts: [{ albumId: 34, albumName: '数字' }] })
    if (url.includes('albums/area')) return Response.json({ monthData: [{ id: 32, name: '月榜' }] })
    return Response.json({ albums: [{ id: 31, name: '新碟' }] })
  })
  const page = await discover('newAlbum', '华语', 1, signal(), 'ALL')
  expect(page.items.map((i) => i.name)).toEqual(['新碟', '酷狗', '数字', '月榜'])
  expect(urls).toHaveLength(4)
  expect(urls.some((url) => url.includes('area=Z_H'))).toBe(true)
  expect(urls.some((url) => url.includes('area=ZH'))).toBe(true)
})

it('keeps Bilibili rank and weekly series distinct, pages locally and surfaces source restrictions', async () => {
  vi.spyOn(feeds, 'fetchTagFeed').mockResolvedValue(new Map([['每周一看', '401']]))
  const videos = Array.from({ length: 31 }, (_, i) => ({
    bvid: 'BV' + i,
    title: '推荐' + i,
    owner: { mid: 21, name: 'UP' }
  }))
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('dynamic/region')) return Response.json({ code: -404 })
    return Response.json({ code: 0, data: { list: videos } })
  })
  vi.stubGlobal('fetch', fetch)
  const rank = await discover('mvTop', '影视', 1, signal(), 'BI')
  expect(rank.songs).toHaveLength(30)
  expect(rank.more).toBe(true)
  const weekly = await discover('mvTop', '每周一看', 2, signal(), 'BI')
  expect(weekly.songs.map((s) => s.title)).toEqual(['推荐30'])
  expect(weekly.more).toBe(false)
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('popular/series/one?number=401')
  fetch.mockResolvedValueOnce(Response.json({ code: -352 }))
  await expect(discover('mvTop', '每周一看', 1, signal(), 'BI')).rejects.toThrow('restricted')
})
it('routes both current and legacy Maoer radio filters without swapping fields', async () => {
  const seen: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/dramaapi/tag'))
      return Response.json({
        info: {
          index: [
            { label: '完结度', items: [{ id: 3, name: '全一期' }] },
            { label: '标签', items: [{ id: 201, name: '甜' }] }
          ],
          age: [{ name: '古代', id: 2 }]
        }
      })
    seen.push(new URL(url).searchParams.get('filters')!)
    return Response.json({ info: { Datas: [] } })
  })
  for (const term of ['全一期', '甜', '古代']) await discover('hotRadio', term, 1, signal(), 'ME')
  expect(seen).toEqual(['3_0_0_0_0', '0_0_0_201_0', '0_0_0_2_0'])
})

it('translates 24-item source pages into consecutive 30-item video pages', async () => {
  vi.spyOn(feeds, 'fetchTagFeed').mockResolvedValue(new Map([['单曲', '单曲']]))
  const items = Array.from({ length: 56 }, (_, i) => ({ slug: 'lz' + i, title: '单曲' + i }))
  vi.stubGlobal('fetch', async (url: string) => {
    const n = Number(new URL(url).searchParams.get('page'))
    return Response.json({ pages: 3, total: items.length, items: items.slice((n - 1) * 24, n * 24) })
  })
  const a = await discover('mvTop', '单曲', 1, signal(), 'LZ')
  const b = await discover('mvTop', '单曲', 2, signal(), 'LZ')
  expect(a.songs).toHaveLength(30)
  expect(b.songs).toHaveLength(26)
  expect(b.more).toBe(false)
  expect([...a.songs, ...b.songs].map((t) => t.title)).toEqual(items.map((t) => t.title))
})

it('refreshes a changed tag id before loading a forced page and never falls back to an unfiltered page', async () => {
  const refresh = vi
    .spyOn(feeds, 'fetchTagFeed')
    .mockResolvedValueOnce(new Map([['流行', '101']]))
    .mockResolvedValueOnce(new Map([['流行', '202']]))
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    return Response.json({ data: { songs: [{ id: 1, name: '新歌', ar: [] }], page: { more: false } } })
  })
  await tagOptions('new', 'NC')
  await discover('new', '流行', 1, signal(), 'NC', true)
  expect(refresh).toHaveBeenCalledTimes(2)
  expect(urls[0]).toContain('tagId=202')
  await expect(discover('new', '未知', 1, signal(), 'NC')).rejects.toThrow('unavailable tag')
  expect(urls).toHaveLength(1)
})

// Trace the real adapter with fetch intercepted. No network calls per label.
interface Check {
  kind: BrowseKind
  source: string
  term: string
  params: TagParams
}
const run = ({ kind, source, term, params }: Check, sig: AbortSignal) =>
  taggedPage({ kind, source, term, page: 1, signal: sig }, params, () =>
    plainPage(kind, term, 1, sig, source)
  )
type RequestData = { url: URL; values: Record<string, string> }
function matches(req: RequestData, key: string, p: string, params: TagParams) {
  const { url, values } = req
  const path = decodeURIComponent(url.pathname)
  if (key === 'CATALOGUE_FEED') {
    const paths: Record<string, string> = {
      ncSongs: '/personalized/newsong',
      ncAlbums: '/discovery/newAlbum',
      ncDigital: '/vipmall/albumproduct/list',
      ncPrograms: '/personalized/djprogram',
      ncHours: '/djprogram/toplist/hours',
      ncChart: '/program/toplist/v1',
      ncMv: '/personalized/mv',
      ncExclusive: '/mv/exclusive/rcmd',
      ncHot: '/djradio/hot/v1',
      ncRadio: '/djradio/recommend/v1',
      ncPaid: '/djradio/toplist/pay',
      ncGifts: '/djradio/home/paygift/list',
      ncCategories: '/djradio/home/category/recommend',
      mgHome: '/index-show/recommend-playlist/v3.0',
      mgAuditions: '/vip-exclusive/auditions-list/v1.0',
      dbReleases: '/chart',
      kgEffects: '/pubsongs/v1/get_sound_effect_list',
      kgDiscovery: '/homediscoverrec/v1/client/home_discover_rec',
      mgSquare: '/playlist-square-recommend/v1.0',
      biPrecious: '/popular/precious',
      hkGuess: '/Getvideolandfeed',
      meSummer: '/dramaapi/summerdrama',
      qiHome: '/v1/index',
      qiShow: '/v1/album/xdpublish'
    }
    const period = ['meWeek', 'meMonth', 'meAll'].indexOf(p) + 1
    if (p === 'yyKorean' || p === 'yyCreators')
      return url.hostname === 'video-api.yinyuetai.com' && path === '/video/explore/channelVideos' &&
        values.channelId === (p === 'yyKorean' ? '6998475633361805312' : '7005423896983887872')
    if (p.startsWith('fs')) return url.hostname === '5sing.kugou.com' && path === '/index.html'
    if (p.startsWith('kw')) return url.hostname === 'www.kuwo.cn' && path === '/pc/index/info' && values.apiVer === '1'
    if (period) return path.endsWith('/drama-reward-rank') && values.period === String(period)
    if (p === 'qiShow' && (values.type !== 'showstart' || values.module_name !== '秀动发行')) return false
    return !!paths[p] && path.endsWith(paths[p])
  }
  const [a, b, c, d] = p.split(' ')
  const fields: Record<string, string> = {
    STYLE_PLAYLIST_NC: 'tagId',
    STYLE_NEW_SONG_NC: 'tagId',
    STYLE_HOT_SONG_NC: 'tagId',
    STYLE_ARTIST_NC: 'tagId',
    STYLE_ALBUM_NC: 'tagId',
    RECOMMEND_CAT_PLAYLIST_KG: 'c',
    TOP_PLAYLIST_KG: 'c',
    CAT_PLAYLIST_QI: 'subCateId',
    CAT_PLAYLIST_MG: 'tagId',
    NEW_PLAYLIST_ME: 'tid',
    CAT_PLAYLIST_ME: 'tid',
    NEW_PLAYLIST_FS: 'tagName',
    HOT_PLAYLIST_FS: 'tagName',
    PICKED_PLAYLIST_NC: 'cat',
    HIGH_QUALITY_PLAYLIST_NC: 'cat',
    IP_PLAYLIST_KG: 'ip',
    IP_SONG_KG: 'ip_id',
    IP_ALBUM_KG: 'ip_id',
    IP_ARTIST_KG: 'ip_id',
    IP_MV_KG: 'ip_id',
    CARD_SONG_KG: 'card_id',
    THEME_SONG_KG: 'theme_category_id',
    FAST_NEW_SONG_NC: 'areaId',
    STYLE_SONG_KG: 'tagids',
    THEME_PLAYLIST_SONG_KG: 'theme_id',
    RECOMMEND_NEW_SONG_KG: 'type',
    RECOMMEND_NEW_SONG_QQ: 'type',
    NEW_ALBUM_NC: 'area',
    NEW_ALBUM_QQ: 'area',
    LANG_DI_ALBUM_NC: 'area',
    CAT_ALBUM_DT: 'filter_id',
    ARTIST_RANK_LIST_NC: 'type',
    ARTIST_LIST_KW: 'category',
    CAT_ARTIST_MG: 'tab',
    CAT_CV_ME: 'initial',
    CAT_HOT_RADIO_NC: 'cateId',
    CAT_REC_RADIO_NC: 'cateId',
    CAT_RADIO_DB: 'type',
    CHANNEL_RADIO_XM: 'groupId',
    INDEX_CAT_PROGRAM_ME: 'id',
    RECOMMEND_MV_KG: 'id',
    RECOMMEND_MV_KW: 'pid',
    RECOMMEND_VIDEO_HK: 'tab',
    NEW_MV_QQ: 'lan',
    MV_RANK_NC: 'area',
    CAT_RANK_VIDEO_BI: 'rid',
    POP_SERIES_VIDEO_BI: 'number',
    VIDEO_LZ: 'category'
  }
  if (fields[key]) return values[fields[key]] === p
  switch (key) {
    case 'CAT_PLAYLIST_KW':
      return values.id === a && (b === '43' ? path === '/er.s' : path.endsWith('/getTagPlayList'))
    case 'NEW_PLAYLIST_QQ':
    case 'CAT_PLAYLIST_QQ':
      return values.category_id === p || values.id === p
    case 'ALL_MV_NC':
      return (
        values.tags === JSON.stringify({ area: params.MV_RANK_NC || '全部', type: p, order: '上升最快' })
      )
    case 'RECOMMEND_MV_QQ':
      return values.area_id === p && values.version_id === params.RECOMMEND_MV_QQ_2
    case 'ARTIST_RANK_QQ':
      return values.sex === a && values.genre === b && values.index === c && values.area === d
    case 'HOT_ARTIST_LIST_KG':
      return values.sextype === a && values.type === b
    case 'ALL_ARTIST_KW':
      return values.category === a && values.prefix === b
    case 'CAT_ARTIST_NC':
      return values.type === a && values.area === b && values.initial === c
    case 'CAT_ARTIST_QI':
      return values.artistFristLetter === a && values.artistRegion === b && values.artistGender === c
    case 'RECOMMEND_NEW_SONG_FS':
      return values.s === a && values.l === b
    case 'CAT_GAME_RADIO_DB':
      return values.genres === a && values.platforms === b
    case 'CAT_RADIO_XM':
      return values.category === a && values.subcategory === b
    case 'RANK_RADIO_XM':
      return values.typeId === a && values.clusterId === b
    case 'CAT_RADIO_ME':
      return values.filters === (d === undefined ? [c, 0, a, b, 0] : [a, b, c, d, 0]).join('_')
    case 'CAT_RADIO_MG':
      return path.endsWith('/category/list/v1.0') && values.selected === p
    case 'NEW_ALBUM_KG':
      return path.endsWith('/mobile_newalbum_sp') && values.selected === p
    case 'FM_SONG_KG':
      return values.fmid === a && values.fmtype === b
    case 'VIDEO_FA':
      return path === (a ? '/video/' : '/teaparty/') + decodeURIComponent(a || b) + '/'
    case 'CAT_ALBUM_DB':
      return path === '/tag/' + p
    case 'EXP_PROGRAM_ME':
      return path === '/explore/' + p
    case 'EXP_PLAYLIST_ME':
      return path === '/explore/getAlbumFromTag/' + p
    case 'HOT_MUSIC_GG':
    case 'RECOMMEND_NEW_SONG_GG':
      return path.startsWith('/' + p)
    case 'HOT_MUSIC_HF':
      return path === '/top/week/download'
    case 'DIRECTORY_FS':
      return p === 'bz'
        ? path.includes('bzsong')
        : path.includes(p) ||
            (path.startsWith('/' + a.split('/')[0] + '/list') && values.t === p.split('/')[1])
    default:
      return false
  }
}
const live = process.env.LIGHTMUSIC_LIVE_TAGS === '1'
it('routes every visible tag and every parameter group independently', async () => {
  const recorded = new Map<string, number>()
  const read = feeds.fetchTagFeed
  if (live)
    vi.spyOn(feeds, 'fetchTagFeed').mockImplementation(async (name, signal) => {
      const data = await read(name, signal)
      recorded.set(name, data.size)
      return data
    })
  const jobs: Check[] = []
  const failed: string[] = []
  const breakdown: Record<string, Record<string, number>> = {}
  for (const kind of Object.values(kinds)) {
    const data = live ? await loadTagTable(kind, 'ALL') : snapshot(kind, 'ALL')
    for (const site of data.failed) failed.push(kind + ' ' + site)
    breakdown[kind] = {}
    for (const [source, site] of data.table) {
      const labels = [...site.keys()].filter(Boolean)
      if (!labels.length) continue
      breakdown[kind][source] = labels.length
      if (live) expect((await tagOptions(kind, source)).tags).toEqual(labels)
      for (const term of labels) jobs.push({ kind, source, term, params: site.get(term)! })
    }
  }
  const trace: RequestData[] = []
  const samples = new Map<string, Check>()
  const errors: string[] = []
  const report: string[][] = []
  const sig = signal()
  vi.stubGlobal('fetch', async (raw: string, init?: RequestInit) => {
    const url = new URL(raw)
    const values = Object.fromEntries(url.searchParams)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    const more = values.data ? JSON.parse(values.data).req.param : body.data?.[0] || body
    for (const [k, v] of Object.entries(more)) values[k] = String(v)
    trace.push({ url, values })
    // These two adapters select a field from a single grouped payload locally.
    if (url.pathname.endsWith('/mobile_newalbum_sp') || url.pathname.endsWith('/category/list/v1.0')) {
      const groups = url.pathname.endsWith('/mobile_newalbum_sp')
        ? ['chn', 'kor', 'eur', 'jpn']
        : jobs.flatMap((j) => j.params.CAT_RADIO_MG || [])
      return Response.json({
        status: 1,
        data: Object.fromEntries(
          groups
            .filter(Boolean)
            .map((id, i) => [id, [{ resId: i + 1, txt: id, albumid: i + 1, albumname: id }]])
        )
      })
    }
    throw Error('trace')
  })
  for (const job of jobs) {
    const { kind, source, term, params } = job
    for (const [key, value] of Object.entries(params)) {
      if (key === 'RECOMMEND_MV_QQ_2') continue
      const group: TagParams =
        key === 'RECOMMEND_MV_QQ'
          ? { [key]: value, RECOMMEND_MV_QQ_2: params.RECOMMEND_MV_QQ_2 }
          : key === 'ALL_MV_NC'
            ? { [key]: value, ...(params.MV_RANK_NC ? { MV_RANK_NC: params.MV_RANK_NC } : {}) }
            : { [key]: value }
      const one = { ...job, params: group }
      // Exercise separate directory variants even where they share a module.
      const variants: Record<string, string> = {
        CATALOGUE_FEED: value,
        VIDEO_FA: value.startsWith(' ') ? 'live' : 'video',
        RECOMMEND_NEW_SONG_FS: value.startsWith(' ') ? 'language' : 'style',
        CAT_GAME_RADIO_DB: value.startsWith(' ') ? 'platform' : 'genre',
        RECOMMEND_MV_QQ: value === '15' ? 'version' : 'region',
        RECOMMEND_MV_KG: value === '0' ? 'all' : 'channel',
        ARTIST_RANK_QQ:
          value.split(' ')[2] !== '-100' ? 'index' : value.split(' ')[1] !== '-100' ? 'genre' : 'category',
        CAT_ARTIST_NC: /^[A-Z]$/.test(term) ? 'index' : 'category',
        ALL_ARTIST_KW: /^[A-Z]$/.test(term) ? 'index' : 'category',
        CAT_ARTIST_QI: /^[A-Z]$/.test(term) ? 'index' : 'category',
        CAT_RADIO_ME: String(value.split(' ').findIndex((p) => p !== '0')),
        CAT_PLAYLIST_KW: value.endsWith(' 43') ? 'special' : 'category'
      }
      const id = [kind, source, key, variants[key] || ''].join(' ').trim()
      if (!samples.has(id)) samples.set(id, one)
      trace.length = 0
      const response = await run(one, sig).catch(() => undefined)
      if (response && trace.length) trace[0].values.selected = response.items[0]?.name
      const ok = trace.some((req) => matches(req, key, value, params))
      if (!ok) errors.push([id, term, JSON.stringify(value), trace.map((t) => t.url.pathname)].join(' '))
      report.push([kind, source, term, key, value, group.RECOMMEND_MV_QQ_2 || '', ok ? 'OK' : 'FAIL'])
    }
  }
  vi.unstubAllGlobals()
  console.log(
    'labels',
    jobs.length,
    'requests checked',
    report.length,
    'route samples',
    samples.size,
    'failures',
    errors.length,
    errors.slice(0, 8)
  )
  if (live) {
    const queue = [...samples]
    const results: Record<string, string | number> = {}
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (queue.length) {
          const [key, sample] = queue.shift()!
          try {
            const page = await run(sample, AbortSignal.timeout(10000))
            results[key] = page.items.length + page.songs.length
          } catch (e) {
            results[key] = e instanceof Error ? e.message : 'failed'
          }
        }
      })
    )
    const summary = {
      at: new Date().toISOString(),
      labels: jobs.length,
      checks: report.length,
      errors,
      failed,
      breakdown,
      feeds: Object.fromEntries(recorded),
      results,
      samples: Object.fromEntries([...samples].map(([k, v]) => [k, v.term]))
    }
    mkdirSync('.scratch/runs', { recursive: true })
    writeFileSync('.scratch/runs/recommendation-check.json', JSON.stringify(summary, null, 2))
    writeFileSync(
      '.scratch/runs/recommendation-tags.json',
      JSON.stringify([['模块', '音源', '标签', '请求', '参数', '附加参数', '参数校验'], ...report])
    )
    console.log(
      'live',
      recorded.size,
      'feeds',
      failed,
      Object.entries(results).filter(([, n]) => !(Number(n) > 0))
    )
    expect(failed).toEqual([])
    expect(recorded.size).toBe(
      new Set(
        Object.values(loaders)
          .flat()
          .map((x) => x[1])
      ).size
    )
    expect(Object.values(results).filter((n) => !(Number(n) > 0))).toEqual([])
  }
  expect(errors.slice(0, 15)).toEqual([])
}, 120000)
