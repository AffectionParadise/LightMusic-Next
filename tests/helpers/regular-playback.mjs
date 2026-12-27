import assert from 'node:assert/strict'

// Aggregate performance data only. No media, lyric text or source URLs leave the page.
async function observe(w, seconds, together, until = 0) {
  if (!process.argv.includes('--pulse')) return sampleFrames(w, seconds, together, until, false)
  // Compare independent renderer and host timers without IPC on each tick.
  // A late timer is evidence of scheduling delay, not a cause by itself.
  const host = []
  let last = Date.now()
  const pulse = setInterval(() => {
    const now = Date.now()
    if (now - last > 32) host.push([last, now])
    last = now
  }, 16)
  try {
    const result = await sampleFrames(w, seconds, together, until, true)
    const { spans, page } = result.pulse
    const overlap = (events, from, to) => events.reduce((max, [a, b]) =>
      Math.max(max, Math.min(b, to) - Math.max(a, from)), 0)
    result.pulse = spans.sort((a, b) => (b[2] - b[1]) - (a[2] - a[1])).slice(0, 12)
      .map(([at, from, to]) => ({
        at, ms: to - from, page: overlap(page, from, to), host: overlap(host, from, to)
      }))
    return result
  } finally {
    clearInterval(pulse)
  }
}

