// Run explicitly with Node 26. No login, user library, media playback or downloads.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const mod = (path) => dev.ssrLoadModule('/src/' + path + '.ts')
const nc = (await mod('services/sources/registry')).sourceAdapter('NC')
const { ncTag } = await mod('services/catalogue/taggedMusic')
const { ncSearch } = await mod('services/search/searchApi')
const { lyricHit } = await mod('services/lyrics/lyricSearch')
const signal = () => AbortSignal.timeout(9000)
const context = (kind, term, page = 1) => ({ source: 'NC', kind, term, page, signal: signal() })

const { discover } = await mod('services/catalogue/discover')
const { playlistInfo } = await mod('services/catalogue/playlistInfo')
const { artistInfo } = await mod('services/catalogue/artistInfo')
const { ncRead } = await mod('services/integrations/neteaseRead')
const { ncLyricPage } = await mod('services/search/searchApi')
const { comments } = await mod('services/catalogue/comments')
const { songVideos } = await mod('services/media/songVideos')
const { neteaseDetails, matchNetEase } = await mod('services/catalogue/neteaseDetails')
const { rankSources } = await mod('core/match')
const { ncMvInfo } = await mod('services/media/mvDetails')
const browse = (kind, term = '', page = 1) => discover(kind, term, page, signal(), 'NC')
let passed = 0,
  failed = 0
const original = globalThis.fetch
// Simulate transport failure on the primary route only. Every fallback uses the real service.
async function check(name, fn, offline = []) {
  if (process.argv[2] && !name.includes(process.argv[2])) return
  const paths = new Set()
  globalThis.fetch = (url, ...args) => {
    const path = new URL(url).pathname
    paths.add(path)
    if (offline.includes(path)) return Promise.reject(new TypeError('fetch failed'))
    return original(url, ...args)
  }
  try {
    const summary = await fn(paths)
    for (const path of offline) assert(paths.has(path))
    console.log('PASS', name, summary)
    passed++
  } catch (e) {
    failed++
    console.error(
      'FAIL',
      name,
      e.name,
      /^(?:schema|HTTP|restricted|mismatch|duration|host|Invalid lyrics)/.test(e.message)
        ? e.message.slice(0, 40)
        : e.cause?.code || '',
      e.stack?.match(/netease.mjs:(\d+:\d+)/)?.[1] || ''
    )
  } finally {
    globalThis.fetch = original
  }
}
const playlist = '2936255937',
  artist = '11127',
  phrase = '故事的小黄花'
