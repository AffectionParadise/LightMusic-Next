import assert from 'node:assert/strict'

// Both tracks carry exactly the same original repeating musical phrases.
// Only the first supplies timed lyrics. Exercise the actual Web Audio clock.
export function repeatedAudio(pcm, rate) {
  const notes = [262, 392, 523, 659, 330, 247, 440, 494, 196, 523, 294, 587, 392, 740]
  for (let i = 0; i < pcm.length / 2; i++) {
    const t = i / rate
    const bar = t >= 26 ? t - 26 : t - 6
    const phase = t * Math.PI * 2
    let value = 550 * Math.sin(phase * 133) + 340 * Math.sin(phase * 275)
    if (bar >= 0 && bar < 14) {
      const f = notes[Math.floor(bar)]
      for (let n = 1; n <= 7; n++) value += (Math.sin(phase * f * n) * 3700) / Math.sqrt(n)
      value += 2800 * Math.sin(phase * 80) * (0.5 + 0.5 * Math.cos(phase * 2))
    }
    pcm.writeInt16LE(Math.round(value), i * 2)
  }
}
export const repeatedLyrics = [
  '[00:00]天边刚亮起微光',
  '[00:06]把星光装进背包',
  '[00:10]跨过风吹的海岸',
  '[00:14]下一站就要天亮',
  '[00:20]我们慢慢停下脚步',
  '[00:26]把星光装进背包！',
  '[00:30]跨过风吹的海岸',
  '[00:34]下一站就要天亮',
  '[00:40]沿途开满鲜花',
  '[00:50]故事到这里结束'
].join('\n')
export async function playChorusSample({ app, w, read, send, snap, earlyTest }) {
  // Diagnose an unavailable audio sink separately from missed section matches.
  await app.evaluate(({ ipcMain }) => {
    const stats = (globalThis.chorusTest = {})
    ipcMain.on('clock', (_, c) => {
      const seconds = (stats[c.session] ??= [])
      const index = Math.floor(c.time)
      seconds[index] = Math.max(
        seconds[index] ?? 0,
        Math.round(c.bins.reduce((a, b) => a + b, 0) / c.bins.length)
      )
    })
  })
  const set = (patch) => send({ type: 'settings', patch })
  const parts = w.locator('footer .song-sections')
  const by = (kind) => parts.locator('[data-estimate="' + kind + '"]')
  const waitKind = async (kind) => {
    try {
      await by(kind).first().waitFor({ timeout: 48000 })
    } catch (error) {
      const s = await read()
      console.log(
        kind,
        'clock',
        s.session,
        s.time,
        s.playing,
        'spectrum',
        JSON.stringify(await app.evaluate(() => globalThis.chorusTest))
      )
      throw error
    }
    const s = await read()
    console.log(kind, 'at', s.time, 'intervals', JSON.stringify(s.songSections))
    assert.equal(s.songSections.length, 2)
    for (const [i, t] of [6, 26].entries()) assert.ok(Math.abs(s.songSections[i].start - t) <= 1)
    const rail = w.locator('footer .seek-rail')
    const box = await rail.boundingBox()
    await w.mouse.move(box.x + box.width * 0.21, box.y + box.height / 2)
    const tip = rail.locator('.tip[data-section="chorus"]')
    await tip.waitFor()
    assert.match(await tip.innerText(), /推测副歌/)
    await tip.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
    await snap('chorus-' + kind)
    await w.mouse.move(12, 20)
  }
  if (earlyTest) {
    assert.equal((await read()).prefs.preAnalyzeChorus, true)
    if ((await read()).playing) await send({ type: 'toggle' })
    await waitKind('combined')
    assert.ok((await read()).time < 6)
    await set({ preAnalyzeChorus: false })
    await by('lyrics').first().waitFor()
    await w.locator('[data-track="秋日回声"]').dblclick()
    await parts.waitFor({ state: 'detached' })
    if ((await read()).playing) await send({ type: 'toggle' })
    await set({ preAnalyzeChorus: true })
    await waitKind('audio')
    const s = await read()
    assert.ok(!s.playing && s.time < 6)
    assert.deepEqual(
      s.songSections.map((p) => p.end),
      [20, 40]
    )
    await set({ chorusAudio: false })
    await parts.waitFor({ state: 'detached' })
    console.log('PASS paused early detection, with and without lyrics, setting changes')
    return
  }
  await waitKind('lyrics')
  const session = (await read()).session
  await set({ autoDetectChorus: false })
  await parts.waitFor({ state: 'detached' })
  await set({ autoDetectChorus: true, showChorus: false })
  assert.equal((await read()).songSections, undefined)
  await set({ showChorus: true })
  await by('lyrics').first().waitFor()
  assert.equal((await read()).session, session)
  await waitKind('combined')
  assert.match(await w.locator('footer .seek-rail input').getAttribute('aria-description'), /推测副歌/)
  await set({ chorusAudio: false })
  await by('lyrics').first().waitFor()
  await set({ chorusAudio: true })
  await w.locator('[data-track="秋日回声"]').dblclick()
  await parts.waitFor({ state: 'detached' })
  await waitKind('audio')
  // Read the clock again after the complete phrase, not the first estimate
  // published while the phrase is still playing.
  const deadline = Date.now() + 7000
  let state = await read()
  while (state.time < 42 && Date.now() < deadline) {
    await w.waitForTimeout(100)
    state = await read()
  }
  assert.ok(state.time >= 42)
  const final = state.songSections
  console.log('audio at', state.time, JSON.stringify(final))
  assert.ok(Math.abs(final[0].end - 20) <= 1 && Math.abs(final[1].end - 40) <= 1)
  await set({ showChorus: false })
  await parts.waitFor({ state: 'detached' })
  console.log(
    'PASS timed repeats, live audio corroboration, audio-only detection, settings and track change'
  )
}
