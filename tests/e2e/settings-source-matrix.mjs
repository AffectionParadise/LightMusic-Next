// Windows only. Feed each real adapter a synthetic catalogue and provider
// response. With --public-sample the test bridge fetches a licensed WAV
// from a fixed HTTPS endpoint on each play and each download.
import { _electron as electron } from 'playwright'
import {
  mkdtempDisposableSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { parseFile } from 'music-metadata'
import { systemSound } from '../helpers/local-source-sample.mjs'
import { flacFixture } from '../helpers/flac-fixture.mjs'
import { sample } from '../helpers/hls-sample.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import assert from 'node:assert/strict'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-signals-'))
const folder = join(profile.path, 'audio')
mkdirSync(folder)
// --system-sound uses the complete local WAV, including as the MV audio track.
const online = process.argv.includes('--public-sample')
const windows = process.argv.includes('--system-sound')
assert.ok(!online || !windows, 'select only one WAV source')
const localSample = online || windows ? await systemSound(profile.path, online) : undefined
const sound = localSample?.sound ?? flacFixture(profile.path, 129)
if (!localSample) sample(profile.path)
const clip = localSample?.clip ?? readFileSync(join(profile.path, 'sample.mp4'))
const duration = localSample?.duration ?? 3
const videoDuration = localSample?.videoDuration ?? 6
const hosts = {
  NC: 'a.music.126.net',
  KG: 'cdn.kugou.com',
  QQ: 'dl.stream.qqmusic.qq.com',
  KW: 'a.kuwo.cn',
  MG: 'a.migu.cn',
  QI: 'cdn.91q.com',
  FS: 'a.kgimg.com',
  ME: 'static.missevan.com',
  XM: 'a.xmcdn.com',
  HF: 'www.hifiti.net',
  GG: 'www.gggmusic.com',
  LZ: 'www.lizhinb.com',
  BI: 'a.bilivideo.com',
  QS: 'a.douyinvod.com',
  FA: 'www.chatcyf.com',
  HK: 'a.bdstatic.com',
  YY: 'a.yinyuetai.com'
}
const ids = process.argv.slice(2).filter((id) => id !== '--system-sound' && id !== '--public-sample')
const sources = ids.length ? ids : Object.keys(hosts)
const links = {},
  data = {}
const hash = 'e'.repeat(32)
for (const source of sources) {
  assert.ok(Object.hasOwn(hosts, source))
  const video = ['HK', 'YY'].includes(source)
  const file = video ? 'test.mp4' : source === 'FA' ? 'test.mp3' : 'test.flac'
  links[source] = 'https://' + hosts[source] + '/' + source + '/' + file
  const id = source + '-fixture'
  const remote = { id: '42' }
  if (source === 'KG') remote.hash = hash
  if (source === 'QQ') remote.mediaMid = 'test'
  if (source === 'FS') remote.id = 'yc_42'
  if (source === 'FA') remote.url = links[source]
  data[id] = {
    id,
    source,
    remote,
    video,
    duration: video ? videoDuration : duration,
    format: video ? 'MV' : source,
    title: 'Test ' + source,
    artist: 'Fixture',
    album: ''
  }
}
if (data['YY-fixture'])
  data['YY-denied'] = {
    ...data['YY-fixture'],
    id: 'YY-denied',
    title: 'Denied sample',
    remote: { id: '43' }
  }
