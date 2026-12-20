// Run tests/helpers/queue-library.mjs first. Only a new disposable player
// profile is used, never the user's library. Keep the original seed for repeats.
import { _electron as electron } from 'playwright'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'
import assert from 'node:assert/strict'
import { queuePressure } from '../helpers/queue-pressure.mjs'

const folder = resolve(process.argv[2] || '')
assert.match(basename(folder), /^queue-fixture-[a-zA-Z0-9]+$/)
const seed = join(folder, 'seed.json')
assert.ok(existsSync(seed))
const dir = mkdtempSync(join(folder, 'run-'))
writeFileSync(join(dir, 'media-directory.json'), JSON.stringify(folder))
const catalog = JSON.parse(readFileSync(seed, 'utf8'))
const animated = process.argv.includes('--animations')
if (animated) {
  Object.assign(catalog.prefs, {
    reduce: false,
    reduceOverlays: false,
    reduceListMotion: false,
    followSystemMotion: false,
    powerSave: false
  })
  writeFileSync(join(dir, 'library.json'), JSON.stringify(catalog))
} else copyFileSync(seed, join(dir, 'library.json'))
const size = catalog.queue.length
const n = Number(process.argv[3] || 10)
const stop = await queuePressure(process.argv.includes('--load') ? 6 : 0)
const now = performance.now()
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const errors = []
try {
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  await benchmark(app).finally(() => app.close())
} finally {
  await stop()
}

