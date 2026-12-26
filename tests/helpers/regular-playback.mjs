import assert from 'node:assert/strict'

// Aggregate performance data only. No media, lyric text or source URLs leave the page.
async function observe(w, seconds, together) {
  return w.evaluate(
    async ({ seconds, together }) => {
      const audio = document.querySelector('#audio-system').dataset
      const list = document.querySelector('.playpage .lyric-scroll')
      const preview = together && document.querySelector('.fx-screen .lyric-scroll')
      const session = audio.session
      if (together && !preview) throw new Error('Live preview is missing')
      const start = performance.now()
      const startTime = +audio.clock
      const frames = [],
        gaps = [],
        stalls = [],
        slow = [],
        long = []
      let rows = 0,
        aligned = 0,
        pairs = 0,
        wrong = 0,
        holds = 0,
        stale = 0,
        signals = 0
      let checkpoint = 45
      let before = 0,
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
            ])
          ])
        }
      })
      obs.observe({ type: 'long-animation-frame' })
      while (audio.session === session && performance.now() - start < (seconds + 15) * 1000) {
        await new Promise(requestAnimationFrame)
        const now = performance.now()
        if (audio.session !== session) break
        const t = +audio.clock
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
        const row = list.querySelector('.line[aria-current]')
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
          if (ms > 33.33)
            slow.push([
              +t.toFixed(2),
              Math.round(ms),
              id !== last ? 'change' : now - switched < 1000 ? 'wave' : 'steady',
              !!held
            ])
        }
        if (current === word && current && parseFloat(progress) > 0 && parseFloat(progress) < 100) {
          if (progress === value) stale++
          else {
            gaps.push(now - changeAt)
            if (now - changeAt > 50) stalls.push([+t.toFixed(2), Math.round(now - changeAt)])
          }
        }
        if (word !== current || progress !== value) changeAt = now
        if (preview && id) {
          const other = preview.querySelector('.line[aria-current]')
          if (other?.dataset.index !== id) wrong++
          else {
            aligned++
            const b = other.querySelector('[data-voice=lead] .word[data-front]')
            if (current && b && current.textContent === b.textContent) {
              pairs++
              if (Math.abs(parseFloat(value) - parseFloat(b.style.getPropertyValue('--progress'))) > 0.01)
                wrong++
            }
          }
        }
        word = current
        progress = value
        last = id
        before = now
        if (max > seconds - 0.3 && now - changeAt > 2000 && !list.classList.contains('playing')) break
      }
      obs.disconnect()
      const stats = (values) => {
        values.sort((a, b) => a - b)
        return [0.95, 0.99, 0.999, 1].map(
          (p) => +(values[Math.ceil(values.length * p) - 1] || 0).toFixed(1)
        )
      }
      return {
        startTime,
        max,
        wall: Math.round((performance.now() - start) / 1000),
        signals,
        samples: frames.length,
        rows,
        holds,
        aligned,
        pairs,
        wrong,
        stale,
        frames: stats(frames),
        gaps: stats(gaps),
        over33: slow.length,
        over50: frames.filter((ms) => ms >= 50).length,
        byEvent: ['change', 'wave', 'steady'].map((key) => slow.filter((s) => s[2] === key).length),
        slow: slow.sort((a, b) => b[1] - a[1]).slice(0, 15),
        stalls: stalls.slice(0, 10),
        long: long.slice(0, 10)
      }
    },
    { seconds, together }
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
  console.log('whole', JSON.stringify(r))
  assert.ok(
    r.startTime < 1 && r.max > s.duration - 0.6 && r.wall >= s.duration - 1 && r.signals > s.duration
  )
  assert.ok(!r.wrong && (!together || r.pairs > 0))
}

export async function scenarios({ ids, w, state, play, send, seek, open, measure, click }) {
  const { target } = await play(ids[0])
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
      window.endProbe = () => {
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
      JSON.stringify(await w.evaluate(() => window.endProbe()))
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
  assert.deepEqual(frozen.row, frozen.draft)
  assert.deepEqual(frozen.row, paused.row)
  assert.deepEqual(frozen.draft, paused.draft)
  assert.deepEqual(pending.row, pending.draft)
  assert.deepEqual(resumed.row, resumed.draft)
  assert.deepEqual(after.row, after.draft)
}
