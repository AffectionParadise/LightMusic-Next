// Anonymous catalogue test. --media additionally probes the first 8 KiB via the native adapters.
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
const load = (path) => server.ssrLoadModule('/src/' + path + '.ts')
const signal = () => AbortSignal.timeout(10000)
const check = (condition, name) => {
  if (!condition) throw Error('check ' + name)
}
let passed = 0
let failed = 0
async function sample(key, run) {
  try {
    const result = await run()
    console.log(key, 'OK', JSON.stringify(result))
    passed++
  } catch (e) {
    const safe = /^(?:HTTP \d+|schema(?: -?\d+)?|restricted|check [a-z-]+)$/.test(e.message)
    console.log(key, 'FAILED', safe ? e.message : e.name)
    failed++
  }
}

try {
  const { discover } = await load('services/catalogue/discover')
  const { get } = await load('services/catalogue/catalogue')
  const { ncMvInfo } = await load('services/media/mvDetails')
  const { ncRead } = await load('services/integrations/neteaseRead')
  const { audioDetails } = await load('services/sources/kg/records')
  const { presetTags, recommendationTags } = await load('shared/recommendations')
  const { sourcesFor } = await load('shared/catalogue')
  const { stream, deliveredSource } = await load('services/online')
  const { deniesTrackDownload, playbackRestricted } = await load('shared/access')
  async function probe(song, purpose) {
    if (playbackRestricted(song) || (purpose === 'download' && deniesTrackDownload(song)))
      return 'restricted'
    try {
      const res = await stream(
        song,
        'bytes=0-8191',
        signal(),
        song.video ? 480 : 128000,
        purpose,
        false,
        false
      )
      const reader = res.body?.getReader()
      if (!reader) return 'empty'
      try {
        if (!res.ok || deliveredSource(song, res) !== song.source) return 'unverified'
        let data = Buffer.alloc(0)
        while (data.length < 512) {
          const chunk = await reader.read()
          if (chunk.done) break
          data = Buffer.concat([data, chunk.value.subarray(0, 8192 - data.length)])
        }
        if (data.length < 32) return 'short'
        if (data.toString('ascii', 4, 8) === 'ftyp') return 'mp4'
        if (song.video) return 'unknown'
        if (data.toString('ascii', 0, 4) === 'fLaC') return 'flac'
        if (data.toString('ascii', 0, 3) === 'ID3' || (data[0] === 255 && (data[1] & 224) === 224))
          return 'mpeg'
        if (data[0] === 71 && data[188] === 71 && data[376] === 71) return 'ts'
        return 'unknown'
      } finally {
        await reader.cancel()
      }
    } catch (e) {
      if (/^(?:HTTP \d+|schema(?: -?\d+)?|restricted)$/.test(e.message)) return e.message
      return e.detail || e.name
    }
  }
  async function media(song) {
    if (!process.argv.includes('--media')) return {}
    return { play: await probe(song, 'play'), download: await probe(song, 'download') }
  }
  const read = (source, kind, term, page = 1) => discover(kind, term, page, signal(), source)
  const jobs = new Map()
  for (const kind of ['new', 'newAlbum', 'program', 'mvTop', 'hotRadio', 'recommended']) {
    for (const source of sourcesFor(kind)) {
      for (const label of recommendationTags(source, kind)) {
        const key = presetTags(source, kind)[label]?.CATALOGUE_FEED
        if (key) jobs.set(key, { kind, source, label })
      }
    }
  }

  async function detail(kind, source, first) {
    const item = first.items[0]
    const song = first.songs[0]
    const id = item?.id || song.remote.id
    if (item) {
      const sub = await read(source, item.kind + 'Id', id)
      check(sub.songs.length && sub.songs.every((s) => s.source === source), 'detail')
      if (item.kind !== 'playlist')
        check(
          sub.songs.some((s) => String(s.remote?.releaseId) === id),
          'release'
        )
      if (source === 'KG') {
        check(item.kgGlobalId === id && id.startsWith('collection_'), 'collection')
        if (sub.more) {
          const next = await read(source, 'playlistId', id, 2)
          check(
            next.songs.some((s) => !sub.songs.some((t) => t.id === s.id)),
            'playlist-page'
          )
        }
      }
      return { detail: sub.songs.length, ...(await media(sub.songs[0])) }
    }
    if (kind === 'program') {
      const sub = await read(source, 'programSearch', 'id:' + song.remote.programId)
      check(
        sub.songs[0]?.remote?.id === id &&
          String(sub.songs[0].remote.releaseId) === String(song.remote.releaseId),
        'episode'
      )
    } else if (source === 'BI') {
      const parts = await read(source, 'partsId', id)
      check(parts.songs[0]?.remote?.id.startsWith(id + '_p'), 'part')
    } else if (source === 'HK') {
      const r = await get('https://haokan.baidu.com/v?vid=' + id + '&_format=json', signal())
      const video = r.data?.apiData?.curVideoMeta
      check(String(video?.id) === id && Number(video.duration) === song.duration, 'video')
    } else if (source === 'KG') {
      const audio = await audioDetails([id], signal())
      check(
        audio.some((t) => String(t.base?.album_audio_id) === id),
        'recording'
      )
    } else if (kind === 'mvTop') {
      const video = await ncMvInfo(id, signal())
      check(String(video.id) === id && Number(video.duration) > 0, 'mv')
    } else {
      const c = encodeURIComponent(JSON.stringify([{ id }]))
      const r = await ncRead('v3/song/detail?c=' + c, signal())
      check(String(r.songs?.[0]?.id) === id, 'song')
    }
    return { detail: 1, ...(await media(song)) }
  }

  const groups = [
    'ncSongs',
    'ncAlbums',
    'ncDigital',
    'ncPrograms',
    'ncHours',
    'ncChart',
    'ncMv',
    'ncExclusive',
    'ncHot',
    'ncRadio',
    'ncPaid',
    'ncGifts',
    'qiHome',
    'qiShow',
    'meWeek',
    'meMonth',
    'meAll',
    'meSummer',
    'kgDiscovery',
    'kgEffects',
    'mgSquare',
    'biPrecious',
    'hkGuess'
  ]
  const finite = new Set([
    'ncDigital',
    'ncChart',
    'ncHours',
    'ncPaid',
    'meWeek',
    'meMonth',
    'meAll',
    'mgSquare',
    'biPrecious'
  ])
  const single = new Set([
    'ncSongs',
    'ncAlbums',
    'ncPrograms',
    'ncMv',
    'ncRadio',
    'qiHome',
    'meSummer',
    'kgDiscovery',
    'hkGuess'
  ])
  for (const code of groups) {
    await sample(code, async () => {
      check(jobs.has(code), 'route')
      const { kind, source, label } = jobs.get(code)
      const pages = []
      const unique = new Set()
      let art = 0,
        timed = 0,
        first
      for (let page = 1; page <= (finite.has(code) ? 12 : 2); page++) {
        const result = await read(source, kind, label, page)
        first ??= result
        const list = [...result.items, ...result.songs]
        if (single.has(code) && page === 2) {
          check(!list.length && result.more === false, 'single')
          break
        }
        check(list.length && list.length <= 30, 'length')
        pages.push(list.length)
        for (const t of list) {
          const id = t.remote ? (kind === 'program' ? t.remote.programId : t.remote.id) : t.id
          check(t.source === source && id && (t.title || t.name), 'identity')
          check(!unique.has(String(id)), 'duplicate')
          unique.add(String(id))
          if (t.image || t.remote?.albumThumbUrl) art++
          if (t.duration > 0) timed++
          if (kind === 'program') check(t.remote.id && t.remote.releaseId, 'program')
          if (kind === 'mvTop') check(t.video, 'video')
          if (code === 'kgDiscovery')
            check(t.remote.kgMixId === id && /^[a-f\d]{32}$/i.test(t.remote.hash), 'hash')
        }
        if (single.has(code)) check(result.more === false, 'end')
        else if (!result.more) break
      }
      if (finite.has(code)) check(first.total === unique.size, 'total')
      if (!finite.has(code) && !single.has(code)) check(pages.length === 2, 'paging')
      check(art > 0, 'art')
      if (first.songs.length) check(timed > 0, 'duration')
      return { pages, unique: unique.size, art, timed, ...(await detail(kind, source, first)) }
    })
  }
  for (const [id, drama] of [
    ['984899', '27826'],
    ['8259033', '61608']
  ]) {
    await sample('meSound ' + id, async () => {
      const [song] = (await read('ME', 'programSearch', 'id:' + id)).songs
      check(song?.remote?.id === id && song.album && String(song.remote.releaseId) === drama, 'drama')
      const page = await read('ME', 'radioId', drama)
      const index = page.songs.findIndex((s) => s.remote?.id === id && s.album === song.album)
      check(index >= 0, 'roundtrip')
      return { drama, position: index + 1, ...(await media(song)) }
    })
  }
  await sample('meSound standalone', async () => {
    const [song] = (await read('ME', 'programSearch', 'id:1893398')).songs
    check(song?.remote?.id === '1893398' && !song.album && !song.remote.releaseId, 'standalone')
    return { linked: false, ...(await media(song)) }
  })
  console.log('catalogue', { passed, failed })
  if (failed) process.exitCode = 1
} finally {
  await server.close()
}