async function sampleFrames(w, seconds, together, until, monitor) {
  const watch = process.argv.find(arg => arg.startsWith('--watch='))?.slice(8).split(',').map(Number) ?? []
  const trigger = Number(process.argv.find(arg => arg.startsWith('--trigger='))?.slice(10) ?? 0)
  assert.ok(watch.every(t => Number.isFinite(t) && t >= 0 && t < seconds))
  return w.evaluate(
    async ({ seconds, together, watch, until, monitor, trigger }) => {
      const windows = watch.map(at => ({ at, count: 0, peak: 0, over33: 0 }))
      const audio = document.querySelector('#audio-system').dataset
      const list = document.querySelector('.playpage .lyric-scroll')
      const preview = together && document.querySelector('.fx-screen .lyric-scroll')
      const session = audio.session
      let covered = 0
      const viewport = [innerWidth, innerHeight, devicePixelRatio]
      if (preview && getComputedStyle(preview).visibility !== 'visible') throw Error('Hidden studio')
      if (together && !preview) throw new Error('Live preview is missing')
      const start = performance.now()
      let hit = false
      const startTime = +audio.clock
      const spans = [], page = [], clockGaps = []
      let lastPulse = Date.now(), lastClock = startTime, clockAt = start, seen = startTime, advances = 0
      const pulse = monitor && setInterval(() => {
        const now = Date.now()
        if (seen !== +audio.clock) advances++
        seen = +audio.clock
        if (now - lastPulse > 32) page.push([lastPulse, now])
        lastPulse = now
      }, 16)
      const frames = [],
        gaps = [],
        stalls = [],
        slow = [],
        long = []
      let rows = 0,
        aligned = 0,
        pairs = 0,
        unpaired = 0,
        wrong = 0,
        holds = 0,
        stale = 0,
        signals = 0
      let checkpoint = 45
      let before = 0, previousTick = 0,
        last = '',
        word,
        progress,
        changeAt,
        switched = 0,
        max = 0,
        signalAt = 0
      const obs = new PerformanceObserver((batch) => {
        for (const e of batch.getEntries()) {
          long.push([
            Math.round((e.startTime - start) / 100) / 10,
            Math.round(e.duration),
            Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0),
            e.scripts.map((s) => [
              s.invokerType,
              Math.round(s.duration),
              Math.round(s.forcedStyleAndLayoutDuration)
            ]),
            Math.round(e.blockingDuration),
            Math.round(e.renderStart ? e.renderStart - e.startTime : 0)
          ])
        }
      })
      obs.observe({ type: 'long-animation-frame' })
      while (audio.session === session && performance.now() - start < (seconds + 15) * 1000) {
        const tick = await new Promise(requestAnimationFrame)
        const now = performance.now()
        if (audio.session !== session) break
        const t = +audio.clock
        if (lastClock !== t) {
          if (now - clockAt >= 100) clockGaps.push([+t.toFixed(2), Math.round(now - clockAt),
            Math.round((t - lastClock) * 1000), monitor ? advances : null])
          advances = 0
          clockAt = now
          lastClock = t
        }
        if (max > 5 && t < max - 2) break
        max = Math.max(t, max)
        if (t >= checkpoint) {
          console.log(
            'lyrics checkpoint',
            checkpoint,
            'changes',
            rows,
            'holds',
            holds,
            'mismatches',
            wrong,
            'long',
            slow.length
          )
          checkpoint += 45
        }
        if (+audio.peak > 0 && t > signalAt) {
          signals++
          signalAt = t + 0.25
        }
        const behind = list.hasAttribute('data-covered')
        if (behind) covered++
        const shown = behind && preview ? preview : list
        const row = shown.querySelector('.line[aria-current]')
        const id = row?.dataset.index
        if (id !== last) {
          rows++
          switched = now
        }
        const current = row?.querySelector('[data-voice=lead] .word[data-front]')
        const value = current?.style.getPropertyValue('--progress')
        const held = current?.classList.contains('sustained')
        if (held) holds++
        const ms = now - before
        if (before) {
          frames.push(ms)
          // Include the interval spanning the target even if the next
          // decoder sample lands past the end of the window.
          for (const window of windows) {
            if (t < window.at - 0.3 || t - ms / 1000 > window.at + 0.3) continue
            window.count++
            window.peak = Math.max(window.peak, Math.round(ms * 10) / 10)
            if (ms > 33.33) window.over33++
          }
          if (ms > 33.33) {
            if (monitor) {
              const end = Date.now()
              spans.push([+t.toFixed(2), end - Math.round(ms), end])
            }
            if (until) performance.mark('lm-gap:' + Math.round(ms * 1000))
            if (trigger && ms >= trigger && now - start > 1500 && pairs) hit = true
            slow.push([
              +t.toFixed(2),
              Math.round(ms),
              id !== last ? 'change' : now - switched < 1000 ? 'wave' : 'steady',
              !!held,
              Math.round(tick - previousTick),
              Math.round(now - tick)
            ])
          }
        }
        if (current === word && current && parseFloat(progress) > 0 && parseFloat(progress) < 100) {
          if (progress === value) stale++
          else {
            gaps.push(now - changeAt)
            if (now - changeAt > 50) stalls.push([+t.toFixed(2), Math.round(now - changeAt)])
          }
        }
        if (word !== current || progress !== value) changeAt = now
        if (preview) {
          const other = (shown === preview ? list : preview).querySelector('.line[aria-current]')
          if (other?.dataset.index !== id) wrong++
          else if (other) {
            aligned++
            const b = other.querySelector('[data-voice=lead] .word[data-front]')
            if (current && b && current.textContent === b.textContent) {
              pairs++
              if (Math.abs(parseFloat(value) - parseFloat(b.style.getPropertyValue('--progress'))) > 0.01)
                wrong++
            } else if (current || b) {
              // Different widths can split a long word at different places.
              unpaired++
              if (!current || !b) wrong++
            }
          }
        }
        word = current
        progress = value
        last = id
        before = now
        previousTick = tick
        if (until && (hit || t >= until || (!trigger && now - start >= 20000))) break
        if (max > seconds - 0.3 && now - changeAt > 2000 && !list.classList.contains('playing')) break
      }
      if (until) performance.mark('lm-stop:' + Math.round((performance.now() - start) * 1000))
      if (hit) await new Promise(resolve => setTimeout(resolve, 40))
      obs.disconnect()
      if (pulse) clearInterval(pulse)
      const stats = (values) => {
        values.sort((a, b) => a - b)
        return [0.95, 0.99, 0.999, 1].map(
          (p) => +(values[Math.ceil(values.length * p) - 1] || 0).toFixed(1)
        )
      }
      return {
        startTime,
        hit: trigger ? hit : undefined,
        max,
        wall: Math.round((performance.now() - start) / 1000),
        signals,
        samples: frames.length,
        windows,
        covered,
        viewport,
        rows,
        holds,
        aligned,
        pairs,
        unpaired,
        wrong,
        stale,
        frames: stats(frames),
        gaps: stats(gaps),
        clockGaps: clockGaps.sort((a, b) => b[1] - a[1]).slice(0, 10),
        pulse: monitor ? { spans, page } : undefined,
        over33: slow.length,
        over50: frames.filter((ms) => ms >= 50).length,
        over100: frames.filter((ms) => ms >= 100).length,
        byEvent: ['change', 'wave', 'steady'].map((key) => slow.filter((s) => s[2] === key).length),
        periods: Array.from({ length: Math.ceil(seconds / 45) }, (_, i) =>
          slow.filter(([at]) => at >= i * 45 && at < (i + 1) * 45).length
        ),
        longFrames: long.length,
        slow: slow.sort((a, b) => b[1] - a[1]).slice(0, 15),
        stalls: stalls.slice(0, 10),
        long: long.sort((a, b) => b[1] - a[1]).slice(0, 10)
      }
    },
    { seconds, together, watch, until, monitor, trigger }
  )
}

