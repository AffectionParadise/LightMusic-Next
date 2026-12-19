// Opt-in: node tests/e2e/podcast-live.mjs [--feeds-only | --recovery] [--stall] coffee
// Without --feeds-only this downloads one real episode per feed into an isolated profile.
import { _electron as electron } from 'playwright'
import { existsSync, mkdtempDisposableSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const sources = {
  coffee: 'https://www.ximalaya.com/album/51076156.xml',
  leftright: 'https://www.ximalaya.com/album/12817863.xml',
  python: 'https://pythonhunter.org/feed/audio.xml',
  daopub: 'https://feeds.daopub.com/all.xml',
  toast: 'https://avocadotoast.typlog.io/episodes/feed.xml',
  word: 'https://www.merriam-webster.com/wotd/feed/rss2',
  changelog: 'https://changelog.com/news/feed',
  npr: 'https://feeds.npr.org/500005/podcast.xml',
  awo: 'https://www.animeworldorder.com/feed/atom/',
  mike: 'https://www.mikedell.com/feed/atom/',
  alice: 'https://librivox.org/rss/200',
  librivox: 'https://librivox.org/feed/atom/'
}
const recovery = process.argv.includes('--recovery')
const testProxy = process.env.LIGHTMUSIC_PODCAST_TEST_PROXY
if (testProxy) assert.match(testProxy, /^http:\/\/127\.0\.0\.1:\d+$/)
const repeat = Number(process.env.LIGHTMUSIC_PODCAST_STARTS || 1)
assert.ok(Number.isInteger(repeat) && repeat > 0 && repeat <= 100)
const restarts = Number(process.env.LIGHTMUSIC_PODCAST_RESTARTS || 1)
assert.ok(Number.isInteger(restarts) && restarts > 0 && restarts <= 50)
const simulateStall = process.argv.includes('--stall')
const recording = repeat + restarts > 2 || simulateStall
const keys = process.argv.slice(2).filter((key) => !['--feeds-only', '--recovery', '--stall'].includes(key))
assert.ok(
  keys.length && keys.every((key) => Object.hasOwn(sources, key)),
  'Select one or more supported feeds: ' + Object.keys(sources).join(', ')
)
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-live-podcast-'))
const launch = () =>
  electron.launch({
    args: [resolve('.'), '--mute-audio'],
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  })
let app = await launch()
try {
  let w = await app.firstWindow()
  await w.waitForSelector('main')
  w.setDefaultTimeout(10000)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(() => window.light.initial())
  async function until(predicate, stage) {
    const deadline = Date.now() + 10000
    let s
    do {
      s = await state()
      if (predicate(s)) return s
      await w.waitForTimeout(100)
    } while (Date.now() < deadline)
    if (recording) console.log('clock trace', await w.evaluate(() => window.playbackTrace?.()))
    assert.fail(
      stage +
        ' playback state timeout ' +
        JSON.stringify([s.playing, s.time, s.duration, !!s.error, s.deferred, s.stopping])
    )
  }
  const request = (action, id) => send({ type: 'podcast', action, id })
  if (testProxy) {
    await send({ type: 'settings', patch: { proxy: testProxy } })
    assert.equal((await state()).prefs.proxy, testProxy)
  }
  const observe = () =>
    app.evaluate(() => {
      const dc = process.getBuiltinModule('node:diagnostics_channel')
      const log = (globalThis.podcastRequests = [])
      dc.channel('http.client.request.start').subscribe(({ request }) => {
        const record = {
          host: request.method === 'CONNECT' ? 'test proxy' : request.host,
          method: request.method
        }
        if (request.method === 'GET') record.hostHeader = request.getHeader('host')
        log.push(record)
        request.on('error', (e) => (record.error = e.code || e.name))
        request.on('response', (res) => {
          record.code = res.statusCode
          record.type = res.headers['content-type']
          record.size = res.headers['content-length']
          if (
            globalThis.interruptEpisode &&
            res.statusCode === 200 &&
            /^(audio\/|application\/octet-stream)/i.test(record.type || '')
          ) {
            globalThis.interruptEpisode = false
            // Only cut the test window's incoming stream after real audio bytes arrive.
            res.once('data', (data) => {
              globalThis.interruptedBytes = data.length
              res.destroy()
            })
          }
        })
      })
    })
  await observe()
  const trace = async () => {
    const requests = await app.evaluate(() => globalThis.podcastRequests.splice(0))
    if (requests.length) console.log(requests.map((r) => [r.host, r.error || r.code || r.method]))
    if (testProxy) {
      for (const [i, r] of requests.entries()) {
        if (r.method !== 'GET') continue
        assert.equal(requests[i - 1]?.method, 'CONNECT', 'request without a proxy tunnel')
        assert.equal(r.hostHeader, r.host, 'incorrect HTTPS Host header')
      }
    }
  }
  for (const key of keys) {
    const source = sources[key]
    assert.ok(source)
    try {
      assert.equal(await request('add', source), '', 'subscription')
      const first = (await state()).podcasts
      const feed = first.feeds.find((f) => f.id === first.selected)
      assert.ok(feed && first.episodes.length)
      console.log(key, feed.title, first.episodes.length)
      assert.equal(await request('open', feed.id), '', 'refresh')
      const view = (await state()).podcasts
      assert.equal(view.selected, feed.id)
      assert.equal(view.feeds.filter((f) => f.id === feed.id).length, 1)
      assert.equal(view.episodes.length, new Set(view.episodes.map((e) => e.id)).size)
      if (key === 'awo')
        assert.ok(
          view.episodes.every((e) => !/&#(?:8211|8220|8221);/.test(e.title)),
          'raw Atom punctuation'
        )
      const examples = { leftright: 231, daopub: 250, toast: 94, python: 5, mike: 1 }
      const index = Number(process.env.LIGHTMUSIC_EPISODE_INDEX ?? examples[key] ?? 0)
      const item = view.episodes[index]
      assert.ok(item && first.episodes.some((e) => e.id === item.id), 'stable episode')
      if (process.argv.includes('--feeds-only')) {
        console.log('PASS', key, 'live subscription and refresh', view.episodes.length)
        continue
      }
      console.log(key, 'refresh', view.episodes.length, 'download', item.title.slice(0, 65))
      const dir = join(profile.path, 'podcasts')
      const artifacts = () =>
        existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith(item.id + '.')) : []
      if (recovery) {
        await app.evaluate(() => {
          globalThis.interruptEpisode = true
          globalThis.interruptedBytes = 0
        })
        const interrupted = await request('get', item.id)
        const bytes = await app.evaluate(() => globalThis.interruptedBytes)
        assert.ok(bytes > 0 && interrupted, 'no real stream interruption: ' + interrupted)
        assert.equal((await state()).podcasts.failed, item.id)
        assert.deepEqual(artifacts(), [])
        assert.ok(!(await state()).tracks[item.localId])
        const pending = request('get', item.id)
        let received = 0,
          settled = false
        const finish = () => {
          settled = true
        }
        pending.then(finish, finish)
        while (!settled) {
          const part = artifacts().find((n) => n.endsWith('.part'))
          if (part) received = statSync(join(dir, part), { throwIfNoEntry: false })?.size || 0
          if (received) break
          await w.waitForTimeout(20)
        }
        await request('cancel', '')
        const cancelled = await pending
        assert.ok(received > 0, 'download did not start: ' + cancelled)
        assert.equal(cancelled, '')
        assert.ok(!(await state()).podcasts.failed)
        assert.deepEqual(artifacts(), [])
        assert.ok(!(await state()).tracks[item.localId])
        console.log(
          'PASS interrupted and cancelled after',
          bytes,
          received,
          'bytes; no partial or library item'
        )
      }
      await trace()
      const downloading = request('get', item.id)
      if (recovery) await request('get', item.id)
      const result = await downloading
      const saved = await state()
      const track = saved.tracks[item.localId]
      if (!track) {
        assert.ok(!saved.podcasts.busy && saved.podcasts.failed === item.id, 'missing retry action')
        assert.deepEqual(artifacts(), [], 'failed download left an artifact')
        console.log(key, 'no file or library entry left, retry available')
      }
      assert.ok(track && track.duration > 0, 'episode not in library: ' + result)
      const files = readdirSync(dir)
      assert.ok(!files.some((file) => file.endsWith('.part')))
      const file = files.find((n) => n.startsWith(item.id + '.'))
      assert.ok(file)
      const before = statSync(join(dir, file))
      const requests = () =>
        app.evaluate(
          () =>
            globalThis.podcastRequests.filter(
              (r) => r.code === 200 && /^(audio\/|video\/|application\/octet-stream)/i.test(r.type || '')
            ).length
        )
      assert.equal(await requests(), 1, 'more than one successful audio response')
      await request('get', item.id)
      assert.equal(await requests(), 1, 'duplicate download requested the media again')
      assert.equal(statSync(join(dir, file)).mtimeMs, before.mtimeMs)
      assert.deepEqual(artifacts(), [file])
      console.log(key, 'downloaded bytes', statSync(join(dir, file)).size, 'duration', track.duration)
      await w.getByRole('button', { name: '主菜单', exact: true }).click()
      await w.getByRole('menuitem', { name: '播客订阅', exact: true }).click()
      const panel = w.getByRole('dialog', { name: '播客订阅' })
      const row = panel.locator('.hub-entry').nth(index)
      assert.equal(await row.locator('b').textContent(), item.title)
      const runtime = [Math.floor(track.duration / 60), Math.floor(track.duration % 60)]
        .map((n) => String(n).padStart(2, '0'))
        .join(':')
      assert.ok((await row.locator('p').textContent()).includes(runtime), 'local runtime')
      const traceClock = (inject = false) =>
        w.evaluate((inject) => {
          const play = HTMLMediaElement.prototype.play
          const events = []
          let interrupt = inject
          let waiting = false
          const observed = {}
          const sample = (name) => [
            name,
            Math.round(performance.now()),
            observed.media?.readyState,
            observed.media?.paused,
            observed.media?.seeking,
            observed.media?.currentTime,
            observed.context?.state,
            observed.context?.currentTime,
            observed.media?.error?.code
          ]
          window.playbackTrace = () => JSON.stringify([...events.slice(-30), sample('now')])
          for (const method of ['resume', 'suspend', 'setSinkId']) {
            const original = AudioContext.prototype[method]
            if (!original) continue
            AudioContext.prototype[method] = function (...args) {
              if (observed.context !== this) {
                observed.context = this
                for (const name of ['statechange', 'error', 'sinkchange'])
                  this.addEventListener(name, () => events.push(sample(name)))
              }
              events.push(sample(method))
              if (method === 'resume' && waiting) {
                waiting = false
                window.delayedResume = true
                return new Promise(() => {})
              }
              const result = original.apply(this, args)
              result.then(
                () => events.push(sample(method + ' done')),
                (e) => events.push(sample(method + ' ' + e.name))
              )
              return result
            }
          }
          HTMLMediaElement.prototype.play = function () {
            if (this !== observed.media) {
              observed.media = this
              // Keep the actual decoder and clock. Simulate a single stalled device response.
              if (interrupt)
                this.addEventListener(
                  'playing',
                  () => {
                    interrupt = false
                    waiting = true
                    void observed.context.suspend()
                  },
                  { once: true }
                )
              for (const name of [
                'play',
                'loadedmetadata',
                'canplay',
                'playing',
                'pause',
                'seeking',
                'seeked',
                'waiting',
                'error',
                'ended'
              ])
                this.addEventListener(name, () => events.push(sample(name)))
            }
            events.push(sample('call'))
            const result = play.call(this)
            result.then(
              () => events.push(sample('resolved')),
              (e) => events.push(sample(e.name))
            )
            return result
          }
        }, inject)
      if (recording) await traceClock(simulateStall)
      const playing = (s) =>
        s.playing && s.queue.find((e) => e.key === s.current)?.id === track.id && !s.error
      let start = 0
      for (let n = 1; n <= repeat; n++) {
        if (n > 1) await send({ type: 'stop' })
        const previous = (await state()).session
        await row.getByRole('button', { name: '播放', exact: true }).click()
        const running = await until((s) => s.session !== previous && playing(s) && s.time > 1, 'start ' + n)
        start = running.time
        if (simulateStall && n === 1) {
          assert.ok(await w.evaluate(() => window.delayedResume), 'stall was not injected')
          console.log('PASS audio clock resumed after a stalled device response')
        }
        await w.waitForFunction(
          () => Number(document.querySelector('.progress input[aria-label="Progress"]')?.value) > 0.5
        )
        if (repeat > 1) console.log('start', n, running.session, start)
      }
      await row.getByRole('button', { name: '暂停', exact: true }).click()
      const paused = (await until((s) => !s.playing, 'pause')).time
      assert.ok(paused >= start - 0.1)
      await w.waitForTimeout(550)
      assert.ok(Math.abs((await state()).time - paused) < 0.2)
      await row.getByRole('button', { name: '播放', exact: true }).click()
      const resumed = (await until((s) => playing(s) && s.time > paused + 0.65, 'resume')).time
      console.log(key, 'clock', start, paused, resumed)
      const position = Math.min(23, Math.floor(track.duration / 2))
      await send({ type: 'seek', session: (await state()).session, time: position })
      await until((s) => playing(s) && s.time > position + 0.2, 'seek')
      await row.getByRole('button', { name: '暂停', exact: true }).click()
      let checkpoint = (await until((s) => !s.playing, 'checkpoint')).time
      await panel.getByTitle('关闭', { exact: true }).click()
      await panel.waitFor({ state: 'detached' })
      assert.equal(await request('open', feed.id), '', 'refresh after playback')
      const after = await state()
      assert.ok(after.podcasts.episodes.some((e) => e.localId === track.id))
      assert.equal(
        after.lists.find((list) => list.id === 'local').ids.filter((id) => id === track.id).length,
        1
      )
      await trace()
      for (let n = 1; n <= restarts; n++) {
        const child = app.process()
        await app.close()
        if (child.exitCode === null && !child.signalCode)
          await new Promise((resolve) => child.once('exit', resolve))
        app = await launch()
        w = await app.firstWindow()
        await w.waitForSelector('main')
        await observe()
        if (recording) await traceClock()
        const restored = await state()
        if (testProxy) assert.equal(restored.prefs.proxy, testProxy)
        assert.ok(
          restored.podcasts.feeds.some((f) => f.id === feed.id),
          'subscription disappeared after relaunch'
        )
        assert.equal(restored.queue.find((e) => e.key === restored.current)?.id, track.id)
        console.log(key, 'seconds at exit and restart', checkpoint, restored.time)
        assert.ok(Math.abs(restored.time - checkpoint) < 0.5 && !restored.playing, 'lost paused position')
        await send({ type: 'toggle' })
        const continued = await until((s) => playing(s) && s.time > checkpoint + 0.5, 'restart ' + n)
        assert.ok(continued.time < checkpoint + 3)
        await send({ type: 'toggle' })
        if (n < restarts) {
          await send({ type: 'seek', session: (await state()).session, time: 0 })
          await until((s) => !s.playing && s.time < 0.25, 'reset to zero')
          await send({ type: 'stop' })
          await send({ type: 'play', ids: [track.id] })
          if (n % 2 === 0) {
            await send({ type: 'toggle' })
            await send({ type: 'toggle' })
          }
          const fromStart = await until((s) => playing(s) && s.time > 1, 'cold start ' + n)
          assert.ok(fromStart.time < 3, 'did not start from zero')
          if (n % 2 === 0) {
            await send({ type: 'seek', session: fromStart.session, time: position })
            await until((s) => playing(s) && s.time > position + 0.2, 'reseek ' + n)
          }
          await send({ type: 'toggle' })
          checkpoint = (await until((s) => !s.playing, 'checkpoint ' + n)).time
          if (n % 2) {
            await send({ type: 'seek', session: fromStart.session, time: 0 })
            checkpoint = (await until((s) => !s.playing && s.time < 0.25, 'reset restart position')).time
          }
        }
        console.log(
          'PASS',
          n,
          key,
          'subscription, refresh, download, duplicate, pause, resume and restart',
          continued.time
        )
      }
    } catch (e) {
      process.exitCode = 1
      console.log('FAIL', key, e.name, e.message.split('\n')[0])
      if (w.isClosed()) break
      await w.keyboard.press('Escape')
    } finally {
      if (!w.isClosed()) await trace()
    }
  }
} finally {
  try {
    if (app.process().exitCode === null) await app.close()
  } finally {
    profile.remove()
  }
}
