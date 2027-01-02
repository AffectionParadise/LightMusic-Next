import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { parseFile } from 'music-metadata'
import { completedDownload } from '../e2e/completed-download.mjs'
import { commonsSignal as sample } from '../fixtures/commons.ts'
import { payloadHash } from '../reference/download-reference.mjs'

// 还原旧版曲库实际保存的身份，不提供直链、权限或离线音频。播放与下载都要重新核对原件。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-commons-live-'))
const folder = join(profile.path, 'downloads')
mkdirSync(folder)
const file = join(profile.path, 'library.json')
const key = sample.id + '_' + sample.hash
const id = 'WM-' + createHash('sha256').update(key).digest('hex')
const { title, artist, duration } = sample
const remote = { id: key, name: title, artist, albumName: '', duration, source: 19, qualityType: 1, fileSize: sample.size }
const track = { id, title, artist, album: '', duration, format: 'WM', video: false, source: 'WM', remote }
writeFileSync(file, JSON.stringify({
  version: 1, folder, data: { [id]: track }, queue: [], current: '',
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [id] }
  ],
  sourceMemory: { music: 'WM' },
  prefs: {
    language: 'zh', defaultSource: 'WM', rememberSources: true, autoResume: false, autoCheckUpdates: false,
    onlineLyrics: false, downloadLyrics: false, embedDownloadCover: false, hotSearch: false, suggest: false,
    autoSwitch: false, autoUpgrade: false, downloadSwitch: false, javaResolvers: false, skipFailed: false,
    mode: 100, output: 'browser', downloadQuality: 'hires', reduce: true
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const w = await app.firstWindow()
  const state = () => w.evaluate(() => window.light.initial())
  await w.locator('aside .nav').first().waitFor()
  const s = await state()
  assert.equal(s.prefs.defaultSource, 'ALL')
  assert.equal(s.sourceMemory.music, undefined)
  assert.equal(s.tracks[id].source, 'WM')
  assert.ok(s.lists.find(list => list.id === 'liked').ids.includes(id))
  // 只记录响应头。中途续读会产生额外的范围请求，最后一次响应不一定包含完整原件。
  await app.evaluate((_, { page, title }) => {
    const request = globalThis.fetch
    globalThis.wmTrace = []
    globalThis.fetch = async (url, init) => {
      const u = new URL(url.url ?? url)
      const info = u.hostname === 'commons.wikimedia.org' && u.searchParams.get('pageids') === page
      const media = u.hostname === 'upload.wikimedia.org' && u.pathname.endsWith('/' + title.replaceAll(' ', '_') + '.flac')
      if (!info && !media) return request(url, init)
      const entry = { kind: info ? 'file' : 'media', request: new Headers(init?.headers).get('range') }
      globalThis.wmTrace.push(entry)
      const start = performance.now()
      try {
        const response = await request(url, init)
        entry.status = response.status
        entry.range = response.headers.get('content-range')
        return response
      } catch (error) {
        entry.error = error.cause?.code ?? error.name
        throw error
      } finally {
        entry.ms = Math.round(performance.now() - start)
      }
    }
  }, { page: sample.id, title })
  await w.evaluate(() => {
    const play = HTMLMediaElement.prototype.play
    // 播放节点可能没有挂到文档，直接订阅真实媒体事件，不修改进度、速率或结束条件。
    HTMLMediaElement.prototype.play = function (...args) {
      if (!window.wmPlay) {
        const p = window.wmPlay = { elapsed: 0, seeks: 0, stalls: 0, events: [] }
        for (const event of ['playing', 'waiting', 'seeking', 'emptied']) {
          this.addEventListener(event, () => {
            p.events.push([event, this.currentTime, Math.round(performance.now())])
          })
        }
        this.addEventListener('playing', () => { p.start ??= performance.now() })
        this.addEventListener('seeking', () => { if (p.start) p.seeks++ })
        this.addEventListener('waiting', () => { if (p.start) p.stalls++ })
        this.addEventListener('ended', () => {
          p.ended = this.ended
          p.position = this.currentTime
          p.elapsed = (performance.now() - p.start) / 1000
          p.rate = this.playbackRate
          p.ranges = Array.from({ length: this.played.length }, (_, i) => [this.played.start(i), this.played.end(i)])
        })
      }
      return play.apply(this, args)
    }
  })
  const trace = async () => {
    const events = await app.evaluate(() => globalThis.wmTrace)
    console.log('维基共享请求', events)
    assert.ok(events.some(e => e.kind === 'file' && e.status === 200))
    assert.ok(events.some(e => e.kind === 'media' && [200, 206].includes(e.status)))
  }
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  await w.locator('[data-track="' + title + '"]').first().dblclick()
  await w.waitForFunction(() => {
    const meter = document.querySelector('#audio-system').dataset
    return +meter.peak > 0 && +meter.clock > 1
  }, null, { timeout: 60000 })
  const playing = await state()
  assert.ok(playing.playing && !playing.error, playing.error || '播放未启动')
  assert.equal(await w.locator('#audio-system').getAttribute('data-session'), String(playing.session))
  assert.equal(playing.queue.find(e => e.key === playing.current)?.id, id)
  assert.equal(playing.actualSource ?? playing.tracks[id].source, 'WM')
  await w.waitForFunction(() => window.wmPlay?.ended, null, { timeout: 30000 })
  const result = await w.evaluate(() => window.wmPlay)
  console.log('旧曲目自然结束', result)
  assert.equal(result.rate, 1)
  assert.equal(result.seeks, 0)
  assert.equal(result.ranges.length, 1)
  assert.ok(result.ranges[0][0] < 0.05 && Math.abs(result.ranges[0][1] - duration) < 0.05)
  assert.ok(Math.abs(result.position - duration) < 0.05 && result.elapsed >= duration - 0.5)
  await trace()
  await app.evaluate(() => { globalThis.wmTrace = [] })
  await w.locator('footer .track-more').click()
  await w.getByRole('menuitem', { name: '下载歌曲', exact: true }).click()
  const job = await completedDownload(w, 90000)
  await w.keyboard.press('Escape')
  console.log('下载任务', job.state, job.actualSource, job.actualQuality, job.bytes)
  await trace()
  assert.equal(job.actualSource, 'WM')
  const path = join(folder, job.fileName)
  const saved = readFileSync(path)
  const { format } = await parseFile(path)
  assert.equal(saved.length, job.bytes)
  assert.equal(format.container, 'FLAC')
  assert.equal(format.sampleRate, sample.hz)
  assert.equal(format.bitsPerSample, sample.bits)
  assert.ok(Math.abs(format.duration - duration) < 0.001)
  // 传输层先验证原件的完整 SHA-1。发布时会写入标签，另对落盘文件比较所有音频帧。
  assert.equal(payloadHash(saved), sample.frames)
  console.log('原件与发布文件', sample.size, saved.length, '字节，音频帧一致', sample.frames)
  await w.locator('aside .nav').filter({ hasText: '下载管理' }).first().click()
  await w.locator('.job').filter({ hasText: title }).first().waitFor()
  if (env.LIGHTMUSIC_SHOTS) await w.screenshot({ path: join(env.LIGHTMUSIC_SHOTS, 'wm-download.png') })
} catch (error) {
  // 同样的等待超时可能发生在文件页、媒体首包、解码启动或桌面交互，分开记录现场。
  const w = app.windows()[0]
  if (w) console.error('失败时播放状态', await w.evaluate(async () => {
    const s = await window.light.initial()
    const { clock, peak, session } = document.querySelector('#audio-system')?.dataset ?? {}
    return { playing: s.playing, error: s.error, session, clock, peak, media: window.wmPlay }
  }).catch(() => '窗口不可读'))
  console.error('失败时请求记录', await app.evaluate(() => globalThis.wmTrace).catch(() => '主进程不可读'))
  throw error
} finally {
  await app.close()
}
const saved = JSON.parse(readFileSync(file, 'utf8'))
assert.equal(saved.data[id].remote.id, key)
assert.equal(saved.data[id].remote.source, 19)
assert.ok(saved.lists.find(list => list.id === 'liked').ids.includes(id))
console.log('PASS 旧曲目完整播放、下载和收藏保留')
