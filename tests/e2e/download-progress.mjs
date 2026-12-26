// Local zero-filled streams only. No media or network connection is required.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { _electron as electron } from 'playwright'

const seconds = Number(process.argv[2] ?? 60)
const legacy = process.argv.includes('--legacy')
assert.ok(Number.isInteger(seconds) && seconds >= 3 && seconds <= 120)
const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-meter-'))
const file = join(temp.path, 'library.json')
const env = { ...process.env, LIGHTMUSIC_PROFILE: temp.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  writeFileSync(file, JSON.stringify({
    version: 1, folder: temp.path, data: {}, jobs: [],
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }],
    prefs: { javaResolvers: false, autoSwitch: false, downloadSwitch: false, mediaTimeout: 60,
      concurrency: 2, onlineLyrics: false, downloadLyrics: false, hotSearch: false, suggest: false,
      autoCheckUpdates: false, downloadReserve: 0 }
  }))
  app = await electron.launch({ args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'], env })
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await app.evaluate(() => {
    const streams = []
    globalThis.endTestStreams = () => streams.splice(0).forEach(fn => fn())
    globalThis.fetch = async input => {
      const { hostname, pathname } = new URL(input)
      if (hostname === 'songsearch.kugou.com')
        return Response.json({ data: { lists: [1, 2, 3].map(n => ({
          ID: 120 + n, SongName: '离线样本' + n, SingerName: '本地测试', Duration: 240,
          FileHash: String(n).repeat(32)
        })) } })
      if (hostname === 'gateway.kugou.com' && pathname === '/v5/url')
        return Response.json({ status: 1, bitRate: 320, timeLength: 240, url: 'https://demo.kugou.com/a.mp3' })
      if (hostname !== 'demo.kugou.com') throw Error('offline fixture')
      const length = 8388608
      let tick
      return new Response(new ReadableStream({
        start(controller) {
          const head = Buffer.alloc(131072)
          head.write('ID3')
          controller.enqueue(head)
          let delivered = head.byteLength
          tick = setInterval(() => {
            if (delivered + 8192 >= length) return
            controller.enqueue(Buffer.alloc(8192))
            delivered += 8192
          }, 200)
          streams.push(() => {
            clearInterval(tick)
            controller.enqueue(Buffer.alloc(length - delivered))
            controller.close()
          })
        },
        cancel() { clearInterval(tick) }
      }), { headers: { 'content-type': 'audio/mpeg', 'content-length': String(length) } })
    }
  })
  const ids = await page.evaluate(async () => (await window.light.search('离线样本', 'KG', 1)).map(t => t.id))
  assert.equal(ids.length, 3)
  await page.evaluate(() => {
    window.resetMeter = () => {
      window.meter = { broadcasts: 0, batches: 0, samples: 0, bytes: {}, maxPerSecond: 0 }
      window.tickTimes = []
    }
    window.resetMeter()
    window.light.onQueueUpdate(() => window.meter.broadcasts++)
    window.light.onDownloadProgress?.(({ updates }) => {
      const now = performance.now()
      window.tickTimes.push(now)
      while (window.tickTimes[0] <= now - 1000) window.tickTimes.shift()
      const m = window.meter
      m.batches++
      m.samples += updates.length
      m.maxPerSecond = Math.max(m.maxPerSecond, window.tickTimes.length)
      for (const job of updates) m.bytes[job.id] = job.bytes
    })
  })
  for (const count of [0, 1, 2]) {
    const jobs = ids.splice(0, count)
    for (const id of jobs) {
      await page.evaluate(id => window.light.send({ type: 'download', id }), id)
      await page.waitForFunction(async id => (await window.light.initial()).jobs.some(
        j => j.id === id && j.phase === 'transfer' && j.bytes > 0
      ), id)
      await wait(155)
    }
    await wait(1500)
    await page.evaluate(() => window.resetMeter())
    let stamp = statSync(file, { bigint: true }).mtimeNs
    let commits = 0
    const timer = setInterval(() => {
      const now = statSync(file, { bigint: true }).mtimeNs
      if (stamp !== now) commits++
      stamp = now
    }, 50)
    try { await wait(seconds * 1000) } finally { clearInterval(timer) }
    const { bytes, ...result } = await page.evaluate(() => window.meter)
    console.log(JSON.stringify({ seconds, count, commits, ...result }))
    if (!legacy) {
      assert.equal(result.broadcasts, 0)
      assert.equal(commits, 0)
      assert.ok(result.batches <= 4 * seconds + 1)
      for (const id of jobs) assert.ok(bytes[id] > 131072)
    }
    if (count) {
      await app.evaluate(() => globalThis.endTestStreams())
      await page.waitForFunction(async ids => {
        const { jobs } = await window.light.initial()
        return ids.every(id => jobs.some(j => j.id === id && j.state === '已完成' && j.bytes === 8388608))
      }, jobs)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await app?.close()
  temp.remove()
}