export async function wholeSong({ ids, w, play, send, seek, open, state }) {
  w.on('console', (msg) => {
    if (msg.text().startsWith('lyrics checkpoint ')) console.log(msg.text())
  })
  const together = !process.argv.includes('--solo')
  await play(ids[0])
  await send({ type: 'toggle' })
  await seek(0)
  if (together) await open()
  await w.waitForTimeout(400)
  const s = await state()
  if (s.playing) throw Error('expected paused start')
  console.log('start', s.duration, together)
  await send({ type: 'toggle' })
  const r = await observe(w, s.duration, together)
  if (process.argv.includes('--wide')) assert.equal(r.covered, 0)
  console.log('whole', JSON.stringify(r))
  assert.ok(
    r.startTime < 1 && r.max > s.duration - 0.6 && r.wall >= s.duration - 1 && r.signals > s.duration
  )
  assert.ok(!r.wrong && (!together || r.pairs > 0))
  for (const sample of r.windows) assert.ok(sample.count > 0, 'No frames near ' + sample.at)
}

// Keep tracing out of whole-song timings. The same observer records a short
// interval and marks the end of each slow callback on Chromium's own clock.
export async function probeSong(runner, at) {
  const { ids, w, play, send, seek, open } = runner
  const { s } = await play(ids[0])
  assert.ok(Number.isFinite(at) && at >= 0 && at + 18 < s.duration)
  await send({ type: 'toggle' })
  await seek(at)
  await open()
  await w.waitForTimeout(400)
  const rolling = process.argv.some(arg => arg.startsWith('--trigger='))
  await traceActions(runner, async () => {
    await send({ type: 'toggle' })
    const until = rolling ? s.duration - 0.2 : at + 18
    const r = await observe(w, s.duration, true, until)
    console.log('probe', JSON.stringify(r))
    assert.ok((r.max >= until || r.hit) && r.startTime < at + 1 && r.signals && r.pairs && !r.wrong)
    if (process.argv.includes('--wide')) assert.equal(r.covered, 0)
  }, rolling)
}