const keys = (rows) => rows.map((t) => String(t.remote?.id ?? t.id))
const separate = (a, b) => {
  assert(a.length && b.length)
  assert(!keys(a).some((k) => keys(b).includes(k)))
  return [a.length, b.length]
}
try {
  await check('playlist v6 + v3', async () => {
    const a = await browse('playlistId', playlist)
    assert(a.more && !a.ncGap && a.songs.length === 30)
    const b = await browse('playlistId', playlist, Math.ceil(a.total / 30))
    assert(!b.more && !b.ncGap && b.songs.length)
    return [a.total, a.songs.length, b.songs.length]
  })
  await check('premium cursor', async () => {
    const page = (n) => ncTag(context('hot', '', n), 'HIGH_QUALITY_PLAYLIST_NC', '全部', {})
    const a = await page(1),
      b = await page(2)
    assert(a.more)
    return separate(a.items, b.items)
  })
  await check('related playlist', async (paths) => {
    const r = await browse('related', 'playlist.' + playlist)
    assert(!paths.has('/playlist') && r.items.length && !keys(r.items).includes(playlist))
    assert.equal(new Set(keys(r.items)).size, r.items.length)
    return r.items.length
  })
  await check('playlist dynamic', async () => {
    const r = await playlistInfo('NC', playlist, signal(), true)
    assert([r.plays, r.saves, r.comments, r.shares].every(Number.isFinite))
    return '4 counts'
  })
  await check('album dynamic', async () => {
    const r = (await browse('albumId', '34209')).album
    assert([r.likes, r.saves, r.comments, r.shares].every(Number.isFinite))
    return '4 counts'
  })
  await check('artist intro + followers', async () => {
    const r = await artistInfo('NC', artist, signal())
    assert(r.description?.includes('\n') && Number.isFinite(r.fans))
    return r.description.length
  })
  await check('artist top + catalogue', async () => {
    const a = await browse('artistTopId', artist),
      b = await browse('artistTopId', artist, 2)
    assert(a.more && !b.more && (await browse('artistId', artist)).total >= a.total)
    return separate(a.songs, b.songs)
  })
  await check('rank detail + groups', async () => {
    const r = await browse('rank')
    assert(r.items.some((x) => x.by.split(' · ').length >= 5))
    return r.items.length
  })
  await check('episode detail + voice', async () => {
    const t = (await browse('programSearch', 'id:3733885729')).songs[0]
    assert.equal(String(t.remote.id), '3465063439')
    assert.equal(String(t.remote.releaseId), '795023396')
    assert(nc.page(t, t.remote.id).endsWith('program?id=3733885729'))
    const lyrics = await nc.lyrics(t, signal())
    assert(lyrics?.lyric?.length && lyrics.format === 'yrc')
    return [t.duration, lyrics.sourceText.split('\n').length]
  })
  await check('episode recommendations', async () => {
    const r = await browse('program')
    const count = r.songs.filter((t) => t.remote.listenerCount > 0).length
    assert(count)
    return [r.songs.length, count]
  })
  await check('episode search', async () => {
    const a = await browse('programSearch', '音乐')
    assert(a.more)
    return separate(a.songs, (await browse('programSearch', '音乐', 2)).songs)
  })
  await check('lyric search primary', async () => {
    const r = await browse('lyricSearch', phrase)
    assert(Object.keys(r.lyricHits).length)
    return [r.songs.length, Object.keys(r.lyricHits).length]
  })
  await check('lyric search backup', async () => {
    const a = await ncLyricPage(phrase, 1, signal()),
      b = await ncLyricPage(phrase, 2, signal())
    assert([...a.songs, ...b.songs].every((t) => lyricHit(phrase, t.lyrics)))
    assert.equal(a.songs.length + b.songs.length, Math.min(60, a.songCount))
    return separate(a.songs, b.songs)
  })
  for (const [name, offline] of [
    ['cloud', []],
    ['web', ['/eapi/cloudsearch/pc']],
    ['basic', ['/eapi/cloudsearch/pc', '/api/search/get/web']]
  ]) {
    await check(
      'song search ' + name,
      async (paths) => {
        const result = await ncSearch('晴天', 1, 1, signal())
        if (name === 'web') assert(!paths.has('/api/search/get'))
        const rows = nc.decode({ result })
        await nc.enrich(rows, signal())
        const full = rows.filter(
          (t) => t.artist && t.album && t.duration && t.remote.albumThumbUrl && t.remote.qualityType != null
        )
        assert(rows.length && full.length)
        return [rows.length, full.length]
      },
      offline
    )
  }
  await check(
    'trends backup',
    async () => {
      const r = await browse('trends')
      assert(r.notes?.length)
      return r.notes.length
    },
    ['/api/search/chart/detail']
  )
  for (const legacy of [false, true])
    await check(
      legacy ? 'legacy LRC' : 'new YRC',
      async () => {
        const t = nc.decode({ result: { songs: [{ id: 1901371647, name: 'sample' }] } })[0]
        const lyrics = await nc.lyrics(t, signal())
        assert(lyrics?.lyric?.length)
        assert.equal(lyrics.format, legacy ? 'lrc' : 'yrc')
        return lyrics.format
      },
      legacy ? ['/api/song/lyric/v1'] : []
    )
  await check('floor cursor', async () => {
    const term = 'hot.song.347230'
    const list = await comments('NC', term, 1, signal())
    const parent = list.threads.find((t) => t.replyCount > 20)
    assert(parent)
    const key = term + '.floor.' + parent.id
    const a = await comments('NC', key, 1, signal())
    assert(a.cursor && a.more)
    const b = await comments('NC', key + '.' + a.cursor, 2, signal())
    assert(a.cursor !== b.cursor)
    return separate(a.threads, b.threads)
  })
  await check(
    'MV v1 fallback',
    async () => {
      const data = await ncMvInfo('376199', signal())
      assert(data.duration > 0 && !data.brs)
      return data.duration
    },
    ['/api/mv/detail']
  )
  for (const failure of [false, true])
    await check(
      failure ? 'Mlog failure + MV' : 'Mlog + MV',
      async () => {
        const r = await songVideos('NC', '347230', 1, signal())
        assert(r.songs.length)
        return r.songs.length
      },
      failure ? ['/eapi/mlog/rcmd/feed/list'] : []
    )
  await check('song creators + wiki + rates + hearts', async () => {
    const t = nc.decode({
      result: await ncRead('v3/song/detail?c=' + encodeURIComponent('[{"id":"347230"}]'), signal())
    })[0]
    const { info } = await neteaseDetails(t, signal())
    assert(info.creators?.length && info.language && info.bpm && info.tags?.length && info.intro?.length)
    assert(info.levels?.some((l) => l.name === 'SQ' && l.rate > 0) && Number.isFinite(info.hearts))
    return [info.creators.length, info.language, info.bpm, info.levels.length, info.intro.length]
  })
  await check('song alternate', async () => {
    const { other, info } = await neteaseDetails({ source: 'NC', remote: { id: '27946878' } }, signal())
    assert.equal(String(other?.remote?.id), '4888613')
    assert(info.version?.id === other.id)
    return other.remote.id
  })
  await check('song public match', async () => {
    // Public example in api-enhanced, never a local file.
    const ref = { title: '富士山下', artist: '陈奕迅', album: '', duration: 259.21 }
    const rows = await matchNetEase(ref, 'bd708d006912a09d827f02e754cf8e56', signal())
    const hit = rankSources(ref, rows)[0]
    assert(hit?.score >= 6 && String(hit.t.remote?.id) === '65766')
    return [hit.t.remote.id, hit.t.duration]
  })
  await check('MV tags + thread', async () => {
    const { info } = await neteaseDetails({ source: 'NC', video: true, remote: { id: '376199' } }, signal())
    assert(info.tags?.length && [info.likes, info.comments, info.shares].every(Number.isFinite))
    return [info.tags.length, '3 counts']
  })
  await check('clip thread + detail status', async (paths) => {
    const { info } = await neteaseDetails(
      { source: 'NC', video: true, remote: { id: '89ADDE33C0AAE8EC14B99F6750DB954D', videoType: 1 } },
      signal()
    )
    assert(
      paths.has('/weapi/cloudvideo/v1/video/detail') &&
        [info.likes, info.comments, info.shares].every(Number.isFinite)
    )
    return info.partial ? 'counts only, detail unavailable' : 'detail and counts'
  })
  await check('episode intro', async () => {
    const t = (await browse('programSearch', 'https://music.163.com/#/program?id=3733885729')).songs[0]
    const { info } = await neteaseDetails(t, signal())
    assert(info.intro?.length && Number.isFinite(info.listeners))
    return info.intro.length
  })
  await check('trends primary', async () => {
    const r = await browse('trends')
    assert(r.notes.length)
    return r.notes.length
  })
  await check('rank basic', async () => {
    const r = await ncRead('toplist', signal())
    assert(r.list.length)
    return r.list.length
  })
} finally {
  await dev.close()
}
console.log({ passed, failed })
if (failed || !passed) process.exitCode = 1
