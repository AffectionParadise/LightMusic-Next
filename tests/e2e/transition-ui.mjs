// Use a private profile and two synthetic recordings. Observe the actual
// signal after the app's mixer and volume controls, before the muted sink.
import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'lightmusic-audio-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const duration = 5,
  rate = 48000
function tone(id, frequency) {
  const path = join(dir, id + '.wav')
  const data = Buffer.alloc(rate * 2 * duration + 44)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  for (let i = 0; i < rate * duration; i++)
    data.writeInt16LE(Math.round(10000 * Math.sin((i * 2 * Math.PI * frequency) / rate)), 44 + i * 2)
  writeFileSync(path, data)
  return {
    id,
    path,
    filename: id + '.wav',
    title: 'Test ' + frequency,
    artist: 'Test',
    album: 'Tones',
    format: 'WAV',
    duration,
    qualityChecked: true
  }
}
const online = process.argv.includes('--live')
const tracks = ids.map((id, i) => tone(id, 440 * (i + 1)))
tracks.push({
  id: 'network-test',
  source: 'NC',
  remote: { id: 13 },
  artist: 'Test',
  album: '',
  duration: 5,
  format: 'NC',
  title: 'Fixture'
})
if (online)
  tracks[0] = {
    id: ids[0],
    title: '487',
    artist: '李志',
    album: '',
    source: 'LZ',
    format: 'LZ',
    duration: 100,
    remote: { id: 487 }
  }