// Exercise the same seek path as the controls without fetching application
// snapshots in the hot loop. Both readers must follow the decoder on every jump.
export async function repeatedSeeks({ ids, w, play, seek, open, state }) {
  const { target, s, anchor } = await play(ids[0])
  assert.ok(target && target.startTime > 21 && target.startTime + 12 < s.duration)
  const near = target.startTime + 0.08
  await open()
  await seek(near - 18)
  await w.waitForTimeout(550)
  const session = (await state()).session
  const result = await w.evaluate(async ({ session, near }) => {
    const roots = ['.playpage', '.fx-screen'].map(parent => document.querySelector(parent + ' .lyric-scroll'))
    const audio = document.querySelector('#audio-system').dataset
    const times = Array.from({ length: 6 }, () => [near - 20, near + 10, near - 20, near]).flat()
    const accepted = [], gaps = [], arrived = new Set()
    const off = window.light.onSeek(event => accepted.push(event.time))
    const progress = el => el.querySelector('[data-voice=lead] .word[data-front]')?.style.getPropertyValue('--progress')
    let prev, frame, current = -1, pairs = 0, wrong = 0, row
    function tick() {
      const now = performance.now()
      if (prev) gaps.push(now - prev)
      prev = now
      const [left, right] = roots.map(root => root.querySelector('.line[aria-current]'))
      if (Math.abs(+audio.clock - times[current]) < 1) arrived.add(current)
      if (Boolean(left) !== Boolean(right)) wrong++
      if (left && right) {
        row = left.dataset.index
        if (row !== right.dataset.index || progress(left) !== progress(right)) wrong++
        pairs++
      }
      frame = requestAnimationFrame(tick)
    }
    try {
      tick()
      for (const [index, time] of times.entries()) {
        current = index
        await window.light.send({ type: 'seek', time, session })
        await new Promise(resolve => setTimeout(resolve, 90))
      }
      await new Promise(resolve => setTimeout(resolve, 350))
      gaps.sort((a, b) => a - b)
      const percentile = p => +gaps[Math.ceil(gaps.length * p) - 1].toFixed(1)
      return {
        times, accepted, total: times.length, arrived: arrived.size, pairs, wrong, row,
        settled: roots.every(el => el.isConnected && !el.dataset.seeking) && Math.abs(+audio.clock - near) < 1,
        frames: gaps.length, p95: percentile(0.95), max: percentile(1),
        over33: gaps.filter(ms => ms > 33).length, over50: gaps.filter(ms => ms > 50).length
      }
    } finally {
      cancelAnimationFrame(frame)
      off()
    }
  }, { session, near })
  const { times, accepted, ...stats } = result
  console.log('jumps', JSON.stringify(stats))
  assert.deepEqual(accepted, times)
  assert.equal(stats.arrived, times.length)
  assert.ok(stats.settled && stats.pairs > 0)
  assert.equal(stats.row, String(anchor))
  assert.equal(stats.wrong, 0)
}

// A single child-list edit used to invalidate almost all of main through
// unrelated :has() selectors. Check affected nodes independently of CPU speed.
export async function checkWordStyles(w) {
  const cdp = await w.context().newCDPSession(w)
  const marks = [], updates = []
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const { name, ts, args } of value) {
      if (name.startsWith('lm-word-')) marks.push(ts)
      if (name === 'UpdateLayoutTree') updates.push([ts, args.elementCount])
    }
  })
  try {
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,blink.user_timing',
      transferMode: 'ReportEvents'
    })
    let size
    try {
      size = await w.evaluate(() => {
        for (const parent of ['.playpage', '.fx-screen']) {
          const word = document.querySelector(parent + ' .lyric-scroll .line.now .word')
          const child = document.createElement('span')
          void word.offsetWidth
          performance.mark('lm-word-start')
          word.append(child)
          void word.offsetWidth
          child.remove()
          void word.offsetWidth
          performance.mark('lm-word-end')
        }
        return document.querySelectorAll('main *').length
      })
    } finally {
      const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
      await cdp.send('Tracing.end')
      await complete
    }
    marks.sort((a, b) => a - b)
    assert.equal(marks.length, 4)
    const counts = [0, 2].map(i => updates.filter(([t]) => t >= marks[i] && t < marks[i + 1]).map(x => x[1]))
    console.log('word style', JSON.stringify({ size, counts }))
    for (const group of counts) {
      assert.ok(group.length >= 2 && group.some(n => n > 0))
      assert.ok(Math.max(...group) < size / 2, 'Changing one word restyled most of the application')
    }
  } finally {
    await cdp.detach()
  }
}

