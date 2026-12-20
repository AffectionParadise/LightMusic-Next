// Read-only public website checks. No account, stored media links or URL arguments.
import { load } from 'cheerio'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const web = 'https://www.ximalaya.com'
const fm = 'https://mobile.ximalaya.com/radio-first-page-app/'
const rev = web + '/revision/'
const index = 'https://search.ximalaya.com/front/v1'
const decode = process.argv.includes('--fm')
let failed = 0
let checked = 0

class CheckError extends Error {}
function check(ok, reason) {
  if (!ok) throw new CheckError(reason)
}

async function bytes(url, max, media = false) {
  const u = new URL(url)
  const hosts = media
    ? ['live.ximalaya.com', 'broadcast.tx.xmcdn.com']
    : ['www.ximalaya.com', 'mobile.ximalaya.com', 'search.ximalaya.com']
  check(
    u.protocol === 'https:' && hosts.includes(u.hostname) && !u.username && !u.password && !u.port,
    'unexpected host'
  )
  const r = await fetch(u, { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(12000) })
  if (!r.ok || !r.body) {
    await r.body?.cancel()
    throw new CheckError('HTTP ' + r.status)
  }
  const chunks = []
  let size = 0
  for await (const chunk of r.body) {
    size += chunk.length
    check(size <= max, 'response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function read(url) {
  const raw = await bytes(url, 4 * 1024 * 1024)
  const j = JSON.parse(raw.toString('utf8'))
  const code = j.ret ?? j.code
  const data = j.data ?? j.result ?? j.response
  check(code == null || [0, 200].includes(Number(code)), 'site rejected request')
  check(data && !data.riskLevel && !data.illegal, 'missing or restricted data')
  return data
}

async function audit(label, job) {
  try {
    const summary = await job()
    console.log('OK', label, JSON.stringify(summary))
  } catch (e) {
    failed++
    // Fetch and decoder errors may include redirects, paths or signed query strings.
    console.log('CHECK', label, e instanceof CheckError ? e.message : e.name)
  }
  checked++
  await wait(300)
}

async function pages(build, rows, getId) {
  const sizes = []
  const seen = new Set()
  for (const page of [1, 2]) {
    const data = await read(build(page))
    const list = rows(data)
    check(Array.isArray(list) && list.length > 0, 'empty page')
    const ids = list.map(getId)
    check(
      ids.every((id) => /^[1-9]\d*$/.test(String(id))),
      'missing ID'
    )
    const before = seen.size
    for (const id of ids) seen.add(String(id))
    check(seen.size > before, 'page repeated')
    sizes.push(list.length)
  }
  return { sizes, distinct: seen.size, duplicates: sizes[0] + sizes[1] - seen.size }
}

for (const [album, id] of [
  [96978008, 886263989],
  [84674973, 808625256],
  [291718, 1035341215]
]) {
  await audit('album + track + player ' + album, async () => {
    const info = await read(rev + 'album/v1/simple?albumId=' + album)
    const main = info.albumPageMainInfo
    check(info.albumId === album && main?.isPublic === true && main.isPaid === false, 'album changed')
    const { trackInfo: t, albumInfo: a } = await read(rev + 'track/simple?trackId=' + id)
    check(t.trackId === id && a.albumId === album && main.anchorUid === t.anchorUid, 'track mismatch')
    const owner = await read(rev + 'user/basic?uid=' + t.anchorUid)
    check(
      owner.uid === t.anchorUid && owner.nickName && main.anchorName === owner.nickName,
      'owner mismatch'
    )
    const seo = await read(web + '/tdk-web/seo/search/albumInfo?albumId=' + album)
    check(seo.albumId === album && seo.trackCount === a.trackCount && seo.trackCount > 0, 'totals differ')
    const sort = t.position?.sort
    check(sort === 0 || sort === 1, 'missing order')
    const show = await read(rev + 'play/v1/show?id=' + id + '&sort=' + sort + '&size=30&ptype=1')
    const list = show.tracksAudioPlay
    check(show.albumId === album && Array.isArray(list) && list.length <= 30, 'incorrect album window')
    check(
      list.every((r) => r.albumId === album) &&
        list.some((r) => r.trackId === id && r.duration === t.duration),
      'window mismatch'
    )
    return {
      total: seo.trackCount,
      last: seo.lastUptrackId,
      duration: t.duration,
      sort,
      page: show.pageNum,
      rows: list.length,
      firstIndex: list[0].index,
      lastIndex: list.at(-1).index,
      more: show.hasMore
    }
  })
  await audit('public RSS ' + album, async () => {
    let xml
    try {
      xml = (await bytes(web + '/album/' + album + '.xml', 6 * 1024 * 1024)).toString('utf8')
    } catch (e) {
      if (e instanceof CheckError && e.message === 'HTTP 204') return { available: false, status: 204 }
      throw e
    }
    check(!/<!DOCTYPE|<!ENTITY/i.test(xml), 'unsafe XML')
    const $ = load(xml, { xml: true })
    const channel = $('rss > channel')
    const parent = URL.parse(channel.children('link').text().trim())
    check(
      channel.length === 1 &&
        ['www.ximalaya.com', 'ximalaya.com'].includes(parent?.hostname) &&
        parent.pathname.replace(/\/$/, '') === '/album/' + album,
      'unexpected RSS feed'
    )
    const entries = channel.children('item')
    check(entries.length > 0, 'empty subscription')
    const present = entries
      .toArray()
      .some((el) => URL.parse($(el).children('link').text().trim())?.pathname === '/sound/' + id)
    return { count: entries.length, containsSample: present }
  })
  await audit('neighbours ' + id, async () => {
    const list = await read(
      web +
        '/m-revision/page/track/queryRelativeTracksById?trackId=' +
        id +
        '&preOffset=1&nextOffset=8&countKeys=play&order=2'
    )
    check(Array.isArray(list) && list.some((r) => r.id === id), 'missing requested episode')
    const same = list.filter((r) => r.trackInfo?.albumId === album && r.trackInfo.id === r.id)
    check(
      same.some((r) => r.id === id),
      'episode identity mismatch'
    )
    return {
      rows: list.length,
      sameAlbum: same.length,
      withCount: same.filter(
        (r) => r.statCountInfo?.id === r.id && Number.isFinite(r.statCountInfo.playCount)
      ).length
    }
  })
}

await audit('category / music', () =>
  pages(
    (p) => rev + 'category/v2/albums?categoryId=2&pageSize=30&sort=1&pageNum=' + p,
    (r) => r.albums,
    (t) => t.albumId
  )
)
await audit('all recent episodes', () =>
  pages(
    (p) => web + '/web-glue-server/search/track?categoryId=&pageSize=30&pageNo=' + p,
    (r) => r.trackInfos,
    (t) => t.trackId
  )
)
await audit('search / public index', () =>
  pages(
    (p) => index + '?kw=音乐&core=track&rows=30&page=' + p,
    (r) => r.docs,
    (t) => t.id
  )
)
await audit('search / web', () =>
  pages(
    (p) =>
      rev +
      'search/seo?kw=音乐&core=track&rows=15&condition=relation&device=iPhone&spellchecker=true&page=' +
      p,
    (r) => r.track.docs,
    (t) => t.id
  )
)
await audit('album search / play field', async () => {
  const r = await read(index + '?kw=音乐&core=album&rows=30&page=1')
  check(r.docs?.length > 0 && r.start === 0, 'missing album results')
  return { rows: r.docs.length, plays: r.docs.filter((t) => Number(t.play) > 0).length }
})
await audit('host / ordering', async () => {
  const orders = []
  for (const sort of [1, 2]) {
    const r = await read(rev + 'user/track?uid=4584385&orderType=' + sort + '&page=1&pageSize=30&keyWord=')
    check(r.trackList?.length > 0 && r.trackList.every((t) => t.anchorUid === 4584385), 'wrong anchor')
    orders.push(r.trackList.map((t) => t.trackId))
  }
  return { sizes: orders.map((a) => a.length), sameOrder: orders[0].join() === orders[1].join() }
})
await audit('FM / independent station IDs', () =>
  pages(
    (p) => fm + 'search?locationId=0&locationTypeId=0&categoryId=0&pageSize=48&pageNum=' + p,
    (r) => r.radios,
    (t) => t.id
  )
)

await audit('search / trending', async () => {
  const data = await read(rev + 'search/hotWord?size=5')
  check(Array.isArray(data.hots) && data.hots.length > 0, 'no trending terms')
  check(
    data.hots.every((v) => typeof v === 'string' && v.trim()),
    'unexpected trending format'
  )
  return { rows: data.hots.length }
})
await audit('anchor overview', async () => {
  const data = await read(rev + 'user?uid=4584385')
  check(data.uid === 4584385 && data.trackPageInfo?.trackInfoList?.length, 'missing overview')
  return { works: data.trackPageInfo.trackInfoList.length, albums: data.pubPageInfo?.pubInfoList?.length }
})
await audit('anchor charts', async () => {
  const r = await read(rev + 'rank/v3/element?typeId=17&clusterId=74')
  const list = r.rankList?.[0]?.anchors
  check(Array.isArray(list) && list.length, 'no anchor rows')
  return { rows: list.length }
})

// Only validate one public, unencrypted transport stream segment per station.
// No remote URI is passed to the decoder. PCM stays in memory.
async function sample(stream) {
  const url = new URL(stream)
  check(['http:', 'https:'].includes(url.protocol) && url.hostname === 'live.ximalaya.com', 'playlist host')
  url.protocol = 'https:'
  const playlist = (await bytes(url, 64000, true)).toString('utf8')
  check(
    playlist.startsWith('#EXTM3U') && !/#EXT-X-(?:SESSION-)?KEY/i.test(playlist),
    'unsupported playlist'
  )
  const parts = playlist.split(/\r?\n/).filter((s) => s && !s.startsWith('#'))
  check(parts.length >= 2, 'no segments')
  const ts = await bytes(new URL(parts.at(-2), url), 512 * 1024, true)
  check(
    [0, 188, 376].every((i) => ts[i] === 0x47),
    'unexpected TS header'
  )
  const gst = resolve('resources/gstreamer')
  const bin = join(gst, 'bin')
  const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-xm-fm-'))
  try {
    const result = spawnSync(
      join(bin, 'gst-launch-1.0.exe'),
      [
        '-q',
        'fdsrc',
        'fd=0',
        '!',
        'tsdemux',
        '!',
        'aacparse',
        '!',
        'avdec_aac',
        '!',
        'audioconvert',
        '!',
        'audioresample',
        '!',
        'audio/x-raw,format=S16LE,channels=1,rate=16000',
        '!',
        'fdsink',
        'fd=1'
      ],
      {
        input: ts,
        windowsHide: true,
        timeout: 13000,
        maxBuffer: 3 * 1024 * 1024,
        env: {
          ...process.env,
          PATH: bin + ';' + process.env.PATH,
          GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
          GST_REGISTRY_FORK: 'no',
          GST_PLUGIN_PATH: '',
          GST_REGISTRY: join(temp.path, 'cache.bin'),
          GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
        }
      }
    )
    check(result.status === 0 && result.stdout?.length >= 32000, 'decoder not available or no audio')
    const pcm = result.stdout
    let peak = 0
    for (let i = 0; i + 1 < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)))
    check(peak > 0, 'silent segment')
    return { seconds: +(pcm.length / 32000).toFixed(3), peak }
  } finally {
    temp.remove()
  }
}
for (const id of [1011, 966]) {
  await audit('FM ' + id, async () => {
    const r = await read(fm + 'v1/radio?radioId=' + id)
    check(r.id === id && r.name && r.playUrl?.ts64, 'missing station')
    const table = await read(fm + 'v1/getProgramSchedules?device=ios&radioId=' + id)
    const today = table.todaySchedules
    check(Array.isArray(today) && today.length > 0, 'no schedule')
    return { programmes: today.length, ...(decode ? await sample(r.playUrl.ts64) : {}) }
  })
}
console.log(checked, 'groups,', failed, 'to review')
if (failed) process.exitCode = 1
