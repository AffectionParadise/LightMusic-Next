import { qiDirectory } from './qiDirectory'
import { load } from 'cheerio'
import { get, qqRequest } from './catalogue'
import { body, clean, field, rowsOf, obj } from '../media/remote'
import { kgCatalogue, kgClient, kgSpecial } from './kgCatalogue'
import { loadTags } from './playlistTags'
import { radioGroups } from './radioGroups'

// Values stay in the main process. Renderers only see labels.
export type TagFeed = Map<string, string>
type Add = (label: unknown, value: unknown) => void
type Reader = (signal: AbortSignal, add: Add) => Promise<void>
const nc = (path: string, signal: AbortSignal) => get('https://music.163.com/api/' + path, signal)
const me = 'https://www.missevan.com/'
const siteTags =
  (site: string): Reader =>
  async (signal, add) => {
    for (const [label, t] of await loadTags(site, signal))
      add(label, t.id + (site === 'KW' ? ' ' + t.digest : ''))
  }
const fa =
  (type: string): Reader =>
  async (signal, add) => {
    const $ = load(await body('https://www.chatcyf.com/' + type + '/', signal))
    $('.filter-item .filter a').each((_, a) => {
      const key = $(a)
        .attr('href')
        ?.split('/' + type + '/')[1]
        ?.split('/')[0]
      if (key && /^[\w%-]+$/.test(key)) add($(a).text(), type === 'video' ? key + ' ' : ' ' + key)
    })
  }
// Both Ximalaya columns come from the same pair of requests.
let xmRequest: ReturnType<typeof radioGroups> | undefined
const xm =
  (rank: boolean): Reader =>
  async (signal, add) => {
    xmRequest ??= radioGroups(signal).finally(() => {
      xmRequest = undefined
    })
    for (const [name, item] of await xmRequest)
      if (item.rank === rank) add(name.replace(/^分类 - /, ''), item.category + ' ' + item.sub)
  }