// Trace only short interactions. Never persist traces (they can include
// file names and text). Keep just numeric timing and our own phase names.
export async function traceActions(runner, run = scenarios, rolling = false) {
  const cdp = await runner.w.context().newCDPSession(runner.w)
  const keys = new Map([
    ['LayerTreeHost::WaitForCommitCompletion', 'commitWait'],
    ['RasterDecoderImpl::DoEndRasterCHROMIUM::Flush', 'raster'],
    ['RasterTask', 'tile'],
    ['Paint', 'paint'],
    ['Layerize', 'layers'],
    ['PrePaint', 'prePaint'],
    ['FunctionCall', 'script'],
    ['Commit', 'commit'],
    ['DrawFrame', 'draw'],
    ['Display::DrawAndSwap', 'swap'],
    ['LayerTreeHostImpl::DrawLayers', 'drawLayers'],
    ['ProxyImpl::ScheduledActionCommit', 'apply'],
    ['MajorGC', 'gc'],
    ['FireAnimationFrame', 'callback'],
    ['EventDispatch', 'input'],
    ['UpdateLayoutTree', 'style'],
    ['Layout', 'layout']
  ])
  const phases = [], work = [], gaps = []
  const cadence = []
  const frameStages = new Map([
    ['Scheduler::BeginImplFrame', 'impl'],
    ['ProxyMain::BeginMainFrame', 'main'],
    ['ProxyImpl::ScheduledActionSendBeginMainFrame', 'send'],
    ['LayerTreeHostImpl::DrawLayers', 'draw'],
    ['Display::DrawAndSwap', 'swap']
  ])
  let renderer
  let first = Infinity
  let thread
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const { name, ts, dur, tid, pid } of value) {
      if (rolling && ts > 0 && dur > 0) first = Math.min(first, ts)
      if (name.startsWith('lm-stop:')) {
        thread = tid
        renderer = pid
        phases.push([ts - Number(name.slice(8)), 'start'], [ts, 'song'])
      } else if (name.startsWith('lm-probe:')) {
        thread = tid
        phases.push([ts, name.slice(9)])
      }
      if (name.startsWith('lm-gap:')) gaps.push([ts, Number(name.slice(7))])
      const stage = frameStages.get(name)
      if (stage) cadence.push([ts, stage, pid])
      const key = keys.get(name)
      if (key && dur > 0) work.push([ts, key, dur, tid])
    }
  })
  try {
    await cdp.send('Tracing.start', {
      categories: '-*,devtools.timeline,blink.user_timing,gpu,cc' + (rolling ? ',viz' : ''),
      options: rolling ? 'record-continuously' : 'record-until-full',
      transferMode: 'ReportEvents'
    })
    try {
      await run(runner)
    } finally {
      const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
      await cdp.send('Tracing.end')
      await complete
    }
    // Renderer work must belong to the measured page. Raster threads are
    // shared, so their activity only establishes temporal overlap.
    const shared = new Set(['tile', 'raster', 'draw', 'drawLayers', 'swap', 'apply'])
    const events = work.filter(([, kind, , tid]) => tid === thread || shared.has(kind))
    function maxima(start, end) {
      const worst = {}
      for (const [at, kind, dur] of events) {
        const overlap = Math.min(at + dur, end) - Math.max(start, at)
        if (overlap > 0) worst[kind] = Math.max(worst[kind] ?? 0, Math.round(overlap / 100) / 10)
      }
      return worst
    }
    function stages(start, end) {
      const counts = {}
      for (const [at, stage, pid] of cadence) {
        if (at < start || at >= end || (pid !== renderer && stage !== 'swap')) continue
        counts[stage] = (counts[stage] ?? 0) + 1
      }
      return counts
    }
    let start
    for (const [end, label] of phases.sort((a, b) => a[0] - b[0])) {
      if (label === 'start') {
        start = end
        continue
      }
      if (start == null) continue
      if (rolling) console.log('trace retained seconds', +((end - Math.max(first, start)) / 1e6).toFixed(2))
      console.log('trace max ms', label, JSON.stringify(maxima(start, end)))
      if (label === 'song') {
        console.log('trace stages', JSON.stringify(stages(start, end)))
        for (const kind of ['callback', 'commitWait']) {
          const durations = events
            .filter(([at, key, us]) => key === kind && at < end && at + us > start)
            .map(([at, , us]) => Math.min(end, at + us) - Math.max(start, at))
            .sort((a, b) => a - b)
          console.log('trace', kind, JSON.stringify({
            count: durations.length, over8: durations.filter(us => us >= 8000).length,
            p99: Math.round((durations[Math.ceil(durations.length * 0.99) - 1] ?? 0) / 10) / 100,
            totalMs: Math.round(durations.reduce((sum, us) => sum + us, 0) / 1000)
          }))
        }
        for (const [at, us] of gaps.sort((a, b) => b[1] - a[1]).slice(0, 10))
          console.log('trace gap', JSON.stringify({
            second: +((at - start) / 1e6).toFixed(2), ms: Math.round(us / 1000), ...maxima(at - us, at),
            stages: stages(at - us, at)
          }))
      }
      start = undefined
    }
    assert.ok(phases.length && events.length && start == null, 'Missing Chromium interaction trace')
  } finally {
    await cdp.detach()
  }
}

