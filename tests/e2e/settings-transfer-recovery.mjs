// The remote control replies are fixtures. Failures, retries, file transfers
// and lyric sidecars run through the real download manager on loopback.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempDisposableSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { systemSound } from '../helpers/local-source-sample.mjs'
import { flacFixture } from '../helpers/flac-fixture.mjs'
import { parseFile } from 'music-metadata'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-transfer-'))
const folder = join(profile.path, 'downloads')
mkdirSync(folder)
const sample = process.argv.includes('--system-sound') ? await systemSound(profile.path) : undefined
const bytes = sample?.sound ?? flacFixture(profile.path, 215)
const data = {}
for (const [index, title] of [
  '不重试',
  '重试一次',
  '禁止换源',
  '同时更换',
  '保留原词',
  '只嵌入原词'
].entries()) {
  const id = 'NC-' + (41 + index)
  data[id] = {
    id,
    source: 'NC',
    remote: { id: String(41 + index) },
    title,
    album: 'Test',
    artist: 'Fixture',
    format: 'NC',
    duration: sample?.duration ?? 5
  }
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    folder,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }],
    prefs: {
      autoCheckUpdates: false,
      autoResume: false,
      hotSearch: false,
      autoSwitch: false,
      autoUpgrade: false,
      downloadSwitch: false,
      javaResolvers: false,
      onlineLyrics: false,
      diskCache: false,
      downloadQuality: 128000,
      downloadAfter: 'none',
      embedLyrics: false,
      lyricLrcCopy: true
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const requests = []
const server = createServer((req, res) => {
  requests.push(req.url)
  if (req.url === '/original' && requests.length === 1) {
    res.writeHead(502)
    res.end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'audio/flac', 'Content-Length': bytes.length })
  res.end(bytes)
})
let app
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  await app.evaluate((_e, origin) => {
    const local = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      const u = new URL(input),
        h = u.hostname,
        p = u.pathname,
        t = globalThis.sample
      if (!t) return new Response(null, { status: 404 })
      const json = Response.json.bind(Response)
      if (h === 'cdn.music.126.net' || h === 'cdn.kuwo.cn')
        return local(origin + (h === 'cdn.kuwo.cn' ? '/other' : '/original'), {
          signal: init?.signal,
          redirect: 'error'
        })
      if (p.includes('song/enhance/player'))
        return json({
          code: 200,
          data: [
            {
              id: t.remote.id,
              code: 200,
              canDownload: 1,
              url: 'https://cdn.music.126.net/test.flac',
              type: 'flac'
            }
          ]
        })
      if (h === 'search.kuwo.cn') {
        globalThis.matches++
        return json({
          abslist: [
            {
              MUSICRID: 'MUSIC_' + (Number(t.remote.id) + 100),
              NAME: t.title,
              ARTIST: t.artist,
              ALBUM: t.album,
              DURATION: t.duration
            }
          ]
        })
      }
      if (h === 'mobi.kuwo.cn')
        return json({
          code: 200,
          data: {
            rid: Number(t.remote.id) + 100,
            duration: t.duration,
            canDownload: 1,
            url: 'https://cdn.kuwo.cn/test.flac'
          }
        })
      if (p.includes('song/lyric')) return json({ code: 200, lrc: { lyric: '[00:01]Original' } })
      if (h === 'mlyric.kuwo.cn') return new Response('[00:02]Replacement')
      return new Response(null, { status: 404 })
    }
  }, 'http://127.0.0.1:' + server.address().port)
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const failures = []
  for (const [i, t] of Object.values(data).entries()) {
    requests.length = 0
    const before = new Set(readdirSync(folder))
    const patch = {
      connectionRetries: i === 1 ? 1 : 0,
      downloadSwitch: i >= 3,
      downloadSwitchAudioOnly: i >= 4,
      downloadLyrics: i === 3 || i === 4,
      embedLyrics: i >= 4
    }
    await app.evaluate((_e, t) => {
      globalThis.sample = t
      globalThis.matches = 0
    }, t)
    await send({ type: 'settings', patch })
    await send({ type: 'download', id: t.id })
    let job
    for (let n = 0; n < 100; n++) {
      await w.waitForTimeout(100)
      job = (await read()).jobs.find((j) => j.id === t.id)
      if (job && ['失败', '已完成'].includes(job.state)) break
    }
    const matches = await app.evaluate(() => globalThis.matches)
    const added = readdirSync(folder).filter((f) => !before.has(f))
    const lyric = added.find((f) => f.endsWith('.lrc')),
      media = added.find((f) => f.endsWith('.flac'))
    const text = lyric ? readFileSync(join(folder, lyric), 'utf8') : ''
    const tags = media ? await parseFile(join(folder, media), { duration: true }) : undefined
    const duration = tags?.format.duration ?? 0
    const embedded = JSON.stringify(
      tags?.native.vorbis?.filter((row) => row.id.toUpperCase().includes('LYRIC')) || []
    )
    console.log(t.title, job?.state, requests, matches, duration?.toFixed(2), text.slice(0, 32))
    try {
      assert.equal(job?.state, i === 0 || i === 2 ? '失败' : '已完成')
      assert.deepEqual(
        requests,
        i === 1 ? ['/original', '/original'] : i >= 3 ? ['/original', '/other'] : ['/original']
      )
      assert.equal(matches > 0, i >= 3)
      if (i === 1 || i >= 3) {
        assert.ok(Math.abs(duration - t.duration) < 0.15)
        sample?.verify(join(folder, media), false)
        assert.equal(Boolean(lyric), patch.downloadLyrics)
        assert.equal(embedded.includes('Original'), patch.embedLyrics)
        assert.ok(!embedded.includes('Replacement'))
        console.log('verified embedded / sidecar', patch.embedLyrics, patch.downloadLyrics)
      } else assert.equal(added.length, 0)
      if (patch.downloadLyrics) {
        assert.ok(text.includes(i === 4 ? 'Original' : 'Replacement'))
        assert.ok(!text.includes(i === 4 ? 'Replacement' : 'Original'))
      }
    } catch (e) {
      failures.push([i, e.message])
    }
  }
  assert.deepEqual(failures, [])
  await app.close()
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const restored = await app.firstWindow()
  await restored.locator('main').waitFor()
  const { prefs } = await restored.evaluate(() => window.light.initial())
  assert.equal(prefs.connectionRetries, 0)
  assert.equal(prefs.downloadSwitch, true)
  assert.equal(prefs.downloadSwitchAudioOnly, true)
  assert.equal(prefs.javaResolvers, false)
  assert.equal(prefs.embedLyrics, true)
  assert.equal(prefs.downloadLyrics, false)
  console.log('PASS independent retry and source preferences after restart')
} finally {
  await app?.close()
  server.close()
  server.closeAllConnections()
}
