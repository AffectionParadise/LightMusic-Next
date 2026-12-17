// Live test. Only the selected adapter may resolve media. Fail other endpoints
// before making network requests. A fresh profile per case prevents cache hits.
import { _electron as electron } from 'playwright'
import { createServer } from 'vite'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, statSync, rmSync, readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const targets = [
  ['NC1', 'musicapi.haitangw.net/music/wy.php'],
  ['NC2', 'metings.qjqq.cn/Song_V1'],
  ['NC3', 'api.bileizhen.top/api/netease'],
  ['NC4', 'api.qijieya.cn/meting/'],
  ['NC5', 'metingapi.nanorocky.top/'],
  ['NC6', 'api.byfuns.top/1/'],
  ['QQ1', 'api.xunhuisi.store/API/QQMusic/Song.php'],
  ['KW1', 'musicapi.haitangw.net/music/kw.php'],
  ['KW2', 'music.nxinxz.com/kw.php', 320000],
  ['KG1', 'trackercdn.kugou.com/i/v2/'],
  ['FS1', 'mobileapi.5sing.kugou.com/song/getSongUrl'],
  ...['outage', 'empty', 'drop', 'partial', 'short', 'timeout', 'postprobe'].map((k) => [
    k,
    'musicapi.haitangw.net/music/kw.php'
  ])
]
const queries = {
  NC: ['城南花已开', '1445583737'],
  KG: ['城南花已开', '265053481'],
  QQ: ['Baptism Paul Cardall', '000qfQ3N0tK6pQ'],
  KW: ['轻音乐', '1496071'],
  FS: ['轻音乐', 'yc_2392440'],
  cross: ['Baptism Paul Cardall', '000GSBcE07UOuk']
}
const switching = process.argv.includes('--switch')
const baseline = process.argv.includes('--baseline')
const wanted = process.argv.slice(2).filter((k) => !k.startsWith('--'))
const cases = targets.filter(
  ([name]) => (!switching || /^[A-Z]{2}\d$/.test(name)) && (!wanted.length || wanted.includes(name))
)
assert.ok(cases.length)
const keyFor = (name) => (queries[name.slice(0, 2)] ? name.slice(0, 2) : 'cross')
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const sample = {},
  originals = {}
try {
  const { remoteTrack } = await dev.ssrLoadModule('/src/services/media/remote.ts')
  const { search } = await dev.ssrLoadModule('/src/services/online.ts')
  await Promise.all(
    [...new Set(cases.map(([name]) => keyFor(name)))].map(async (key) => {
      const [query, id] = queries[key]
      for (let i = 0; i < 2 && !sample[key]; i++) {
        const rows = await search(
          query,
          key === 'cross' ? 'QQ' : key,
          1,
          AbortSignal.timeout(11000),
          () => {}
        ).catch(() => [])
        sample[key] = rows.find((t) => String(t.remote?.id) === id)
        // A simulated unavailable queue entry with the same metadata as the
        // target. The real source search, ranking, ID and audio are checked.
        const t = sample[key]
        if (switching && t)
          originals[key] = remoteTrack(
            key === 'NC' ? 'QQ' : 'NC',
            '44444444',
            t.title,
            t.artist,
            t.album,
            t.duration || (key === 'FS' ? 165.825 : 0)
          )[0]
      }
    })
  )
} finally {
  await dev.close()
}

function fullDecode(file, dir) {
  const gst = resolve('resources/gstreamer'),
    bin = join(gst, 'bin')
  const result = spawnSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'uridecodebin',
      'uri=' + pathToFileURL(file).href,
      '!',
      'audioconvert',
      '!',
      'audioresample',
      '!',
      'audio/x-raw,format=S16LE,channels=1,rate=16000',
      '!',
      'filesink',
      'location=decoded.pcm'
    ],
    {
      cwd: dir,
      windowsHide: true,
      timeout: 45000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY_FORK: 'no',
        GST_REGISTRY: join(dir, 'reg.bin'),
        GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
      }
    }
  )
  assert.equal(result.status, 0, 'full decode failed')
  const pcm = readFileSync(join(dir, 'decoded.pcm'))
  assert.ok(pcm.length > 32000 * 10)
  return {
    seconds: +(pcm.length / 32000).toFixed(3),
    sha256: createHash('sha256').update(readFileSync(file)).digest('hex')
  }
}