const readers = {
  styles: async (signal, add) => {
    const visit = (rows: unknown, level: number) => {
      for (const t of rowsOf(rows)) {
        add(t.tagName, t.tagId)
        if (level < 3) visit(t.childrenTags, level + 1)
      }
    }
    visit((await nc('tag/list/get', signal)).data, 1)
  },
  ncQuality: async (signal, add) => {
    for (const t of rowsOf((await nc('playlist/highquality/tags', signal)).tags)) add(t.name, t.name)
  },
  ncLists: async (signal, add) => {
    for (const t of rowsOf((await nc('playlist/catalogue', signal)).sub)) add(t.name, t.name)
  },
  ncRadio: async (signal, add) => {
    for (const t of rowsOf((await nc('djradio/home/category/recommend', signal)).data))
      add(t.categoryName, t.categoryId)
  },
  ncStations: async (signal, add) => {
    for (const t of rowsOf((await nc('djradio/category/get', signal)).categories)) add(t.name, t.id)
  },
  kgLists: async (signal, add) => {
    const groups = field(await kgSpecial(signal), 'data', 'tagids')
    // The mobile directory has a different taxonomy. A failed refresh should
    // keep all six last-known groups instead of silently replacing them.
    for (const k of ['主题', '语种', '风格', '年代', '心情', '场景']) {
      const rows = rowsOf(field(groups, k, 'data'))
      if (!rows.length) throw Error('schema kgLists')
      for (const t of rows) if (/^\d+$/.test(String(t.id))) add(t.name, t.id)
    }
  },
  kgIp: async (signal, add) => {
    const r = await kgCatalogue('/v1/zone/index', signal, {}, undefined, 'yuekucategory.kugou.com')
    for (const t of rowsOf(r.list)) add(t.name, clean(t.special_link).match(/ip_id(?:%3D|=)(\d+)/i)?.[1])
  },
  kgThemes: async (signal, add) => {
    const r = await kgCatalogue(
      '/everydayrec.service/v1/mul_theme_category_recommend',
      signal,
      {},
      { platform: 'android', clienttime: kgClient().clienttime, userid: 0, module_id: 508 }
    )
    for (const t of rowsOf(r.all_theme_detail_list)) add(t.title, t.id)
  },
  kgRadio: async (signal, add) => {
    const { appid, clienttime, clientver, mid, key } = kgClient()
    const r = await kgCatalogue(
      '/v1/class_fm_song',
      signal,
      {},
      { kguid: 0, clienttime, mid, platform: 'android', clientver, uid: 0, get_tracker: 1, key, appid },
      'fm.service.kugou.com'
    )
    for (const group of rowsOf(r.class_list))
      for (const t of rowsOf(group.fmlist))
        if (t.fmid != null && t.fmtype != null) add(t.fmname, t.fmid + ' ' + t.fmtype)
  },
  kgStyle: async (signal, add) => {
    const r = await kgCatalogue('/everydayrec.service/everyday_style_recommend', signal, { tagids: '' }, {})
    for (const group of rowsOf(r.tag_info)) for (const t of rowsOf(group.child)) add(t.name, t.id)
  },
  kgThemeLists: async (signal, add) => {
    const { clientver, clienttime } = kgClient()
    const r = await kgCatalogue(
      '/v2/getthemelist',
      signal,
      {},
      { platform: 'android', clientver, clienttime, area_code: 1, module_id: 1, userid: 0 },
      'everydayrec.service.kugou.com'
    )
    for (const t of rowsOf(r.theme_list)) add(t.title, t.id)
  },
  kgVideo: async (signal, add) => {
    const r = await get(
      'https://mobileservice.kugou.com/api/v5/video/recommend_channel?version=9108&type=2',
      signal
    )
    for (const t of rowsOf(field(r, 'data', 'list'))) add(t.name, t.channel_id)
  },
  qqLists: siteTags('QQ'),
  kwLists: siteTags('KW'),
  meLists: siteTags('ME'),
  artists: async (signal, add) => {
    const r = await qqRequest(
      'Music.SingerListServer',
      'get_singer_list',
      { area: -100, sex: -100, genre: -100, index: -100, sin: 0, cur_page: 1 },
      signal
    )
    const tags = obj(r.tags)
    for (const t of rowsOf(tags.genre))
      if (t.name !== '全部' && t.id != null) add(t.name, '-100 ' + t.id + ' -100 -100')
    for (const t of rowsOf(tags.index))
      if (/^[A-Z#]$/i.test(clean(t.name)) && t.id != null) add(t.name, '-100 -100 ' + t.id + ' -100')
  },
  qqMv: async (signal, add) => {
    const r = await qqRequest('MvService.MvInfoProServer', 'GetAllocTag', {}, signal)
    for (const t of rowsOf(r.version)) if (t.name !== '全部') add(t.name, t.id)
  },
  mgLists: async (signal, add) => {
    const r = await get(
      'https://app.c.nf.migu.cn/MIGUM3.0/v1.0/template/musiclistplaza-taglist/release',
      signal
    )
    for (const g of rowsOf(r.data))
      for (const t of rowsOf(g.content)) if (Array.isArray(t.texts)) add(t.texts[0], t.texts[1])
  },
  mgRadio: async (signal, add) => {
    const r = await get(
      'https://app.c.nf.migu.cn/pc/bmw/page-data/music-radio/v1.0?templateVersion=1',
      signal
    )
    const group = rowsOf(field(r, 'data', 'contents')).find((t) => t.title === '分类电台')
    for (const t of rowsOf(group?.contents))
      if (t.columnId != null) {
        const first = rowsOf(t.contents)[0]
        add(first?.txt, first?.txt2)
      }
  },
  qiLists: async (signal, add) => {
    const r = await qiDirectory('tracklist/category', {}, signal)
    for (const g of rowsOf(r.data)) for (const t of rowsOf(g.subCate)) add(t.categoryName, t.id)
  },
  meExplore: async (signal, add) => {
    const $ = load(await body(me + 'explore', signal))
    $('.explore-tag').each((_, el) => add($(el).find('a').text(), $(el).attr('data-tagid')))
  },
  mePrograms: async (signal, add) => {
    const $ = load(await body(me, signal))
    $('.vw-topcatalog-item.fc-topcatalog-item').each((_, el) => {
      const first = $(el).find('a').first(),
        label = first.attr('title'),
        href = first.attr('href') || ''
      if (!label || href.includes('drama')) return
      add(label, href.match(/\/sound\/m\/([\w-]+)/)?.[1])
      $(el)
        .find('.vw-topcatalog-subitem-container.fc-topcatalog-subitem-container a')
        .each((_, a) => {
          if ($(a).attr('title'))
            add(
              label + ' - ' + $(a).attr('title'),
              $(a)
                .attr('href')
                ?.match(/\/sound\/m\/([\w-]+)/)?.[1]
            )
        })
    })
  },
  meRadio: async (signal, add) => {
    const data = obj((await get(me + 'dramaapi/tag', signal)).info)
    // Current responses group filters by label. Keep the legacy flat arrays as well.
    for (const g of rowsOf(data.index)) {
      const pos = ['标签', '完结度', '年代', '性向'].indexOf(clean(g.label))
      if (pos < 0) continue
      for (const t of rowsOf(g.items)) {
        if (!Number(t.id)) continue
        // The new index uses integrity, orientation, era, tag. Legacy tags below use three fields.
        add(t.name, [1, 3, 2, 0].map((j) => (pos === j ? t.id : 0)).join(' '))
      }
    }
    ;['integrity', 'age', 'tags'].forEach((key, i) => {
      for (const t of rowsOf(data[key]))
        if (t.id != null) add(t.name, [0, 1, 2].map((j) => (i === j ? t.id : 0)).join(' '))
    })
  },
  fsLists: async (signal, add) => {
    const $ = load(await body('https://5sing.kugou.com/gd/gdList', signal))
    $('ul.flx li a').each((_, el) => add($(el).text(), $(el).text()))
  },
  fsNew: async (signal, add) => {
    const $ = load(await body('https://5sing.kugou.com/yc/list', signal)),
      groups = $('dl.song_sort dd')
    for (const k of ['l', 's']) {
      const g = k === 'l' ? groups.first() : groups.last()
      g.find('a').each((_, el) => {
        const id = new URLSearchParams($(el).attr('href')?.split('?').at(-1)).get(k)
        if (id && $(el).text().trim() !== '全部') add($(el).text(), k === 'l' ? ' ' + id : id + ' ')
      })
    }
  },
  dbAlbums: async (signal, add) => {
    const $ = load(await body('https://music.douban.com/tag/', signal))
    $('tbody tr td a').each((_, el) => add($(el).text(), $(el).text()))
  },
  dbMovies: async (signal, add) => {
    const $ = load(await body('https://movie.douban.com/chart', signal))
    $('.types span a').each((_, el) =>
      add(
        $(el).text(),
        $(el)
          .attr('href')
          ?.match(/type=(\d+)/)?.[1]
      )
    )
  },
  dbGames: async (signal, add) => {
    const $ = load(await body('https://www.douban.com/game/explore', signal)),
      groups = $('form.filters fieldset')
    for (const el of $('script').toArray()) {
      const code = $(el).text().trim()
      if (!code.startsWith('{') || !code.includes('"filters"')) continue
      let filters: unknown
      try {
        filters = obj(JSON.parse(code)).filters
      } catch {
        continue
      }
      for (const f of rowsOf(filters)) {
        if (f.name !== 'genres' && f.name !== 'platforms') continue
        for (const t of [...rowsOf(f.options), ...rowsOf(f.sections).flatMap((s) => rowsOf(s.options))])
          if (t.value) add(t.text, f.name === 'genres' ? t.value + ' ' : ' ' + t.value)
      }
    }
    for (const [i, g] of [groups.first(), groups.last()].entries())
      g.find('label:not(.is-active)').each((_, el) => {
        const id = $(el).find('input').attr('value')
        if (id) add($(el).text(), i ? ' ' + id : id + ' ')
      })
  },
  biWeekly: async (signal, add) => {
    const r = await get('https://api.bilibili.com/x/web-interface/popular/series/list', signal)
    for (const t of rowsOf(field(r, 'data', 'list'))) add(t.subject, t.number)
  },
  faVideo: fa('video'),
  faLive: fa('teaparty'),
  lzVideo: async (signal, add) => {
    const cats = (await get('https://www.lizhinb.com/api/v1/videos?page=1', signal)).categories
    if (Array.isArray(cats)) for (const name of cats) if (name !== '全部') add(name, name)
  },
  xmCategories: xm(false),
  xmRanks: xm(true)
} satisfies Record<string, Reader>

export type FeedName = keyof typeof readers
export async function fetchTagFeed(name: FeedName, signal: AbortSignal) {
  const tags: TagFeed = new Map()
  await readers[name](signal, (label, v) => {
    const key = clean(label)
    if (
      !key ||
      key.length > 200 ||
      v == null ||
      typeof v === 'object' ||
      !String(v).trim() ||
      String(v).length > 512 ||
      tags.size >= 5000
    )
      return
    tags.set(key, String(v))
  })
  signal.throwIfAborted()
  if (!tags.size) throw Error('schema ' + name)
  return tags
}