export async function scenarios({ ids, w, app, state, play, send, seek, open, measure, click }) {
  const { s, target, anchor } = await play(ids[0])
  assert.ok(target && ids.length >= 2)
  const near = target.startTime + 0.08
  const front = () =>
    w.evaluate(() => {
      const read = (el) => {
        const row = el.querySelector('.line[aria-current]')
        return [
          row?.dataset.index,
          row?.querySelector('[data-voice=lead] .word[data-front]')?.style.getPropertyValue('--progress')
        ]
      }
      const preview = document.querySelector('.fx-screen .lyric-scroll')
      const player = document.querySelector('.playpage .lyric-scroll')
      return {
        time: +document.querySelector('#audio-system').dataset.clock,
        row: read(player),
        draft: preview && read(preview),
        seeking: !!player.dataset.seeking,
        springs: player.querySelectorAll('.line.now').length
          ? [...player.querySelectorAll('.line.now')].flatMap((el) => el.getAnimations()).length
          : 0
      }
    })
  const begin = async () =>
    w.evaluate(() => {
      performance.mark('lm-probe:start')
      const frames = []
      let prev = performance.now()
      let id
      function tick() {
        const t = performance.now()
        frames.push(t - prev)
        prev = t
        id = requestAnimationFrame(tick)
      }
      id = requestAnimationFrame(tick)
      window.endProbe = (label) => {
        performance.mark('lm-probe:' + label)
        cancelAnimationFrame(id)
        delete window.endProbe
        return {
          count: frames.length,
          worst: Math.round(Math.max(...frames)),
          over33: frames.filter((x) => x > 33.33).length
        }
      }
    })
  const report = async (label) =>
    console.log(
      label,
      JSON.stringify(await front()),
      JSON.stringify(await w.evaluate(name => window.endProbe(name), label))
    )
  const rail = w.locator('.seek-rail input:visible').first()
  const drag = async (fraction) => {
    const rect = await rail.boundingBox()
    assert.ok(rect?.width > 50)
    const y = rect.y + rect.height / 2
    await w.mouse.move(rect.x + rect.width * (1 - fraction), y)
    await begin()
    await w.mouse.down()
    await w.mouse.move(rect.x + rect.width * fraction, y, { steps: 24 })
    // Sample the last painted pointer position; the release is verified
    // independently against the decoder clock below.
    await w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const value = Number(await rail.inputValue())
    const shown = await front()
    await w.mouse.up()
    await w.waitForFunction(
      (target) => Math.abs(+document.querySelector('#audio-system').dataset.clock - target) < 1,
      value
    )
    await w.waitForTimeout(180)
    await report('drag')
    const after = await front()
    console.log('seek', value, shown.row[0], after.row[0])
    if (!(await state()).playing) assert.equal(shown.row[0], after.row[0])
    assert.ok(Math.abs(after.time - value) < 1 && !after.seeking)
  }
  await drag(0.87)
  await drag(0.22)
  await send({ type: 'toggle' })
  await w.waitForTimeout(450)
  await drag(0.68)
  // Cancel a rapid reversal before release. No queued frame may resurrect
  // a stale scrub after the escape or after the next track takes ownership.
  const rect = await rail.boundingBox()
  const point = (fraction) => w.mouse.move(rect.x + rect.width * fraction, rect.y + rect.height / 2)
  const previous = await front()
  await point(0.8)
  await w.mouse.down()
  await point(0.12)
  await point(0.42)
  await w.keyboard.press('Escape')
  await w.mouse.up()
  await w.waitForTimeout(180)
  const restored = await front()
  assert.deepEqual(restored.row, previous.row)
  assert.ok(Math.abs(restored.time - previous.time) < 0.05)
  assert.equal(await w.locator('.playpage [data-scrubbing]').count(), 0)
  console.log('PASS cancelled scrub, no stale seek')
  await send({ type: 'toggle' })
  await open()
  await seek(near)
  await w.waitForTimeout(240)
  await begin()
  await send({ type: 'toggle' })
  await w.waitForTimeout(400)
  const frozen = await front()
  await w.waitForTimeout(720)
  const paused = await front()
  console.log('freeze', JSON.stringify({ frozen, paused }))
  await report('pause')
  await begin()
  await seek(near - 18)
  await w.waitForTimeout(300)
  await report('paused seek')
  const pending = await front()
  assert.notEqual(pending.row[0], paused.row[0])
  await click('继续预览')
  await w.waitForTimeout(420)
  const audition = await front()
  assert.deepEqual(pending.row, audition.row)
  assert.notDeepEqual(pending.draft, audition.draft)
  await begin()
  await send({ type: 'toggle' })
  await w.waitForTimeout(720)
  await report('resume')
  const resumed = await front()
  assert.equal(await w.locator('.fx-sample small').innerText(), '跟随播放')
  assert.ok(resumed.time > pending.time + 0.35)
  await begin()
  for (const t of [near, near - 20, near + 10, near]) {
    await seek(t)
    await w.waitForTimeout(90)
  }
  await w.waitForTimeout(420)
  await report('rapid')
  const after = await front()
  assert.ok(Math.abs(after.time - near) < 1.5 && !after.seeking)
  assert.deepEqual(after.row, after.draft)
  // Reuse the live session just as the controls do. The original scenario
  // above also exercises repeated state reads across the automation bridge.
  const session = (await state()).session
  await begin()
  const burst = await w.evaluate(async ({ session, near }) => {
    const list = document.querySelector('.playpage .lyric-scroll')
    const times = [near - 20, near + 10, near - 20, near]
    const accepted = []
    const sent = []
    const off = window.light.onSeek(event => accepted.push(event.time))
    const start = performance.now()
    try {
      for (const time of times) {
        sent.push(Math.round(performance.now() - start))
        await window.light.send({ type: 'seek', time, session })
        await new Promise(resolve => setTimeout(resolve, 90))
      }
      await window.light.send({ type: 'seek', time: near - 30, session: session + 1 })
      await new Promise(resolve => setTimeout(resolve, 240))
      return { times, accepted, sent, mounted: list.isConnected }
    } finally {
      off()
    }
  }, { session, near })
  await report('burst')
  console.log('burst dispatch ms', burst.sent)
  assert.deepEqual(burst.accepted, burst.times)
  assert.ok(burst.mounted)
  const settled = await front()
  assert.ok(Math.abs(settled.time - near) < 1.5 && !settled.seeking && !settled.springs)
  assert.deepEqual(settled.row, settled.draft)
  // A seek inside a newly focused phrase does not change the anchor.
  // Exercise it before its entrance has time to finish naturally.
  const cue = s.lines[anchor]
  if (anchor > 0 && cue.time > 1 && near - cue.time > 0.35) {
    await seek(cue.time - 0.45)
    const result = await w.evaluate(async ({ session, near, anchor }) => {
      const roots = ['.playpage', '.fx-screen'].map(prefix => document.querySelector(prefix + ' .lyric-scroll'))
      const entering = () => roots.some(list => list.querySelector('.line[aria-current] .line-body')
        ?.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running'))
      const atCue = () => roots.every(el => el.querySelector('.line[aria-current]')?.dataset.index === String(anchor))
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
      const limit = performance.now() + 2500
      while (!(atCue() && entering()) && performance.now() < limit) await frame()
      if (!(atCue() && entering())) return 'missing entrance'
      const seen = new Set()
      const observer = new MutationObserver(records => {
        for (const { target } of records) seen.add(target)
      })
      for (const root of roots) observer.observe(root, { attributeFilter: ['data-seeking'] })
      try {
        await window.light.send({ type: 'seek', time: near, session })
        while ((seen.size < 2 || roots.some(el => el.hasAttribute('data-seeking'))) && performance.now() < limit)
          await frame()
        if (seen.size < 2 || roots.some(el => el.hasAttribute('data-seeking'))) return 'incomplete seek'
        if (!atCue() || entering()) return 'stale focus'
        return 'settled'
      } finally {
        observer.disconnect()
      }
    }, { session, near, anchor })
    assert.equal(result, 'settled')
    console.log('PASS same-line seek interrupted the focus transition')
  }
  await w.evaluate(() => {
    let demo = false
    const label = document.querySelector('.fx-sample > span')
    const observer = new MutationObserver(() => {
      if (['示例歌词', 'Sample lyrics'].includes(label.textContent)) demo = true
    })
    observer.observe(label, { subtree: true, characterData: true, childList: true })
    window.finishPreviewCheck = () => {
      observer.disconnect()
      delete window.finishPreviewCheck
      return demo
    }
  })
  for (const id of [ids[1], ids[0]]) {
    await begin()
    const session = (await state()).session
    await play(id)
    await w.waitForFunction(
      () => document.querySelector('.fx-screen .line') && document.querySelector('.playpage .line')
    )
    await report('switch')
    assert.notEqual((await state()).session, session)
    const score = await measure(1050)
    console.log('switch sync', JSON.stringify(score))
    assert.equal(score.overlap, 100)
  }
  assert.equal(await w.evaluate(() => window.finishPreviewCheck()), false, 'Sample lyrics flashed during switch')
  // During a track change the session can precede the sidecar. A subsequent
  // seek must still mark and release both of the newly mounted readers.
  await w.evaluate(() => {
    const lists = ['.playpage', '.fx-screen'].map(root => document.querySelector(root + ' .lyric-scroll'))
    const marked = new Set()
    const observer = new MutationObserver(records => {
      for (const record of records) marked.add(record.target)
    })
    for (const el of lists) observer.observe(el, { attributeFilter: ['data-seeking'] })
    window.finishSeekCheck = () => {
      observer.disconnect()
      delete window.finishSeekCheck
      return lists.every(el => el.isConnected && marked.has(el) && !el.hasAttribute('data-seeking'))
    }
  })
  await seek(near)
  await w.waitForFunction(t => Math.abs(+document.querySelector('#audio-system').dataset.clock - t) < 1, near)
  await w.evaluate(() => new Promise(resolve => requestAnimationFrame(() =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)))))
  assert.ok(await w.evaluate(() => window.finishSeekCheck()), 'Missing seek marker on new reader')
  console.log('PASS forward seek on both replacement readers')
  assert.equal(await w.locator('.fx-screen .stamp').count(), 0)
  assert.ok(await w.locator('.playpage .stamp').count())
  assert.deepEqual(frozen.row, frozen.draft)
  assert.deepEqual(frozen.row, paused.row)
  assert.deepEqual(frozen.draft, paused.draft)
  assert.deepEqual(pending.row, pending.draft)
  assert.deepEqual(resumed.row, resumed.draft)
  assert.deepEqual(after.row, after.draft)
  const layout = async (width, height, covered) => {
    await app.evaluate(({ BrowserWindow }, [width, height]) => {
      BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main'))
        .setContentSize(width, height)
    }, [width, height])
    await w.waitForFunction(covered => {
      const list = document.querySelector('.playpage .lyric-scroll')
      const studio = document.querySelector('.fx-screen .lyric-scroll')
      return list && studio && list.hasAttribute('data-covered') === covered &&
        getComputedStyle(list).visibility === (covered ? 'hidden' : 'visible') &&
        getComputedStyle(studio).visibility === 'visible'
    }, covered)
    const sample = await measure(800)
    assert.equal(sample.overlap, 100)
    console.log('PASS reader visibility', width, height, covered)
  }
  await layout(1056, 680, true)
  await layout(1920, 1080, false)
  await layout(1056, 680, true)
  await w.locator('.fx-close').click()
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.ok(await w.locator('.playpage .lyric-scroll').isVisible())
  assert.equal(await w.locator('.playpage [data-covered]').count(), 0)
}
