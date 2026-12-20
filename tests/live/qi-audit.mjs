// Anonymous catalogue probes. Report counts only, never song text, media URLs or raw errors.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
const load = (path) => server.ssrLoadModule('/src/' + path + '.ts')
const signal = () => AbortSignal.timeout(11000)
const paging = { pageNo: '1', pageSize: '30' }
const unique = (rows, key) => new Set(rows.map((r) => r[key])).size
const code = (e) => (/^schema \d+$/.test(e.message) ? e.message : e.name)
async function probe(name, fn) {
  try {
    console.log(name, JSON.stringify(await fn()))
  } catch (e) {
    console.error(name, code(e))
    process.exitCode = 1
  }
}

try {
  const { sourceAdapter } = await load('services/sources/registry')
  const adapter = sourceAdapter('QI')
  const { qiDirectory } = await load('services/catalogue/qiDirectory')
  const { responseBytes } = await load('services/media/remote')
  const { sourceLyrics } = await load('services/lyrics/sourceLyrics')
  const { lyricQuality } = await load('services/lyrics/localLyrics')
  const { discover } = await load('services/catalogue/discover')
  const get = async (path, args = {}) => (await qiDirectory(path, args, signal())).data

  await probe('links', async () => {
    const { artistInput } = await load('shared/artist')
    const { albumInput } = await load('shared/album')
    const { playlistInput, playlistLink } = await load('shared/playlist')
    const matches = (host) =>
      [
        [artistInput, 'artist', 'A10135332'],
        [albumInput, 'album', 'P10004145875'],
        [playlistInput, 'songlist', '309519']
      ].map(([parse, path, id]) => {
        const value = parse('https://' + host + '/' + path + '/' + id, 'QI')
        return value?.source === 'QI' && value.id === id
      })
    return {
      taihe: matches('music.taihe.com'),
      q91: matches('music.91q.com'),
      playlistLink: !!playlistLink('QI', '309519')
    }
  })
  await probe('index', async () => {
    const modules = await get('index', { type: 'song', pageSize: '12' })
    const lists = modules.filter((m) => m.type === 'tracklist')
    const rows = lists.flatMap((m) => m.result)
    const current = await adapter.browse({
      kind: 'recommended',
      term: '',
      page: 1,
      source: 'QI',
      signal: signal()
    })
    return {
      groups: lists.length,
      rows: rows.length,
      unique: unique(rows, 'id'),
      app: current.items.length
    }
  })
  await probe('banner/list', async () => {
    const { result } = await get('banner/list')
    return { rows: result.length, types: [...new Set(result.map((t) => Number(t.jumpType)))] }
  })
  await probe('radio/random', async () => {
    const { result, total, haveMore } = await get('radio/random')
    assert.ok(result.length && result.every((t) => /^T\d+$/.test(t.TSID)))
    return { rows: result.length, unique: unique(result, 'TSID'), total, haveMore }
  })
  await probe('video/recommend', async () => {
    const { result } = await get('video/recommend', { pageSize: '8' })
    const list = await get('video/list', paging)
    const ids = new Set(list.result.map((t) => t.assetCode))
    return { rows: result.length, alsoOnFirstPage: result.filter((t) => ids.has(t.assetCode)).length }
  })
  await probe('video/info', async () => {
    const assetCode = 'V10000010699'
    const video = (await get('video/info', { assetCode })).find((row) => row.assetCode === assetCode)
    const ids = video.trackAssetCode
    assert.ok(Array.isArray(ids) && ids.length && ids.length <= 30 && ids.every((id) => /^T\d+$/.test(id)))
    const songs = await get('song/info', { TSID: ids.join(',') })
    assert.ok(songs.every((t) => ids.includes(t.TSID)))
    return {
      candidates: ids.length,
      matched: unique(songs, 'TSID'),
      albums: unique(songs, 'albumAssetCode')
    }
  })
  await probe('tracklist/list', async () => {
    const page = 4
    const d = await get('tracklist/list', { ...paging, subCateId: '2368', pageNo: String(page) })
    const app = await discover('hot', '华语', page, signal(), 'QI')
    return {
      rows: d.result.length,
      total: d.total,
      haveMore: d.haveMore,
      app: app.items.length,
      appTotal: app.total ?? null,
      appMore: app.more ?? null
    }
  })
  await probe('search + song/info', async () => {
    const { typeTrack } = await get('search', { type: '1', word: '赵雷', ...paging })
    const ids = typeTrack.map((t) => t.TSID)
    assert.ok(ids.length && ids.length <= 30 && ids.every((id) => /^T\d+$/.test(id)))
    const details = await get('song/info', { TSID: ids.join(',') })
    assert.ok(details.every((t) => ids.includes(t.TSID)))
    return {
      rows: ids.length,
      matched: unique(details, 'TSID'),
      txt: details.filter((t) => URL.parse(t.lyric)?.pathname.endsWith('.txt')).length
    }
  })
  await probe('song/info mixed', async () => {
    const ids = ['T10064322141', 'T10045899897', 'T10064322160']
    const details = await get('song/info', { TSID: ids.join(',') })
    return { found: ids.map((id) => details.some((t) => t.TSID === id)) }
  })
  for (const [path, from, legacy, to, pattern, detail, key] of [
    ['artist/artistid2asid', 'artistid', '2517', 'asid', /^A\d+$/, 'artist/info', 'artistCode'],
    ['album/albumid2psid', 'albumid', '268275533', 'psid', /^P\d+$/, 'album/info', 'albumAssetCode'],
    ['song/songid2tsid', 'songid', '268275324', 'tsid', /^T\d+$/, 'song/info', 'TSID']
  ]) {
    await probe(path, async () => {
      const mappings = await get(path, { [from]: legacy })
      const id = mappings.find((t) => String(t[from]) === legacy)?.[to]
      assert.match(id, pattern)
      try {
        const data = await get(detail, { [key]: id })
        assert.ok([data].flat().some((row) => row[key] === id))
        return { mapped: true, detail: 'matched' }
      } catch (e) {
        if (e.message !== 'schema 23010') throw e
        return { mapped: true, detail: 23010 }
      }
    })
  }
  for (const TSID of ['T10064322141', 'T10064322160', 'T10065719601', 'T10038987124']) {
    await probe('lyrics ' + TSID, async () => {
      const rows = await get('song/info', { TSID })
      const entry = rows.find((row) => row.TSID === TSID)
      const url = new URL(entry.lyric)
      assert.ok(/^https?:$/.test(url.protocol) && !url.username && !url.password && !url.port)
      assert.equal(url.hostname, 'static-qianqian.taihe.com')
      url.protocol = 'https:'
      const res = await fetch(url, { signal: signal(), credentials: 'omit', redirect: 'error' })
      assert.equal(res.status, 200)
      const bytes = await responseBytes(res, 4000000)
      const raw = bytes.toString('utf8').trim()
      assert.ok(raw && !/^[<{]/.test(raw) && !raw.includes('\0'))
      const parsed = await sourceLyrics(raw)
      const track = adapter.decode({ errno: 22000, data: { typeTrack: [entry] } })[0]
      const current = await adapter.lyrics(track, signal())
      return {
        bytes: bytes.length,
        format: parsed.format,
        quality: lyricQuality(parsed),
        app: current?.format ?? null
      }
    })
  }
} finally {
  await server.close()
}