async function measure(name, api, quality = 128000) {
  const key = keyFor(name),
    t = switching ? originals[key] : sample[key],
    cross = key === 'cross',
    target = cross ? 'KW' : key
  if (!t) return { name, api, error: 'sample not found' }
  const dir = mkdtempSync(join(tmpdir(), 'LightMusic-11-')),
    folder = join(dir, 'media')
  const result = {
    name,
    api,
    quality,
    title: t.title,
    artist: t.artist,
    seconds: t.duration,
    reference: queries[key][1],
    ...(switching ? { from: t.source } : {})
  }
  let app
  try {
    mkdirSync(folder)
    writeFileSync(
      join(dir, 'library.json'),
      JSON.stringify({
        version: 1,
        data: { [t.id]: t },
        lists: [
          { id: 'local', kind: 'local', title: 'Local', ids: [] },
          { id: 'liked', kind: 'collection', title: 'Saved', ids: [t.id] }
        ]
      })
    )
    const env = { ...process.env, LIGHTMUSIC_PROFILE: dir }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    const send = (c) => w.evaluate((c) => window.light.send(c), c)
    const read = () => w.evaluate(() => window.light.initial())
    await app.evaluate(
      ({ dialog }, { api, folder, cross, name, switching, target }) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
        const original = globalThis.fetch
        globalThis.log = { attempts: [], media: [], failures: [] }
        let armed = false
        globalThis.fetch = async (input, init) => {
          const u = new URL(input),
            host = u.hostname,
            full = host + u.pathname
          if (
            switching &&
            ((target === 'NC' && u.pathname === '/eapi/cloudsearch/pc') ||
              (target === 'KG' && host === 'songsearch.kugou.com') ||
              (target === 'QQ' &&
                host === 'u.y.qq.com' &&
                String(init?.body).includes('DoSearchForQQMusicDesktop')) ||
              (target === 'KW' && host === 'search.kuwo.cn') ||
              (target === 'FS' && host === 'search.5sing.kugou.com'))
          )
            return original(input, init)
          if (full === api) {
            const response = await original(input, init)
            globalThis.log.attempts.push(response.status)
            armed = true
            return response
          }
          if (name === 'postprobe' && globalThis.playbackTest) {
            if (host === 'songsearch.kugou.com')
              return Response.json({
                data: {
                  lists: [
                    {
                      ID: '122226185',
                      SongName: 'Baptism',
                      SingerName: 'Paul Cardall',
                      Duration: 220,
                      FileHash: '7'.repeat(32)
                    }
                  ]
                }
              })
            if (host === 'search.kuwo.cn' && !globalThis.log.failures.includes('after-probe'))
              return new Response(null, { status: 503 })
            if (host === 'm.kugou.com')
              return Response.json({
                status: 1,
                url: 'https://test.kugou.com/missing.mp3',
                timeLength: 220,
                bitRate: 128
              })
            if (host === 'test.kugou.com') {
              if (new Headers(init?.headers).get('range') === 'bytes=0-1023') {
                globalThis.log.failures.push('probe')
                return new Response('ID3-valid-probe-only', { headers: { 'Content-Type': 'audio/mpeg' } })
              }
              globalThis.log.failures.push('after-probe')
              return new Response(null, { status: 404 })
            }
          }
          if (cross && host === 'search.kuwo.cn') return original(input, init)
          if (host === '5sing.kugou.com' && u.pathname.endsWith('.html')) return original(input, init)
          if (cross && host === 'u.y.qq.com' && name !== 'outage' && name !== 'postprobe') {
            return Response.json({
              code: 0,
              req: {
                code: 0,
                data: {
                  track_info: { file: { media_mid: 'test' } },
                  sip: ['https://test.qqmusic.qq.com/'],
                  midurlinfo: [
                    { songmid: '000GSBcE07UOuk', purl: name === 'empty' ? '' : 'interrupted.mp3' }
                  ]
                }
              }
            })
          }
          if (host === 'test.qqmusic.qq.com') {
            const headers = { 'Content-Type': 'audio/mpeg', 'Content-Length': '65536' }
            globalThis.log.failures.push(name)
            if (name === 'short') return new Response('ID3-size-mismatch', { headers })
            if (name === 'timeout')
              return new Response(
                new ReadableStream({
                  start(c) {
                    c.enqueue(Buffer.from('ID3-idle-body'))
                  }
                }),
                { headers }
              )
            return name === 'partial'
              ? new Response('ID3-partial-test', { status: 206, headers })
              : new Response(
                  new ReadableStream({
                    start(c) {
                      c.enqueue(Buffer.from('ID3-interrupted-transfer'))
                      setTimeout(() => c.error(Error('terminated')), 80)
                    }
                  }),
                  { headers }
                )
          }
          if (
            armed &&
            input instanceof URL &&
            init?.credentials === 'omit' &&
            !['m.kugou.com', 'u.y.qq.com', 'mobi.kuwo.cn', 'service.5sing.kugou.com'].includes(host)
          ) {
            const response = await original(input, init)
            globalThis.log.media.push({
              host,
              status: response.status,
              range: new Headers(init.headers).has('range'),
              size: Number(response.headers.get('content-length')) || 0
            })
            return response
          }
          return new Response(null, { status: 404 })
        }
      },
      { api, folder, cross, name, switching, target }
    )
    await send({ type: 'chooseFolder' })
    await send({
      type: 'settings',
      patch: {
        autoSwitch: cross || switching,
        downloadSwitch: cross || switching,
        skipFailed: false,
        preload: false,
        downloadLyrics: false,
        connectionRetries: 0,
        playQuality: quality,
        downloadQuality: quality,
        preferLossless: false,
        mediaTimeout: name === 'timeout' ? 5 : 15,
        javaResolvers: true
      }
    })
    const initial = await read()
    assert.equal(initial.downloadDestination, 'media')
    assert.ok(!initial.tracks[t.id].noDownload, 'catalogue disallows download')
    const trace = () => app.evaluate(() => globalThis.log)
    const rounds = !switching && /^NC[456]$/.test(name) ? 2 : 1
    async function play(local = false) {
      const before = (await read()).session
      const error = await send(local ? { type: 'playDownload', id: t.id } : { type: 'play', ids: [t.id] })
      if (error) return { error: 'start failed' }
      let prev = 0
      for (let i = 0; i < 80; i++) {
        await w.waitForTimeout(280)
        const p = await w.evaluate(async () => {
          const s = await window.light.initial(),
            d = document.querySelector('#audio-system').dataset,
            id = s.queue.find((q) => q.key === s.current)?.id
          return {
            id,
            session: s.session,
            source: s.tracks[id]?.source,
            actual: s.actualSource,
            recording: s.actualRecording?.id,
            playing: s.playing,
            error: !!s.error,
            clock: Number(d.clock),
            meter: Number(d.session),
            peak: Number(d.peak),
            quality: s.actualQuality
          }
        })
        if (p.session === before) continue
        if (!p.playing && p.error) return { error: 'player error' }
        if (p.session !== p.meter) continue
        if (p.playing && !p.error && p.peak > 0 && p.clock >= 2 && p.clock > prev && prev > 0) {
          assert.ok(
            local ? !p.source && p.id !== t.id : p.id === t.id && (p.actual || p.source) === target,
            'wrong track'
          )
          if (switching && !local)
            assert.equal(p.recording, sample[key].id, 'unexpected replacement recording')
          await send({ type: 'toggle' })
          return {
            ...(switching && !local ? { matched: true } : {}),
            seconds: p.clock,
            peak: p.peak,
            source: p.actual || p.source || 'local',
            quality: p.quality
          }
        }
        prev = p.clock
      }
      return { error: 'decoder timeout' }
    }
    for (let i = 0; i < rounds; i++) {
      await send({ type: i ? 'retry' : 'download', id: t.id })
      let j
      for (let n = 0; n < 240; n++) {
        await w.waitForTimeout(220)
        j = (await read()).jobs.find((j) => j.id === t.id)
        if (j && !['等待中', '下载中'].includes(j.state)) break
      }
      result.download = {
        state: j?.state,
        reason: j?.reason,
        bytes: j?.bytes,
        format: j?.format,
        actual: j?.actualSource,
        round: i + 1
      }
      if (j?.state !== '已完成') continue
      assert.ok(j.fileName && basename(j.fileName) === j.fileName)
      const file = join(folder, j.fileName)
      assert.equal(statSync(file).size, j.bytes)
      assert.equal(j.bytes, j.total)
      assert.equal(j.actualSource, target)
      assert.ok(!readdirSync(folder).some((n) => n.endsWith('.part')))
      const logs = await trace()
      assert.ok(
        logs.media.some((r) => r.status === 200 && !r.range && (!r.size || r.size === j.bytes)),
        'target API did not supply the download'
      )
      result.decode = fullDecode(file, dir)
      assert.ok(
        !t.duration || Math.abs(result.decode.seconds - t.duration) < Math.max(3, t.duration * 0.02),
        'duration mismatch'
      )
      result.local = await play(true)
      break
    }
    if (!baseline && (!cross || name === 'outage' || name === 'postprobe')) {
      await app.evaluate(() => {
        globalThis.playbackTest = true
      })
      const before = await trace()
      for (let i = 0; i < rounds; i++) {
        result.online = await play()
        if (!result.online.error) break
      }
      if (!result.online.error) {
        const after = await trace()
        assert.ok(
          after.attempts.length > before.attempts.length &&
            after.media
              .slice(before.media.length)
              .some((r) => [200, 206].includes(r.status) && (r.status === 200 || r.size > 16384)),
          'API unused in playback'
        )
      }
    }
    result.trace = await trace()
    if (name === 'postprobe' && !baseline) {
      assert.ok(result.trace.failures.includes('after-probe'), 'no failed post-probe request')
      assert.equal(
        result.trace.failures.filter((x) => x === 'probe').length,
        1,
        'repeated a failed version'
      )
    }
    return result
  } catch (e) {
    result.error = e.name === 'AssertionError' ? e.message.slice(0, 95) : e.name
    result.trace = await app?.evaluate(() => globalThis.log).catch(() => null)
    return result
  } finally {
    await app?.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 })
  }
}
mkdirSync('.scratch/runs', { recursive: true })
const filename = join(
  '.scratch/runs',
  baseline
    ? 'url11-initial.json'
    : (switching ? 'url11-switch-' : 'url11-') + (wanted.join('-') || 'final') + '.json'
)
const records = []
for (const args of cases) {
  const report = await measure(...args)
  records.push(report)
  writeFileSync(filename, JSON.stringify(records, null, 2) + '\n')
  console.log(
    args[0],
    report.download?.state,
    report.download?.bytes,
    report.decode?.seconds,
    report.local?.seconds,
    report.online?.seconds,
    report.error || report.download?.reason || report.online?.error || report.local?.error || '',
    report.trace?.attempts
  )
}
if (records.some((t) => t.error || !t.decode || !t.local?.peak || t.online?.error)) process.exitCode = 1