async function benchmark(app) {
  const w = await app.firstWindow()
  w.setDefaultTimeout(60000)
  w.on('pageerror', (err) => {
    errors.push(err.message)
    console.log('error', err.message.slice(0, 160))
  })
  const cdp = await w.context().newCDPSession(w)
  // Keep tracing separate from untraced latency runs. Retain only timing
  // and process IDs, never trace arguments containing library metadata.
  const tracing = process.argv.includes('--raster')
  const raster = []
  if (tracing) {
    cdp.on('Tracing.dataCollected', ({ value }) => {
      for (const { name, ts, dur, pid, ph, args } of value) {
        if (name === 'RasterDecoderImpl::DoEndRasterCHROMIUM' && dur) {
          raster.push({ name, ts, dur })
        } else if (
          name === 'queue-click' ||
          name === 'queue-frame' ||
          (name === 'Paint' && args?.data?.nodeName?.includes('queue-panel')) ||
          (name === 'Commit' && ph === 'b') ||
          name === 'ActivateLayerTree' ||
          name === 'DrawFrame'
        ) {
          raster.push({ name, ts, pid })
        }
      }
    })
    await cdp.send('Tracing.start', {
      categories: 'blink.user_timing,gpu,cc,devtools.timeline,disabled-by-default-devtools.timeline.frame',
      transferMode: 'ReportEvents'
    })
  }
  const memory = async (stage) => {
    const info = await app.evaluate(({ app }) =>
      app
        .getAppMetrics()
        .filter((m) => ['Browser', 'Tab', 'GPU'].includes(m.type))
        .map((m) => [
          m.type,
          Math.round(m.memory.workingSetSize / 1024),
          Math.round(m.memory.peakWorkingSetSize / 1024)
        ])
    )
    console.log(
      stage,
      Math.round(performance.now() - now),
      info,
      'heap MiB',
      Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576),
      'nodes',
      (await cdp.send('Memory.getDOMCounters')).nodes
    )
  }
  await w.locator('.queue-trigger:visible').first().waitFor()
  await w.waitForFunction(() => document.querySelectorAll('.track.item').length > 0)
  await memory('ready')
  await w.evaluate(() => {
    const query = (selector) => document.querySelector(selector)
    const wait = async (fn) => {
      const t = performance.now()
      while (!fn()) {
        if (performance.now() - t > 45000) throw Error('Timeout: ' + fn)
        await new Promise((r) => setTimeout(r, 5))
      }
    }
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    window.qLab = { query, wait, frame }
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      window.qLab.playAt = performance.now()
      window.qLab.current = this
      return play.apply(this, args)
    }
  })
  const report = async (label, fn) => {
    console.log('Start', label)
    const res = await w.evaluate(fn, { size, n })
    for (const [key, url] of res.covers ?? []) {
      const entry = catalog.queue[Number(key.slice(1)) - 1]
      assert.equal(entry.key, key)
      assert.equal(catalog.data[entry.id].cover, url)
    }
    if (animated && label === 'open') assert.ok(res.extra.animation > 0, 'missing queue animation')
    if (label === 'play') {
      assert.equal(res.media.length, n)
      res.media.forEach((src, i) => {
        const url = new URL(src)
        assert.equal(url.host, 'media')
        assert.equal(url.pathname.slice(1), catalog.queue[i + 1].id)
      })
    }
    const values = res.times.sort((a, b) => a - b)
    console.log(
      label,
      JSON.stringify({
        p50: Math.round(values[Math.floor(values.length / 2)]),
        p95: Math.round(values[Math.ceil(values.length * 0.95) - 1]),
        max: Math.round(values.at(-1)),
        n: values.length,
        ...res.extra
      })
    )
  }
  await report('open', async ({ size }) => {
    const { query, frame, wait } = window.qLab
    const start = performance.now()
    let commit
    const observer = new MutationObserver(() => {
      if (!query('.queue-panel .queue-entry')) return
      commit = Math.round(performance.now() - start)
      observer.disconnect()
    })
    observer.observe(document.body, { subtree: true, childList: true })
    performance.mark('queue-click')
    query('.queue-trigger').click()
    await wait(() => query('.queue-panel .queue-entry'))
    await frame()
    if (Number(query('.queue-heading .muted').textContent) !== size) throw Error('size')
    const elapsed = performance.now() - start
    performance.mark('queue-frame')
    if (query('.library-launch')?.getClientRects().length) throw Error('startup layer obscures queue')
    if (commit == null) throw Error('missing queue row')
    const panel = query('.queue-panel')
    const animation = panel.closest('.reduce,.still-overlays,.still-lists')
      ? 0
      : Math.max(0, ...panel.getAnimations().map((a) => Number(a.effect.getTiming().duration)))
    return { times: [elapsed], extra: { commit, animation } }
  })
  if (tracing) {
    // rAF can run before paint. In cold-only traces keep listening after
    // the measured frame to catch the following renderer compositor events.
    if (process.argv.includes('--cold') && !process.argv.includes('--immediate'))
      await w.waitForTimeout(350)
    const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    await done
    raster.sort((a, b) => a.ts - b.ts)
    const click = raster.find((e) => e.name === 'queue-click')
    const start = click?.ts
    const end = raster.find((e) => e.name === 'queue-frame')?.ts
    assert.ok(start && end > start, 'missing queue trace marks')
    // A temporal sequence for this renderer, not proof of physical presentation.
    // Chromium versions may omit events. Never substitute an unrelated draw.
    let after = start
    const pipelineMs = {}
    for (const name of ['Paint', 'Commit', 'ActivateLayerTree', 'DrawFrame']) {
      const next = raster.find((e) => e.pid === click.pid && e.name === name && e.ts >= after)
      if (!next) break
      after = next.ts
      pipelineMs[name] = Math.round((after - start) / 100) / 10
    }
    const spans = raster.filter((e) => e.dur && e.ts < end && e.ts + e.dur > start)
    console.log('raster', JSON.stringify({
      captured: raster.filter((e) => e.dur).length,
      pipelineMs,
      spans: spans.map((e) => ({
        fromMs: Math.round((e.ts - start) / 1000),
        durationMs: Math.round(e.dur / 1000),
        overlapMs: Math.round((Math.min(end, e.ts + e.dur) - Math.max(e.ts, start)) / 1000)
      }))
    }))
  }
  if (process.argv.includes('--immediate')) {
    await report('immediate', async ({ size }) => {
      const { query, frame, wait } = window.qLab
      const input = query('.queue-board input')
      const value = String(size - 2).padStart(6, '0')
      const start = performance.now()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await wait(() => query('.queue-entry[data-hit]')?.dataset.key === 'q' + value)
      await frame()
      const result = performance.now() - start
      const visible = document.querySelector('.queue-entry[data-hit]')
      if (!visible?.getAttribute('aria-label')?.includes(value)) throw Error('wrong title')
      return { times: [result] }
    })
  }
  if (process.argv.includes('--cold') || process.argv.includes('--immediate')) {
    const started = performance.now()
    await w.waitForFunction(() => {
      const text = document.querySelector('.queue-foot')?.textContent
      return text && !text.includes('…') && document.querySelectorAll('.queue-entry').length >= 6
    })
    console.log('summary wait', Math.round(performance.now() - started))
    // The initial tint must yield to the configured frosted surface.
    await w.waitForFunction(
      () => {
        const bar = document.querySelector('.bar-glass[data-finish="frosted"]')
        return (
          bar &&
          !bar.hasAttribute('data-starting') &&
          (matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)').matches ||
            getComputedStyle(bar).backdropFilter.includes('blur('))
        )
      },
      null,
      { timeout: 5000 }
    )
    assert.deepEqual(errors, [])
    return
  }
  if (process.argv.includes('--profile')) await memory('opened')
  if (process.argv.includes('--keyboard')) {
    await report('keyboard', async ({ size, n }) => {
      const { query, wait, frame } = window.qLab
      const times = [], select = [], undo = []
      const press = (key) => {
        const el = query('.queue-panel .queue-list') ?? query('.queue-board')
        el.focus({ preventScroll: true })
        el.dispatchEvent(new KeyboardEvent('keydown', {
          bubbles: true, cancelable: true, key, ctrlKey: key !== 'Delete'
        }))
      }
      for (let i = 0; i < n; i++) {
        const start = performance.now()
        press('a')
        await wait(() => query('.queue-entry[aria-selected="true"]') &&
          query('.queue-foot')?.textContent.includes(String(size - 1)))
        await frame()
        select.push(Math.round(performance.now() - start))
        const at = performance.now()
        press('Delete')
        await wait(() => Number(query('.queue-heading .muted').textContent) === 1)
        await frame()
        if (!query('.qb-now strong')?.textContent.includes('000001')) throw Error('lost current')
        times.push(performance.now() - at)
        const restore = performance.now()
        press('z')
        await wait(() => Number(query('.queue-heading .muted').textContent) === size &&
          query('.queue-entry[data-key="q000002"]'))
        await frame()
        undo.push(Math.round(performance.now() - restore))
      }
      return { times, extra: { select, undo, remove: times.map(Math.round) } }
    })
  }
  if (process.argv.includes('--profile')) await memory('selected')
  await report('reopen', async ({ n }) => {
    const { query, frame, wait } = window.qLab
    const times = []
    for (let i = 0; i < n; i++) {
      query('.queue-panel .queue-heading button:last-child').click()
      await wait(() => !query('.queue-panel'))
      await frame()
      const start = performance.now()
      query('.queue-trigger').click()
      await wait(() => query('.queue-panel .queue-entry'))
      await frame()
      times.push(performance.now() - start)
    }
    return { times }
  })
  if (process.argv.includes('--profile')) await memory('reopened')
  await report('scroll', async ({ n }) => {
    const { query, frame } = window.qLab
    const el = query('.queue-panel .queue-list')
    const times = [],
      covers = [],
      images = new Set(),
      keys = new Set()
    const steps = Math.max(90, n * 10)
    for (let i = 0; i < steps; i++) {
      const start = performance.now()
      el.scrollTop = ((el.scrollHeight - el.clientHeight) * i) / (steps - 1)
      await frame()
      times.push(performance.now() - start)
      el.querySelectorAll('.queue-entry').forEach((row) => {
        keys.add(row.dataset.key)
        const url = row.querySelector('.trackTitle > img')?.src
        if (url?.startsWith('light://cover/')) images.add(url)
      })
      // Sample settled viewports independently of thumb-drag frame times.
      if (i % 10 && i + 1 !== steps) continue
      await new Promise((r) => setTimeout(r, 120))
      const box = el.getBoundingClientRect()
      const visible = () =>
        [...el.querySelectorAll('.queue-entry .trackTitle > img')].filter((img) => {
          const r = img.getBoundingClientRect()
          return r.bottom > box.top && r.top < box.bottom
        })
      const startWait = performance.now()
      while (
        !visible().length ||
        !visible().every((img) => img.src.startsWith('light://cover/') && img.complete)
      ) {
        if (performance.now() - startWait > 2500)
          throw Error(
            'cover at ' +
              i +
              ' ' +
              JSON.stringify(
                visible().map((img) => [
                  img.closest('.queue-entry')?.dataset.key,
                  img.src.slice(0, 32),
                  img.complete,
                  img.naturalWidth,
                  img.parentElement.className,
                  img.getBoundingClientRect().height
                ])
              )
          )
        await frame()
      }
      for (const img of visible()) {
        await img.decode()
        if (img.naturalWidth !== 256) throw Error('Incorrect fixture image')
        covers.push([img.closest('.queue-entry').dataset.key, img.src])
        images.add(img.src)
      }
    }
    if (keys.size < Math.min(steps, 50)) throw Error('Virtual rows did not advance')
    return {
      times,
      covers,
      extra: {
        rows: keys.size,
        decoded: covers.length,
        images: images.size,
        dom: el.querySelectorAll('.queue-entry').length
      }
    }
  })
  await memory('scrolled')
  await report('search', async ({ n, size }) => {
    const { query, frame, wait } = window.qLab
    const input = query('.queue-board input')
    const type = (value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const times = [],
      digits = [],
      text = []
    for (let i = 0; i < n; i++) {
      const value = String(size - 2 - i).padStart(6, '0')
      const time = performance.now()
      type(i % 2 === 0 ? value : '#' + Number(value))
      await wait(() => query('.queue-entry[data-hit]')?.dataset.key === 'q' + value)
      await frame()
      times.push(performance.now() - time)
      ;(i % 2 === 0 ? text : digits).push(Math.round(times.at(-1)))
    }
    type('')
    await wait(() => !query('.queue-board .filter small'))
    return { times, extra: { text, digits } }
  })
  if (process.argv.includes('--profile')) await memory('searched')
  await report('bulk', async ({ n, size }) => {
    const { query, wait, frame } = window.qLab
    const keys = Array.from(
      { length: Math.floor(size / 2) },
      (_, i) => 'q' + String(size - i).padStart(6, '0')
    )
    const times = [],
      command = [],
      undo = []
    for (let i = 0; i < n; i++) {
      const at = performance.now()
      const result = await window.light.send({ type: 'queueEdit', action: 'remove', keys })
      command.push(Math.round(performance.now() - at))
      if (result) throw Error(result)
      await wait(() => Number(query('.queue-heading .muted').textContent) === size - keys.length)
      await frame()
      times.push(performance.now() - at)
      const start = performance.now()
      await window.light.send({ type: 'queueEdit', action: 'undo' })
      await wait(() => Number(query('.queue-heading .muted').textContent) === size)
      await frame()
      undo.push(Math.round(performance.now() - start))
    }
    return { times, extra: { command, undo, remove: times.map(Math.round) } }
  })
  await memory('edited')
  await report('play', async ({ n }) => {
    const { query, wait, frame } = window.qLab
    const times = []
    const command = [],
      ui = [],
      request = [],
      advancing = []
    const media = []
    let prev = 0
    for (let i = 0; i < n; i++) {
      const start = performance.now()
      const prior = window.qLab.current?.src
      const res = await window.light.send({ type: 'next' })
      command.push(Math.round(performance.now() - start))
      if (res) throw Error(res)
      const key = String(i + 2).padStart(6, '0')
      await wait(() => query('.qb-now strong')?.textContent.includes(key))
      ui.push(Math.round(performance.now() - start))
      await wait(
        () =>
          window.qLab.current?.src &&
          window.qLab.current.src !== prior &&
          !window.qLab.current.paused &&
          window.qLab.current.currentTime > 0.05
      )
      request.push(Math.round(window.qLab.playAt - start))
      advancing.push(Math.round(performance.now() - start))
      await frame()
      media.push(window.qLab.current.currentSrc)
      const peak = Number(query('#audio-system')?.dataset.peak)
      if (peak > 0) prev++
      times.push(performance.now() - start)
    }
    return {
      times,
      media,
      extra: {
        activeFrames: prev,
        preloaded: media.filter((src) => src.includes('?session=next-')).length,
        command,
        ui,
        request,
        advancing,
        total: times.map(Math.round)
      }
    }
  })
  await memory('played')
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  await w.waitForTimeout(1600)
  await memory('idle')
  const snapshot = JSON.parse(readFileSync(join(dir, 'library.json'), 'utf8'))
  assert.equal(snapshot.current, 'q' + String(n + 1).padStart(6, '0'))
  assert.equal(snapshot.queue.length, size)
  assert.equal(Object.keys(snapshot.data).length, size)
  const ids = snapshot.lists.find((list) => list.id === 'local').ids
  for (let i = 0; i < size; i++) {
    assert.equal(snapshot.queue[i].id, ids[i])
    assert.equal(snapshot.queue[i].key, 'q' + String(i + 1).padStart(6, '0'))
    assert.ok(snapshot.data[ids[i]].cover)
  }
  console.log('PASS autosave', size, snapshot.current)
  // Diagnostic only: report retained heap separately from organic working sets.
  await cdp.send('HeapProfiler.collectGarbage')
  await memory('retained')
  assert.deepEqual(errors, [])
}