writeFileSync(
  join(dir, ids[0] + '.lrc'),
  '[00:00]明日は晴れる\n[00:01]今天天气很好\n[00:02]Hello world\n[00:03]ありがとう\n[00:04]한글\n[00:04.10]東京\n[00:04.20]我喜欢你\n[00:04.30]青い空\n[00:04.40]明日'
)
writeFileSync(join(dir, ids[0] + '.roma.lrc'), '[00:00]supplied')
writeFileSync(join(dir, ids[1] + '.lrc'), '[00:00]第二首\n[00:01]我的故乡\n[00:02]東京\n[00:03]我想你')
const queue = ids.map((id, i) => ({ key: 'entry-' + i, id }))
const file = join(dir, 'library.json')
writeFileSync(
  file,
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    queue,
    current: queue[0].key,
    time: 0.55,
    prefs: { mode: 102, romaji: true, autoResume: false, reduce: true, hotSearch: false, suggest: false }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(() => window.light.initial())
  const wait = async (fn) => {
    const until = Date.now() + 15000
    while (Date.now() < until) {
      if (await w.evaluate(fn)) return
      await w.waitForTimeout(55)
    }
    const s = await state()
    throw Error(
      'Timeout ' +
        JSON.stringify({
          key: s.current,
          playing: s.playing,
          loading: s.loadingLyrics,
          history: s.history.length,
          lines: s.lines.length,
          time: s.time,
          transition: s.transitionFrom,
          error: s.error
        })
    )
  }
  await wait(async () => (await window.light.initial()).lines.length > 0)
  const startup = await state()
  assert.equal(startup.playing, false)
  assert.ok(Math.abs(startup.time - 0.55) < 0.05)
  console.log('paused startup', {
    deferred: startup.deferred,
    format: startup.lyricFormat,
    lines: startup.lines.length
  })
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  await w.locator('.lyric-scroll .line-body').filter({ hasText: startup.lines[0].text }).first().waitFor()
  if (online) {
    assert.equal(startup.deferred, false)
    assert.equal(startup.lyricFormat, 'json')
    await wait(() => document.querySelector('#audio-system').dataset.engine === 'media')
    const ready = await state()
    assert.equal(ready.playing, false)
    assert.equal(ready.session, startup.session)
    assert.ok(Math.abs(ready.time - 0.55) < 0.05)
  } else {
    await wait(async () => (await window.light.initial()).lines.find((l) => l.text === 'ありがとう')?.roman)
    const lines = (await state()).lines
    assert.equal(lines[0].roman, 'supplied')
    assert.match(lines[3].roman, /^a ri ga to [uo]$/)
    assert.match(lines[5].roman, /^to [uo] kyo [uo]$/i)
    assert.equal(lines[6].roman, undefined)
    assert.ok(lines[8].roman && !/明日/.test(lines[8].roman))
    for (const i of [0, 3, 5]) {
      await w
        .locator('.lyric-scroll [data-track="roman"]')
        .filter({ hasText: lines[i].roman })
        .first()
        .waitFor()
    }
    assert.equal((await state()).playing, false)
    assert.ok(!lines[1].roman && !lines[2].roman && !lines[4].roman)
    console.log(
      'mixed lyrics',
      lines.map((l) => l.roman || '-')
    )
    const edit = {
      type: 'saveReadings',
      track: ids[0],
      mode: 'auto',
      corrections: '明日 = asu\n明日は晴れる = ignored',
      dictionary: '東京 = tokyo'
    }
    assert.equal(await send(edit), '')
    await wait(async () => (await window.light.initial()).lines[5]?.roman === 'tokyo')
    const fixed = (await state()).lines
    assert.equal(fixed[8].roman, 'asu')
    assert.equal(fixed[0].roman, 'supplied')
    const dictionaryPath = join(dir, 'dictionary.txt')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, dictionaryPath)
    await send({ type: 'exportReadings', dictionary: '東京 = to o kyo o' })
    assert.equal(readFileSync(dictionaryPath, 'utf8'), '東京 = to o kyo o')
    assert.equal(JSON.parse(await send({ type: 'importReadings' })).dictionary, '東京 = to o kyo o')
    assert.equal((await state()).readingDictionary, '東京 = tokyo')
    writeFileSync(dictionaryPath, 'invalid')
    assert.ok(!(await send({ type: 'importReadings' })).startsWith('{'))
    assert.equal(fixed[6].roman, undefined)
    assert.ok(await send({ ...edit, track: ids[1] }))
    await send({ ...edit, mode: 'provided' })
    const supplied = (await state()).lines
    assert.equal(supplied[0].roman, 'supplied')
    assert.equal(supplied.filter((l) => l.roman).length, 1)
    await send(edit)
    console.log('pure kanji, mixed-language exclusions, supplied readings and local overrides passed')
    await w.addInitScript(() => {
      window.framesAudio = []
      const original = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest instanceof AudioDestinationNode && this instanceof GainNode) {
          const context = this.context
          const probe = context.createScriptProcessor(512, 1, 1)
          window.testProbe = probe
          probe.onaudioprocess = (e) => {
            const samples = e.inputBuffer.getChannelData(0)
            function energy(hz) {
              let a = 0,
                b = 0
              for (let j = 0; j < samples.length; j++) {
                const r = (2 * Math.PI * j * hz) / context.sampleRate
                a += samples[j] * Math.sin(r)
                b += samples[j] * Math.cos(r)
              }
              return Math.hypot(a, b) / samples.length
            }
            window.framesAudio.push([e.playbackTime, energy(440), energy(880)])
          }
          original.call(this, probe)
          original.call(probe, dest)
        }
        return original.call(this, dest, ...args)
      }
    })
    await w.reload()
    await w.waitForSelector('main')
    for (const transition of ['crossfade', 'gapless']) {
      await send({
        type: 'settings',
        patch: {
          transition,
          crossfadeSeconds: 1,
          preload: false,
          fade: 0,
          romaji: false,
          volume: 0.65,
          mode: 102
        }
      })
      await send({ type: 'play', ids, index: 0 })
      // Discard device latency and blocks from the preceding test before measuring.
      await wait(async () => (await window.light.initial()).time > 0.55)
      await w.evaluate(() => {
        window.framesAudio = []
      })
      await wait(async () => {
        const s = await window.light.initial()
        return s.current === s.queue[1].key && s.time > 1.25 && s.lines[0]?.text === '第二首'
      })
      const s = await state()
      console.log('at commit', s.session, s.transitionFrom, s.current, s.time, s.history.length)
      assert.equal(s.history[0], ids[1])
      assert.equal(s.transitionFrom, s.session - 1)
      const frames = await w.evaluate(() => window.framesAudio)
      const maxA = Math.max(...frames.map((t) => t[1])),
        maxB = Math.max(...frames.map((t) => t[2]))
      assert.ok(maxA > 0.01 && maxB > 0.01)
      const a = frames.findLastIndex((t) => t[1] > maxA * 0.15)
      const b = frames.findIndex((t) => t[2] > maxB * 0.15)
      const both = frames.filter((t) => t[1] > maxA * 0.15 && t[2] > maxB * 0.15)
      const delta = frames[b][0] - frames[a][0]
      const silent = frames
        .slice(Math.max(0, Math.min(a, b) - 12), Math.max(a, b) + 12)
        .filter((t) => t[1] < maxA * 0.02 && t[2] < maxB * 0.02).length
      console.log('silent blocks near the boundary', silent)
      console.log(transition, {
        mixedBlocks: both.length,
        secondStartMinusFirstEndMs: Math.round(1000 * delta),
        frames: frames.length
      })
      assert.ok(silent <= 1)
      if (transition === 'crossfade') assert.ok(both.length > 45 && delta < -0.6 && delta > -1.2)
      else assert.ok(Math.abs(delta) < 0.065)
      await send({ type: 'toggle' })
    }
    await send({
      type: 'settings',
      patch: {
        transition: 'crossfade',
        crossfadeSeconds: 2,
        pageSize: 15,
        commentPageSize: 20,
        bufferMiB: 8,
        bufferSeconds: 3
      }
    })
    await send({ type: 'play', ids, index: 0 })
    await wait(async () => (await window.light.initial()).time > 0.5)
    await send({ type: 'settings', patch: { mode: 100 } })
    await send({ type: 'seek', time: 4.6, session: (await state()).session })
    await wait(async () => !(await window.light.initial()).playing)
    assert.equal((await state()).current, queue[0].key)
    console.log('cancelled prepared next after changing play mode')
    await send({ type: 'settings', patch: { fadeStop: true, mode: 102 } })
    await send({ type: 'play', ids, index: 0 })
    await wait(async () => (await window.light.initial()).time > 0.4)
    await w.evaluate(() => {
      window.framesAudio = []
    })
    await send({ type: 'stop' })
    await w.waitForTimeout(150)
    const stopped = await state()
    assert.equal(stopped.current, '')
    assert.equal(stopped.queue.length, 2)
    assert.equal(stopped.playing, false)
    const levels = await w.evaluate(() => window.framesAudio.map((f) => f[1]))
    const peak = Math.max(...levels)
    const falling = levels.filter((level) => level > peak * 0.1 && level < peak * 0.9)
    console.log('fade stop intermediate blocks', falling.length)
    assert.ok(falling.length > 6)
    await send({ type: 'settings', patch: { romaji: true, fadeStop: false } })
    await send({ type: 'play', ids, index: 1 })
    await wait(async () => (await window.light.initial()).lines[0]?.text === '第二首')
    const chinese = await state()
    assert.equal(chinese.lines.length, 4)
    assert.ok(chinese.lines.every((l) => !l.roman))
    assert.equal(chinese.songReadings, undefined)
    assert.equal(chinese.readingDictionary, '東京 = tokyo')
    await send({ type: 'stop' })
    console.log('Chinese track ignored Japanese dictionary and previous track overrides')

    await app.evaluate(() => {
      globalThis.audioRequests = 0
      globalThis.fetch = async (input) => {
        const url = String(input)
        if (url.includes('player/url'))
          return Response.json({
            data: [
              { code: 200, type: 'mp3', url: 'https://cdn.music.126.net/test.mp3', freeTrialInfo: null }
            ]
          })
        if (url.endsWith('/test.mp3')) {
          globalThis.audioRequests++
          const b = Buffer.alloc(1048576, 79)
          b.write('ID3')
          return new Response(b, {
            headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(b.length) }
          })
        }
        return new Response(null, { status: 404 })
      }
    })
    await send({ type: 'settings', patch: { diskCache: true } })
    const requestAudio = (range) =>
      w.evaluate(async (range) => {
        const response = await fetch('light://media/network-test', {
          headers: range ? { Range: range } : {},
          cache: 'no-store'
        })
        return [response.status, (await response.arrayBuffer()).byteLength]
      }, range)
    assert.deepEqual(await requestAudio(''), [200, 1048576])
    assert.deepEqual(await requestAudio('bytes=2048-4095'), [206, 2048])
    assert.equal(await app.evaluate(() => globalThis.audioRequests), 1)
    const stats = JSON.parse(await send({ type: 'streamMetrics' }))
    console.log('read-ahead metrics', stats)
    assert.ok(stats.hits >= 1 && stats.budget > 0)
    assert.equal(JSON.parse(await send({ type: 'cacheUsage' })).streams, 1048576)
    await send({ type: 'settings', patch: { diskCache: false } })
    assert.equal(JSON.parse(await send({ type: 'cacheUsage' })).streams, 0)
    await requestAudio('')
    assert.equal(await app.evaluate(() => globalThis.audioRequests), 2)
    assert.equal((await state()).prefs.memoryReplay, true)
    assert.deepEqual(await requestAudio('bytes=2048-4095'), [206, 2048])
    assert.equal(await app.evaluate(() => globalThis.audioRequests), 2)
    assert.equal(JSON.parse(await send({ type: 'storageReport' })).replayBytes, 1048576)
    assert.equal(JSON.parse(await send({ type: 'cacheUsage' })).streams, 0)
    await send({ type: 'settings', patch: { memoryReplay: false } })
    assert.equal(JSON.parse(await send({ type: 'storageReport' })).replayBytes, 0)
    await requestAudio('')
    assert.equal(await app.evaluate(() => globalThis.audioRequests), 3)
    console.log('protocol replay served by disk and memory, disabling both requests fresh audio')
    await send({ type: 'settings', patch: { diskCache: true, streamCacheLimit: 2 } })
    await requestAudio('')
    assert.equal(JSON.parse(await send({ type: 'cacheUsage' })).streams, 1048576)
    await send({ type: 'settings', patch: { streamCacheLimit: 0 } })
    assert.equal(JSON.parse(await send({ type: 'cacheUsage' })).streams, 0)
    await send({ type: 'settings', patch: { diskCache: false, streamCacheLimit: -1 } })
    await app.evaluate(({ ipcMain, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
      win.setContentSize(960, 565)
      const songs = (page) =>
        page === 1
          ? Array.from({ length: 37 }, (_, i) => ({
              id: 's-' + i,
              title: '分页歌曲' + i,
              plays: 34567,
              artist: '测试',
              album: '',
              duration: 132,
              source: 'NC',
              resourceId: String(i + 1),
              format: 'NC'
            }))
          : []
      const catalogue = (kind, term, page) => {
        if (kind === 'comments') {
          const second = page === 2 && term.endsWith('.cursor1')
          const n = page === 1 ? 25 : second ? 13 : 0
          return {
            items: [],
            songs: [],
            more: page === 1,
            cursor: page === 1 ? 'cursor1' : undefined,
            threads: Array.from({ length: n }, (_, index) => {
              const i = index + (second ? 25 : 0)
              return { id: String(i), author: '用户' + i, text: '测试评论' + i, replies: [] }
            })
          }
        }
        return {
          items:
            page === 1
              ? Array.from({ length: 36 }, (_, i) => ({
                  id: String(i + 1),
                  name: '歌手' + i,
                  plays: i ? 0 : 123456789,
                  source: 'NC',
                  kind: 'artist',
                  by: '测试'
                }))
              : [],
          songs: [],
          more: false
        }
      }
      // Interactive song and artist searches use lookup. Comment cursors still use discover.
      ipcMain.removeHandler('lookup')
      ipcMain.handle('lookup', (_event, _id, { kind, term, page, source }) => ({
        ...(kind === 'music' ? { items: [], songs: songs(page) } : catalogue(kind, term, page)),
        responded: 1,
        ended: [source],
        failed: [],
        issues: {},
        more: false
      }))
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', (_event, kind, term, page) => catalogue(kind, term, page))
    })
    await send({
      type: 'settings',
      patch: { pageSize: 15, commentPageSize: 10, hotSearch: false, suggest: false }
    })
    await w.getByRole('button', { name: '搜索', exact: true }).first().click()
    await w.locator('.station').first().selectOption('NC')
    const input = w.locator('.search-field input')
    await input.fill('分页')
    await input.press('Enter')
    const scroll = w.locator('.search-page .scroll:has(.track.item)')
    await scroll.waitFor()
    assert.equal(await scroll.locator('.play-count').first().textContent(), '3.5万')
    const bottom = (el) => {
      el.scrollTop = el.scrollHeight
    }
    const height = () => scroll.evaluate((el) => el.firstElementChild.style.height)
    assert.equal(await height(), '960px')
    await scroll.evaluate(bottom)
    await w.waitForFunction(
      () =>
        document.querySelector('.search-page .scroll:has(.track.item)').firstElementChild.style.height ===
        '1920px'
    )
    await scroll.evaluate(bottom)
    await w.waitForFunction(
      () =>
        document.querySelector('.search-page .scroll:has(.track.item)').firstElementChild.style.height ===
        '2368px'
    )
    await scroll.evaluate((el) => {
      el.scrollTop = 0
    })
    await w.locator('[data-track="分页歌曲0"]').click({ button: 'right' })
    await w.getByRole('menuitem', { name: '歌曲评论' }).click()
    const body = w.locator('.comment-panel .body')
    for (const count of [10, 20, 30, 38]) {
      await w.waitForFunction((n) => document.querySelectorAll('.comment-row').length === n, count)
      if (count < 38) await body.evaluate(bottom)
    }
    const names = await body.locator('.comment-meta strong').allTextContents()
    assert.deepEqual(
      names,
      Array.from({ length: 38 }, (_, i) => '用户' + i)
    )
    console.log('search 15/30/37, comments 10/20/30/38 in original order across a cursor boundary')
    await w.keyboard.press('Escape')
    await send({ type: 'settings', patch: { commentPageSize: 20 } })
    await w.getByLabel('搜索类型').selectOption('artist')
    await input.fill('歌手')
    await input.press('Enter')
    await w.waitForFunction(() => document.querySelectorAll('.tile').length === 15)
    await w
      .locator('.lazy-tail')
      .last()
      .evaluate((el) => el.click())
    await w.waitForFunction(() => document.querySelectorAll('.tile').length === 30)
    const counts = w.locator('.tile .play-count')
    assert.equal(await counts.first().textContent(), '1.2亿')
    assert.equal(await counts.nth(1).textContent(), '0')
    assert.equal(await counts.first().getAttribute('data-tip'), '123,456,789 次播放')
    await send({ type: 'settings', patch: { language: 'en' } })
    await w.waitForFunction(() => document.querySelector('.tile .play-count')?.textContent === '123.5M')
    console.log('entity grid 15/30, bilingual plays and dictionary round trip')
  }
} finally {
  await app.close()
}
if (!online) {
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(saved.readingDictionary, '東京 = tokyo')
  assert.equal(saved.readings[ids[0]].mode, 'auto')
  assert.ok(!saved.readings[ids[1]])
  const prefs = saved.prefs
  assert.equal(prefs.bufferMiB, 8)
  assert.equal(prefs.bufferSeconds, 3)
  assert.equal(prefs.crossfadeSeconds, 2)
  assert.equal(prefs.commentPageSize, 20)
  assert.equal(prefs.pageSize, 15)
}
