// Anonymous catalogue comparison. Counts reflect this run only. No media,
// account, personal configuration or signed address goes into the output.
import { createServer } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { javaRoot } from '../../scripts/java-root.mjs'

// List actual submit sites, including tag-specific branches. A Java method
// can call several routes or share one with a different recommendation.
if (process.argv.includes('--inventory')) {
  const root = join(javaRoot(), 'src/main/java/net/doge/sdk/service')
  const files = readdirSync(root, { recursive: true })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.java'))
    .sort()
  const calls = [],
    methods = new Set()
  for (const path of files.filter((f) => /\/rcmd\/\w+Req\.java$/.test(f))) {
    const source = readFileSync(join(root, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (s) =>
      s.replace(/[^\n]/g, ' ')
    )
    for (const [i, line] of source.split(/\r?\n/).entries()) {
      if (!line.split('//')[0].includes('executor.submit(')) continue
      const match = line.match(/\b(\w+)Req(?:\.getInstance\(\))?\.(get\w+)\(/)
      if (!match) throw Error('unrecognized submission in ' + path + ' ' + (i + 1))
      const type = match[1][0].toUpperCase() + match[1].slice(1) + 'Req'
      const impl = files.find((f) => f.endsWith('/' + type + '.java'))
      if (!impl) throw Error('missing implementation ' + type)
      methods.add(type + '.' + match[2])
      calls.push([path, i + 1, type.slice(0, 2).toUpperCase(), impl, match[2]].join('\t'))
    }
  }
  console.log(['entry\tline\tsource\timplementation\tmethod', ...calls].join('\n'))
  console.error('dispatches', calls.length, 'distinct methods', methods.size)
  if (!calls.length) process.exitCode = 1
} else await runSamples()

async function runSamples() {
  const server = await createServer({
    configFile: false,
    envFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true }
  })
  const load = (path) => server.ssrLoadModule('/src/services/' + path + '.ts')
  const signal = () => AbortSignal.timeout(10000)
  async function sample(name, run) {
    try {
      const result = await run()
      console.log(name, JSON.stringify(result))
    } catch (e) {
      const reason = /^(HTTP \d+|schema( \d+)?|restricted|id|identity)$/.test(e.message)
        ? e.message
        : e.name
      console.log(name, 'UNAVAILABLE', reason)
      if (reason === 'TypeError' || reason === 'ReferenceError') process.exitCode = 1
    }
  }
  function list(value) {
    if (!Array.isArray(value)) throw Error('schema')
    return value
  }
  function counts(rows, valid = (t) => t?.id && t.name) {
    return { rows: list(rows).length, usable: rows.filter(valid).length }
  }
  const program = (rows) =>
    counts(rows, (t) => t?.program?.id && t.program.name && t.program.radio?.id && t.program.mainSong?.id)
  try {
    const { get } = await load('catalogue/catalogue')
    const { qiDirectory } = await load('catalogue/qiDirectory')
    const { kgCatalogue } = await load('catalogue/kgCatalogue')
    const { program: bySound } = await load('sources/me/search')
    const { dramaEpisodes } = await load('catalogue/stations')
    const { discover } = await load('catalogue/discover')
    const read = (url) => get(url, signal())
    const nc = [
      [
        'personalized/newsong?type=recommend&limit=10&areaId=0',
        (r) => counts(list(r.result).map((t) => t.song))
      ],
      ['discovery/newAlbum', (r) => counts(r.albums)],
      [
        'vipmall/albumproduct/list?area=ALL&limit=10&offset=0&total=true&type=',
        (r) => counts(r.products, (t) => t.albumId && t.albumName)
      ],
      ['personalized/djprogram', (r) => program(r.result)],
      ['djprogram/toplist/hours?limit=10', (r) => program(r.data?.list)],
      ['program/toplist/v1?offset=0&limit=10', (r) => program(r.toplist)],
      ['personalized/mv', (r) => counts(r.result)],
      ['mv/exclusive/rcmd?offset=0&limit=10', (r) => counts(r.data)],
      ['djradio/home/today/perfered?page=0', (r) => counts(r.data)],
      ['djradio/hot/v1?offset=0&limit=10', (r) => counts(r.djRadios)],
      ['djradio/recommend/v1', (r) => counts(r.djRadios)],
      ['djradio/toplist/pay?limit=10', (r) => counts(r.data?.list)],
      ['djradio/home/paygift/list?offset=0&limit=10', (r) => counts(r.data?.list)]
    ]
    for (const [path, measure] of nc)
      await sample('NC ' + path.split('?')[0], async () => {
        const host = path.startsWith('mv/') ? 'interface.music.163.com' : 'music.163.com'
        const data = await read('https://' + host + '/api/' + path)
        if (data.code !== 200) throw Error('schema ' + Number(data.code))
        return measure(data)
      })
    const qi = async (path, params) => (await qiDirectory(path, params, signal())).data
    const page = { pageNo: '1', pageSize: '12' }
    const xd = (pageNo) =>
      qi('album/xdpublish', {
        ...page,
        module_name: '秀动发行',
        moreApi: 'v1/album/xdpublish',
        type: 'showstart',
        pageNo
      })
    function albumIds(data) {
      return list(data?.result)
        .filter((t) => /^P\d+$/.test(t.albumAssetCode) && t.title)
        .map((t) => t.albumAssetCode)
    }
    await sample('QI index and album/list', async () => {
      const modules = list(await qi('index', { type: 'song', pageSize: '12' }))
      const ids = albumIds(modules.find((t) => t.type === 'album'))
      const known = new Set(albumIds(await qi('album/list', page)))
      return { home: ids.length, common: ids.filter((t) => known.has(t)).length }
    })
    await sample('QI album/xdpublish', async () => {
      const first = await xd('1')
      const a = albumIds(first),
        b = albumIds(await xd('2'))
      const known = new Set(albumIds(await qi('album/list', page)))
      if (!a.length) throw Error('schema')
      const detail = await qi('album/info', { albumAssetCode: a[0] })
      if (detail.albumAssetCode !== a[0]) throw Error('identity')
      return {
        total: Number(first.total),
        first: a.length,
        second: b.length,
        unique: new Set([...a, ...b]).size,
        common: a.filter((t) => known.has(t)).length,
        firstAlbumTracks: list(detail.trackList).length
      }
    })
    const me = async (path) => {
      const r = await read('https://www.missevan.com/' + path)
      if (!r.success) throw Error('schema')
      return r.info
    }
    for (const id of ['984899', '8259033'])
      await sample('ME sound ' + id, async () => {
        const [song] = await bySound(id, signal())
        const info = await me('dramaapi/getdramabysound?sound_id=' + id)
        const drama = String(info?.drama?.id)
        if (!/^\d+$/.test(drama) || !info.drama.name || song?.remote?.id !== id) throw Error('identity')
        const match = dramaEpisodes(info, drama).some(
          (e) => String(e.sound_id) === id && String(e.drama_id) === drama
        )
        return {
          hasTitle: !!song.album,
          hasDrama: !!song.remote.releaseId,
          conflict: !!song.remote.releaseId && String(song.remote.releaseId) !== drama,
          drama,
          match
        }
      })
    for (const p of [1, 2, 3])
      await sample('ME reward ' + p, async () => {
        const data = await me('reward/drama-reward-rank?period=' + p + '&page=1&page_size=10')
        return counts(data?.ranks?.Datas)
      })
    await sample('ME summer', async () => counts(list(await me('dramaapi/summerdrama')).flat()))
    await sample('ME recommend', async () => counts(await me('drama/site/recommend')))
    await sample('KG effect lists', async () => {
      const r = await kgCatalogue(
        '/pubsongs/v1/get_sound_effect_list',
        signal(),
        {},
        { page: 1, pagesize: 10 }
      )
      return counts(r.info, (t) => t.global_collection_id && t.name)
    })
    await sample('KG discovery', async () => {
      const r = await kgCatalogue(
        '/homediscoverrec/v1/client/home_discover_rec',
        signal(),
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
          pagesize: 10,
          go_ky_extra: [
            { key: 'network', val: '2' },
            { key: 'play_mode', val: '2' },
            { key: 'no_mv_ret', val: '1' }
          ]
        }
      )
      return counts(r.song_info_list, (t) => t.songname && t.album_audio_id && t.hash_128)
    })
    await sample('KG everyday', async () => {
      const r = await kgCatalogue(
        '/everyday_song_recommend',
        signal(),
        { platform: 'android', userid: '0' },
        {},
        'everydayrec.service.kugou.com'
      )
      return counts(r.song_list, (t) => t.songname && t.album_audio_id && t.hash)
    })
    const mg = async (path) => {
      const r = await read('https://app.c.nf.migu.cn/' + path)
      if (r.code !== '000000') throw Error('schema ' + Number(r.code))
      return r
    }
    await sample('MG playlist square', async () => {
      const r = await mg('pc/bmw/page-data/playlist-square-recommend/v1.0?templateVersion=2')
      const entries = list(r.data?.contents)
        .flatMap((group) => group.contents || [])
        .flatMap((t) => t.contents || [t])
      const ids = entries
        .filter((t) => Number(t.resType) === 2021 && t.txt && /^\d+$/.test(t.resId))
        .map((t) => String(t.resId))
      return { rows: entries.length, playlists: ids.length, unique: new Set(ids).size }
    })
    await sample('MG recommendations', async () => {
      const r = await mg('MIGUM3.0/resource-dataloader/recommend-playlist/v1.0?scene=recommend_playlist')
      return counts(
        r.data?.playLists,
        (t) => t.simpleMusicListItem?.musicListId && t.simpleMusicListItem.title
      )
    })
    for (const id of [23218151, 22425062, 22425072])
      await sample('MG column ' + id, async () => {
        const r = await mg('MIGUM2.0/v1.0/content/querycontentbyId.do?columnId=' + id)
        return counts(r.columnInfo?.contents, (t) => t.objectInfo?.albumId || t.objectInfo?.singerId)
      })
    await sample('BI precious', async () => {
      const r = await read('https://api.bilibili.com/x/web-interface/popular/precious')
      if (r.code !== 0) throw Error('schema ' + Number(r.code))
      return counts(r.data?.list, (t) => t.title && t.bvid && t.aid && t.cid)
    })
    await sample('HK suggestions', async () => {
      const r = await read('https://haokan.baidu.com/videoui/api/Getvideolandfeed?time=' + Date.now())
      return counts(r.data?.apiData, (t) => t.id && t.title)
    })
    // Compare Java's two default QQ charts with Next's dedicated chart reader.
    for (const id of ['4', '26', '62'])
      await sample('QQ chart ' + id, async () => {
        const r = await discover('rankId', id, 1, signal(), 'QQ')
        return counts(r.songs, (t) => t.remote?.id && t.title)
      })
  } finally {
    await server.close()
  }
}
