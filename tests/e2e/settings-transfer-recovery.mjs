// The remote control replies are fixtures. Failures, retries, file transfers
// and lyric sidecars run through the real download manager. --public-sample
// fetches a fresh licensed WAV on each successful bridge request.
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
const online = process.argv.includes('--public-sample')
const windows = process.argv.includes('--system-sound')
assert.ok(!online || !windows, 'select only one WAV source')
const sample = online || windows ? await systemSound(profile.path, online) : undefined
const bytes = sample?.sound ?? flacFixture(profile.path, 215)
const data = {}
for (const [index, title] of [
  '不重试',
  '重试一次',
  '禁止换源',
  '同时更换',
  '保留原词',
  '只嵌入原词',
  ...(online ? ['同名跳过'] : [])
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
      language: 'zh',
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
const server = createServer(async (req, res) => {
  requests.push(req.url)
  if (req.url === '/original' && requests.length === 1) {
    res.writeHead(502)
    res.end()
    return
  }
  try {
    const audio = online ? await sample.transfer(false) : bytes
    res.writeHead(200, { 'Content-Type': 'audio/flac', 'Content-Length': audio.length })
    res.end(audio)
  } catch (error) {
    console.error('public sample', error.name, error.cause?.code)
    res.writeHead(502)
    res.end()
  }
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
      if (p.includes('song/lyric') && t.timed)
        return json({
          code: 200,
          yrc: { lyric: '[1000,500](1000,500,0)Marker' },
          ytlrc: { lyric: '[00:01]Translation' },
          yromalrc: { lyric: '[00:01]Roman' }
        })
      if (p.includes('song/lyric')) return json({ code: 200, lrc: { lyric: '[00:01]Original' } })
      if (h === 'mlyric.kuwo.cn') return new Response('[00:02]Replacement')
      return new Response(null, { status: 404 })
    }
  }, 'http://127.0.0.1:' + server.address().port)
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const pattern = '{title} · {artist} [{id}]'
  const row = (key) => w.locator('[data-pref="' + key + '"]:visible').first()
  const click = (name, scope = w) => scope.getByRole('button', { name, exact: true }).first().click()
  if (online) {
    await click('设置')
    await w.locator('.pref-grid nav [data-page="downloads"]').click()
    await click('自定义', row('customTemplate'))
    const input = row('downloadPattern').locator('input')
    await input.fill(pattern)
    await input.press('Enter')
    await click('标题在前', row('customTemplate'))
    assert.equal((await read()).prefs.downloadPattern, '{title} - {artist}')
    await click('自定义', row('customTemplate'))
    assert.equal((await read()).prefs.downloadPattern, pattern)
    await click('跳过', row('duplicate'))
    await click('自动改名', row('duplicate'))
  }
  const failures = []
  for (const [i, t] of Object.values(data).entries()) {
    requests.length = 0
    const stem = t.title + ' · ' + t.artist + ' [' + t.remote.id + ']'
    const conflict = online && i >= 3
    const original = join(folder, stem + (i === 4 ? '.lrc' : '.flac'))
    if (conflict) writeFileSync(original, 'original file', { flag: 'wx' })
    if (i === 5 && online) await click('询问', row('duplicate'))
    if (i === 6) await click('跳过', row('duplicate'))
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
    if (i === 5 && online) await click('自动改名', w.getByRole('dialog'))
    let job
    for (let n = 0; n < 100; n++) {
      await w.waitForTimeout(100)
      job = (await read()).jobs.find((j) => j.id === t.id)
      if (job && ['失败', '已完成', '已跳过'].includes(job.state)) break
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
      assert.equal(job?.state, i === 0 || i === 2 ? '失败' : i === 6 ? '已跳过' : '已完成')
      assert.deepEqual(
        requests,
        i === 1 ? ['/original', '/original'] : i >= 3 ? ['/original', '/other'] : ['/original']
      )
      assert.equal(matches > 0, i >= 3)
      if (conflict) assert.equal(readFileSync(original, 'utf8'), 'original file')
      if (i === 1 || (i >= 3 && i < 6)) {
        if (online) {
          const target = stem + (conflict ? ' (1)' : '')
          assert.equal(media, target + '.flac')
          if (lyric) assert.equal(lyric, target + '.lrc')
          console.log('verified file', media)
        }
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
  if (online) {
    // Synthetic markers only. Verify actual files produced by Download lyrics.
    const toggle = async (key, checked) => {
      const box = row(key).locator('input')
      if ((await box.isChecked()) !== checked) await box.click()
      await w.waitForFunction(
        ([key, value]) => window.light.initial().then((s) => s.prefs[key] === value),
        [key, checked]
      )
      assert.equal(await box.isChecked(), checked)
    }
    const count = requests.length
    for (const [key, native, copy, tracks] of [
      ['NC-41', true, false, false],
      ['NC-42', true, true, false],
      ['NC-43', true, true, true],
      ['NC-46', false, false, true]
    ]) {
      const t = data[key]
      await toggle('verbatimTimeline', native)
      if (native) await toggle('lyricLrcCopy', copy)
      else await row('lyricLrcCopy').waitFor({ state: 'hidden' })
      await toggle('downloadLyricTracks', tracks)
      const before = new Set(readdirSync(folder))
      await app.evaluate((_e, t) => {
        globalThis.sample = { ...t, timed: true }
      }, t)
      await send({ type: 'downloadLyric', id: key })
      await w.waitForFunction(
        (id) =>
          window.light
            .initial()
            .then((s) => s.jobs.some((j) => j.id === 'lyric-' + id && j.state === '已完成')),
        key,
        { timeout: 10000 }
      )
      const stem = t.title + ' · ' + t.artist + ' [' + t.remote.id + ']'
      const files = readdirSync(folder)
        .filter((f) => !before.has(f))
        .sort()
      const expected = [
        ...(native ? ['.yrc'] : []),
        ...(!native || copy ? ['.lrc'] : []),
        ...(tracks ? ['.trans.lrc', '.roma.lrc'] : [])
      ]
      console.log(
        'lyric files',
        key,
        files.map((f) => f.slice(stem.length))
      )
      assert.deepEqual(files, expected.map((ext) => stem + ext).sort())
      const text = (ext) => readFileSync(join(folder, stem + ext), 'utf8')
      if (native) assert.match(text('.yrc'), /\(1000,500,0\)Marker/)
      if (!native || copy) {
        assert.match(text('.lrc'), /\[00:01[^\]]*\]Marker/)
        assert.doesNotMatch(text('.lrc'), /1000,500|<\d+,\d+>/)
      }
      if (tracks) {
        assert.match(text('.trans.lrc'), /Translation/)
        assert.match(text('.roma.lrc'), /Roman/)
      }
    }
    assert.equal(requests.length, count)
  }
  await app.close()
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const restored = await app.firstWindow()
  await restored.locator('main').waitFor()
  const { prefs } = await restored.evaluate(() => window.light.initial())
  if (online) {
    assert.equal(prefs.customTemplate, pattern)
    assert.equal(prefs.downloadPattern, pattern)
    assert.equal(prefs.duplicate, 'skip')
    assert.equal(prefs.downloadLyricTracks, true)
    assert.equal(prefs.verbatimTimeline, false)
    assert.equal(prefs.lyricLrcCopy, true)
    console.log('PASS custom naming and all conflict policies, retained after restart')
  }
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
