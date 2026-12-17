// Run after building. Simulate outages only on the old URL endpoints. The
// backup APIs, CDN requests, player, matching and source chooser are real.
import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const samples = [
  ['NC', '1445583737', '城南花已开（钢琴版）', 'Killed by Moy', 167.955],
  ['KG', '25B79D5F55FEE8C497036854AB739AA6', '城南花已开 (钢琴版)', '嗼念倾', 167],
  ['QQ', '0016hfoy28wyTn', '城南花已开', '三亩地', 271],
  ['KW', '1496071', 'Baptism', 'Paul Cardall', 220],
  ['FS', 'yc_2392440', '轻音乐', '蓝颜木木', 0],
  ['QI', 'T10056628883', '星河小夜曲', '', 338],
  ['NC', '468176711', '城南花已开', '三亩地', 271.016]
]
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
let songs
try {
  const { remoteTrack } = await dev.ssrLoadModule('/src/services/media/remote.ts')
  songs = samples.map(
    ([s, id, name, artist, duration]) => remoteTrack(s, id, name, artist, '', duration)[0]
  )
  songs.at(-1).remote.fee = 8
} finally {
  await dev.close()
}
const profile = mkdtempSync(join(tmpdir(), 'LightMusic-url-test-'))
let app
try {
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      data: Object.fromEntries(songs.map((t) => [t.id, t])),
      lists: [
        { id: 'local', kind: 'local', title: 'Local', ids: [] },
        { id: 'liked', kind: 'collection', title: 'Saved', ids: songs.map((t) => t.id) }
      ]
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      downloadSwitch: false,
      skipFailed: false,
      preload: false,
      connectionRetries: 0,
      playQuality: 128000,
      preferLossless: false,
      mediaTimeout: 15,
      javaResolvers: true
    }
  })
  await app.evaluate(() => {
    const original = globalThis.fetch
    globalThis.testApis = []
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      const { hostname: host, pathname: path } = url
      // Isolate the automatic switch to the real Kuwo catalogue. The incoming
      // track has a different NetEase ID from the earlier piano version.
      if (
        globalThis.testAuto &&
        host !== 'search.kuwo.cn' &&
        !host.endsWith('.kuwo.cn') &&
        !['musicapi.haitangw.net', 'music.nxinxz.com'].includes(host)
      )
        return new Response(null, { status: 503 })
      const qqMedia =
        host === 'u.y.qq.com' && /vkey.GetVkeyServer|music.pf_song_detail_svr/.test(String(init?.body))
      if (
        [
          'ncm.kangqiovo.com',
          'dm.jfjt.cc',
          'music.znnu.com',
          'api.vkeys.cn',
          'api.chksz.com',
          'mobi.kuwo.cn',
          'service.5sing.kugou.com'
        ].includes(host) ||
        qqMedia ||
        path === '/v5/url' ||
        path === '/app/i/getSongInfo.php' ||
        (path === '/eapi/song/enhance/player/url/v1' && !globalThis.testOriginal)
      ) {
        return new Response(null, { status: 503 })
      }
      const response = await original(input, init)
      if (
        [
          'musicapi.haitangw.net',
          'api.xunhuisi.store',
          'mobileapi.5sing.kugou.com',
          'api.bileizhen.top',
          'metings.qjqq.cn',
          'api.qijieya.cn',
          'metingapi.nanorocky.top',
          'api.byfuns.top',
          'music.nxinxz.com'
        ].includes(host) ||
        path === '/i/v2/' ||
        path === '/v1/song/tracklink'
      ) {
        globalThis.testApis.push(host + ' ' + response.status)
      }
      return response
    }
  })
  const reset = async (original = false) =>
    app.evaluate((_, flag) => {
      globalThis.testOriginal = flag
      globalThis.testApis = []
    }, original)
  const checks = async (song, actual, session) => {
    let prev = 0
    for (let i = 0; i < 64; i++) {
      await w.waitForTimeout(300)
      const s = await w.evaluate(async () => {
        const state = await window.light.initial()
        const d = document.querySelector('#audio-system').dataset
        return {
          id: state.queue.find((q) => q.key === state.current)?.id,
          session: state.session,
          playing: state.playing,
          error: state.error,
          actual: state.actualSource,
          quality: state.actualQuality,
          meter: Number(d.session),
          peak: Number(d.peak),
          clock: Number(d.clock)
        }
      })
      if (s.session === session) continue
      if (s.error && !s.playing) throw Error('playback failed')
      if (s.meter !== s.session) continue
      if (
        s.id === song.id &&
        s.actual === actual &&
        s.playing &&
        !s.error &&
        s.peak > 0 &&
        s.clock >= 2 &&
        prev > 0 &&
        s.clock > prev
      ) {
        return { clock: s.clock, peak: s.peak, quality: s.quality }
      }
      prev = s.clock
    }
    throw Error('no decoded audio')
  }
  let failed = 0
  for (const [index, t] of songs.entries()) {
    const switching = index === songs.length - 1
    const tag = switching ? 'manual NC → QQ' : t.source
    if (process.argv.length > 2 && !process.argv.includes(switching ? 'switch' : tag)) continue
    try {
      await reset(switching)
      const before = await read()
      assert.ok(!(await send({ type: 'play', ids: [t.id] })))
      let result = await checks(t, undefined, before.session)
      if (switching) {
        const { session } = await read()
        const choices = await w.evaluate((session) => window.light.findSources(session, 'verify'), session)
        const target = choices.find(
          (x) => x.source === 'QQ' && x.title === t.title && x.artist === t.artist
        )
        assert.ok(target, 'no matching QQ version')
        await reset()
        assert.ok(
          !(await send({ type: 'switchSource', session, id: target.id, token: 'verify' })),
          'source switch failed'
        )
        result = await checks(t, 'QQ', session)
      }
      const apis = await app.evaluate(() => globalThis.testApis)
      assert.ok(apis.length, 'backup was not reached')
      console.log(tag, apis, JSON.stringify(result))
    } catch (e) {
      failed++
      console.log(tag, e.message, await app.evaluate(() => globalThis.testApis))
    }
    if ((await read()).playing) await send({ type: 'toggle' })
  }
  if (process.argv.length === 2 || process.argv.includes('auto')) {
    await send({ type: 'settings', patch: { autoSwitch: true } })
    await reset()
    await app.evaluate(() => {
      globalThis.testAuto = true
    })
    const song = songs.at(-1)
    const before = await read()
    assert.ok(!(await send({ type: 'play', ids: [song.id] })))
    const result = await checks(song, 'KW', before.session)
    const apis = await app.evaluate(() => globalThis.testApis)
    assert.ok(apis.some((v) => v.startsWith('musicapi.haitangw.net') || v.startsWith('music.nxinxz.com')))
    console.log('automatic NC → KW', apis, JSON.stringify(result))
  }
  assert.equal(failed, 0, 'failed live checks')
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 })
}