const prefs = {
  language: 'zh',
  autoCheckUpdates: false,
  hotSearch: false,
  suggest: false,
  onlineLyrics: false,
  crossLyrics: 'off',
  downloadLyrics: false,
  embedLyrics: false,
  autoDetectChorus: false,
  autoSwitch: false,
  downloadSwitch: false,
  skipFailed: false,
  preload: false,
  transition: 'normal',
  mode: 100,
  fade: 0,
  diskCache: false,
  memoryReplay: false,
  autoUpgrade: false,
  connectionRetries: 0,
  javaResolvers: false,
  output: 'browser',
  autoResume: false,
  followOS: false,
  volume: 0.08,
  playQuality: 128000,
  downloadQuality: 128000,
  preferLossless: false,
  downloadAfter: 'none'
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    folder,
    data,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }],
    prefs
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const received = []
// Keep identical bytes across Range requests within one operation only.
let operation
const begin = (source, action) => {
  operation = { source, action }
  return received.length
}
const server = createServer(async (req, res) => {
  const key = req.url.slice(1)
  if (!sources.includes(key) || key !== operation?.source) {
    res.writeHead(404)
    res.end()
    return
  }
  const video = data[key + '-fixture'].video
  const current = operation
  let buf
  if (online) {
    try {
      if (!current.body) {
        console.log(key, current.action)
        current.body = localSample.transfer(video)
      }
      buf = await current.body
      assert.equal(operation, current)
    } catch (error) {
      console.error(key, current.action, error.name, error.cause?.code)
      res.writeHead(502)
      res.end()
      return
    }
  } else buf = video ? clip : sound
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
  const start = range ? Number(range[1]) : 0,
    end = Math.min(buf.length, range?.[2] ? Number(range[2]) + 1 : buf.length)
  if (start >= end) {
    res.writeHead(416)
    res.end()
    return
  }
  const headers = {
    'Content-Type': video ? 'video/mp4' : 'audio/flac',
    'Content-Length': end - start,
    'Accept-Ranges': 'bytes'
  }
  if (range) headers['Content-Range'] = 'bytes ' + start + '-' + (end - 1) + '/' + buf.length
  received.push([key, start, end])
  res.writeHead(range ? 206 : 200, headers)
  res.end(buf.subarray(start, end))
})
const release = await reserveAudioOutput()
let app
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  await app.evaluate(
    (_e, { links, hash, base, size, duration, videoDuration }) => {
      const local = globalThis.fetch
      globalThis.seen = []
      globalThis.fetch = async (input, init) => {
        const url = new URL(input)
        const { hostname: h, pathname: p } = url
        const match = Object.keys(links).find((id) => links[id] === url.href)
        if (match) {
          const range = new Headers(init?.headers).get('range')
          return local(base + '/' + match, {
            signal: init?.signal,
            redirect: 'error',
            headers: range ? { Range: range } : {}
          })
        }
        const json = Response.json.bind(Response)
        const ok = { canDownload: 1, duration }
        if (p.includes('song/enhance/player'))
          return json({ code: 200, data: [{ ...ok, id: 42, code: 200, type: 'flac', url: links.NC }] })
        if (p === '/v5/url')
          return json({
            status: 1,
            hash,
            timeLength: duration,
            priv_status: 1,
            canDownload: 1,
            url: [links.KG]
          })
        if (h === 'u.y.qq.com')
          return json({
            code: 0,
            req: {
              code: 0,
              data: {
                sip: ['https://dl.stream.qqmusic.qq.com/'],
                midurlinfo: [{ ...ok, songmid: '42', purl: links.QQ }]
              }
            }
          })
        if (h === 'mobi.kuwo.cn') return json({ code: 200, data: { ...ok, rid: '42', url: links.KW } })
        if (h.endsWith('.migu.cn'))
          return p.includes('/listen/')
            ? json({
                code: '000000',
                data: { ...ok, url: links.MG, song: { ...ok, contentId: '42', copyrightId: '42' } }
              })
            : json({ resource: { ...ok, contentId: '42', copyrightId: '42' } })
        if (p.includes('tracklink'))
          return json({ errno: 22000, data: { ...ok, TSID: '42', isVip: 0, isPaid: 0, path: links.QI } })
        if (h.includes('5sing'))
          return json({
            success: true,
            code: 1000,
            data: { ...ok, songId: 42, songType: 'yc', lqurl: links.FS }
          })
        if (p.includes('/sound/getsound'))
          return json({ success: true, info: { sound: { id: 42, download: 1, soundurl: links.ME } } })
        if (p.includes('/revision/play/'))
          return json({ ret: 200, data: { ...ok, trackId: 42, src: links.XM } })
        if (h === 'www.hifiti.net' || h === 'www.gggmusic.com')
          return new Response(
            '<audio src="' + (h === 'www.hifiti.net' ? links.HF : links.GG) + '"></audio>'
          )
        if (h === 'www.lizhinb.com')
          return p.endsWith('/session')
            ? json(
                { csrf: 'fixture', qualities: ['standard'] },
                { headers: { 'set-cookie': 'fixture=1; Path=/' } }
              )
            : json({ ...ok, trackId: 42, url: links.LZ })
        if (p.includes('music-service-c'))
          return json({ code: 0, data: { ...ok, sid: 42, size, cdns: [links.BI] } })
        if (h === 'beta-luna.douyin.com')
          return json({
            seo_track: { track: { id: '42', duration: Math.round(duration * 1000) } },
            track_player: { url_player_info: 'https://vod-luna.douyin.com/fixture' }
          })
        if (h === 'vod-luna.douyin.com')
          return json({
            Result: {
              Data: {
                PlayInfoList: [{ ...ok, Quality: 'medium', Duration: duration, MainPlayUrl: links.QS }]
              }
            }
          })
        if (h === 'haokan.baidu.com')
          return json({
            data: {
              apiData: {
                curVideoMeta: {
                  id: '42',
                  duration: videoDuration,
                  canDownload: 1,
                  clarityUrl: [{ url: links.HK, key: 'sd', canDownload: 1 }]
                }
              }
            }
          })
        if (h === 'video-api.yinyuetai.com') {
          const id = url.searchParams.get('id')
          return json({
            code: 0,
            data: {
              id,
              ...(id === '42' ? { canDownload: 1 } : {}),
              fullClip: {
                duration: videoDuration,
                canDownload: 1,
                urls: [{ streamType: 2, url: links.YY, canDownload: 1 }]
              }
            }
          })
        }
        globalThis.seen.push(h)
        return new Response(null, { status: 404 })
      }
    },
    {
      links,
      hash,
      base: 'http://127.0.0.1:' + server.address().port,
      size: sound.length,
      duration,
      videoDuration
    }
  )
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  await w.evaluate(() => {
    const original = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      if (!this.hasMeter) {
        this.hasMeter = true
        this.addEventListener('ended', () => {
          window.finish = this.currentTime
        })
      }
      return original.apply(this, args)
    }
  })
  const failed = []
  for (const t of Object.values(data)) {
    const { id, source } = t
    const before = new Set(readdirSync(folder, { recursive: true }))
    await app.evaluate(() => {
      globalThis.seen = []
    })
    await w.evaluate(() => {
      window.finish = 0
    })
    const index = begin(source, 'play')
    await send({ type: 'play', ids: [id] })
    let last = 0,
      end = 0,
      peaks = 0,
      error = ''
    for (let i = 0; i < 130; i++) {
      await w.waitForTimeout(100)
      const s = await read()
      assert.ok(!s.actualSource || s.actualSource === source)
      end = await w.evaluate(() => window.finish || 0)
      if (s.time > last) {
        last = s.time
        peaks++
      }
      if (s.error || end) {
        error = s.error || ''
        break
      }
      if (i > 15 && !s.playing) break
    }
    await send({ type: 'stop' })
    const opened = received.slice(index)
    const complete =
      !error && Math.abs(end - t.duration) < 0.25 && peaks >= 4 && opened.some(([s]) => s === source)
    const n = begin(source, 'download')
    await send({ type: 'download', id })
    let state = 'missing'
    for (let i = 0; i < 48; i++) {
      await w.waitForTimeout(120)
      const job = (await read()).jobs.find((j) => j.id === id)
      if (!job && i > 3) break
      if (!job) continue
      state = job.state
      if (['已完成', '失败', '下载失败', '已取消'].includes(state)) break
    }
    const files = readdirSync(folder, { recursive: true }).filter(
      (f) => !before.has(f) && /\.(mp3|flac|m4a|aac|ogg|wav|opus|mp4)$/i.test(f)
    )
    let length = 0,
      bytes = 0
    if (files.length === 1) {
      const path = join(folder, files[0])
      bytes = statSync(path).size
      const decoded = localSample?.verify(path, t.video)
      length =
        decoded ??
        (t.video && readFileSync(path).equals(clip)
          ? videoDuration
          : (await parseFile(path, { duration: true })).format.duration || 0)
    }
    // A playable rendition with no parent-level grant must not transfer
    // a single media byte for the download, even if the clip says yes.
    if (id === 'YY-denied') {
      assert.ok(complete)
      assert.equal(state, '失败')
      assert.equal(received.length, n)
      assert.equal(operation.body, undefined)
      assert.equal(files.length, 0)
      console.log(source, 'PASS playable but no download grant')
      continue
    }
    const saved =
      state === '已完成' &&
      received.slice(n).some(([s]) => s === source) &&
      Math.abs(length - t.duration) < 0.25
    console.log(
      source,
      'clock',
      last.toFixed(2),
      peaks,
      'end',
      end.toFixed(2),
      complete ? 'PASS' : 'FAIL',
      state,
      bytes,
      length.toFixed(2),
      saved ? 'PASS' : 'FAIL'
    )
    if (!complete || !saved) {
      failed.push(source)
      console.log(
        source,
        'observed',
        !!error,
        opened.length,
        await app.evaluate(() => globalThis.seen.slice(0, 4))
      )
    }
  }
  assert.deepEqual(failed, [])
} finally {
  await app?.close()
  server.close()
  server.closeAllConnections()
  release()
}
