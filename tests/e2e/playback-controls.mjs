import { _electron as electron } from 'playwright'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'lightmusic-controls-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const duration = 16,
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
  for (let i = 0; i < rate * duration; i++) {
    const t = i / rate
    const kick = 15500 * Math.sin(2 * Math.PI * 80 * t) * Math.exp(-28 * (t % 0.5))
    data.writeInt16LE(Math.round(10000 * Math.sin(t * 2 * Math.PI * frequency) + kick), 44 + i * 2)
  }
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
    bpm: 120,
    qualityChecked: true
  }
}

mkdirSync(join(dir, 'media-cache'))
const tracks = ids.map((id, i) => {
  const art = readFileSync(resolve('resources/theme/images', i ? 'deepSea.jpg' : 'autumn.jpg'))
  const name = createHash('sha256').update(art).digest('hex') + '.jpeg'
  writeFileSync(join(dir, 'media-cache', name), art)
  return { ...tone(id, 440 * (i + 1)), cover: 'light://cover/' + name, coverChecked: true }
})
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/playback-controls')
mkdirSync(shots, { recursive: true })
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    queue: ids.map((id, i) => ({ key: 'item-' + i, id })),
    current: 'item-0',
    time: 0,
    prefs: {
      mode: 102,
      autoResume: false,
      hotSearch: false,
      suggest: false,
      followSystemMotion: false,
      reduce: false,
      reduceFeedback: false,
      followOS: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'], env })
let app = await launch()
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(9000)
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(() => window.light.initial())
  const set = (patch) => send({ type: 'settings', patch })
  const page = w.locator('.pref-page')
  const tab = w.locator('.pref-grid nav [data-page="playback"]')
  const open = () => w.getByRole('button', { name: '设置', exact: true }).first().click()
  const snap = async (name) => {
    await w.waitForTimeout(400)
    await w.screenshot({ path: join(shots, name + '.png') })
  }
  await set({
    transition: 'crossfade',
    crossfadeSeconds: 7,
    adaptiveMix: true,
    mixCard: true,
    mixRing: true,
    smartTarget: -16,
    smartGain: true,
    replay: true,
    pauseFadeMs: 145,
    resumeFadeMs: 170,
    smoothPause: true,
    stopFadeMs: 390,
    fadeStop: true,
    preventDisplaySleep: true,
    queuePlacement: 'insert',
    transcodeFallback: false
  })
  await open()
  await tab.click()
  await page.getByText('3 小节 · 6 s', { exact: true }).waitFor()
  await snap('playback-control')
  await page.getByText('智能混音', { exact: true }).first().click()
  await page.locator('[data-pref="mixMax"]').waitFor()
  const gpu = page.locator('[data-pref=mixGpu] input'),
    device = page.locator('[data-pref=mixAdapter] select')
  const adapters = (await state()).mixDevices || []
  await gpu.click()
  await device.waitFor({ state: 'detached' })
  await gpu.click()
  await device.waitFor({ state: 'attached' })
  const choice = adapters.at(-1)?.id || ''
  if (choice) {
    await device.selectOption(choice)
    assert.equal((await state()).prefs.mixAdapter, choice)
    await device.selectOption('')
    await device.selectOption(choice)
  }
  console.log(
    'Adapter choices',
    adapters.map((d) => d.index)
  )
  await page.getByText('DJ', { exact: true }).click()
  assert.equal((await state()).prefs.mixStyle, 'dj')
  await page.locator('[data-pref="mixStretch"] input').first().click()
  await page.locator('[data-pref="mixDeviation"]').waitFor({ state: 'hidden' })
  await page.locator('[data-pref="mixStretch"] input').first().click()
  await page.locator('[data-pref="mixDeviation"]').waitFor()
  await snap('automix')
  await set({ transition: 'crossfade' })
  await page.getByText('3 小节 · 6 s', { exact: true }).waitFor()
  await page.locator('.playback-route button').first().click()
  assert.equal(await page.getAttribute('data-page'), 'output')
  await tab.click()
  await page.locator('.playback-route button').last().click()
  assert.equal(await page.getAttribute('data-page'), 'engine')
  await tab.click()
  await page.locator('.playback-jump').click()
  assert.equal(await page.getAttribute('data-page'), 'sources')
  await tab.click()
  const search = w.locator('.pref-search input')
  await search.fill('停止淡出')
  await search.press('Enter')
  await page.locator('[data-pref="stopFadeMs"]').waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  })
  await set({ theme: 'day', language: 'en' })
  await tab.click()
  await page.getByText('3 bars · 6 s', { exact: true }).waitFor()
  await snap('playback-compact')
  await page.getByText('AutoMix', { exact: true }).first().click()
  const location = join(dir, 'models-test')
  mkdirSync(location)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path], canceled: false })
  }, location)
  await page.getByText('Choose folder', { exact: true }).click()
  await page.getByText('models-test', { exact: true }).waitFor()
  await page.getByText('Use default', { exact: true }).click()
  await page.getByText('Default model folder', { exact: true }).waitFor()
  await set({ mixKeyModel: true })
  await page.locator('[data-pref="mixThreads"]').waitFor()
  await page.locator('[data-pref="mixSuspend"] input').click()
  await page.locator('[data-pref="mixThreads"]').waitFor({ state: 'hidden' })
  await page.locator('[data-pref="mixSuspend"] input').click()
  await page.locator('[data-pref="mixThreads"]').waitFor()
  const host = page.locator('[data-pref=mixMirror] select')
  await host.selectOption('https://huggingface.co')
  assert.equal((await state()).prefs.mixMirror, 'https://huggingface.co')
  await page.getByText('Custom mirror', { exact: true }).click()
  await page.getByLabel('Mirror URL').fill('http://localhost')
  const apply = page.locator('.mix-custom > button.pill')
  assert.equal(await apply.isDisabled(), true)
  const mirror = page.getByLabel('Mirror URL')
  await page.locator('.mix-custom .field-clear').click()
  assert.ok(await mirror.evaluate((el) => !el.value && el === document.activeElement))
  await mirror.pressSequentially('https://example.org/models/')
  assert.equal(await mirror.inputValue(), 'https://example.org/models/')
  await apply.click()
  assert.equal((await state()).prefs.mixMirror, 'https://example.org/models')
  await host.selectOption('https://hf-mirror.com')
  await page.getByText('Custom mirror', { exact: true }).click()
  await page.locator('.mix-download').scrollIntoViewIfNeeded()
  if (process.env.LIGHTMUSIC_TEST_MIX_MODEL) {
    const file = join(dir, 'AutoMix', 'skey.onnx')
    mkdirSync(join(dir, 'AutoMix'), { recursive: true })
    writeFileSync(file, 'invalid')
    await page.getByText('Verify and download', { exact: true }).click()
    const until = async (...expected) => {
      const end = Date.now() + 65000
      while (Date.now() < end) {
        const status = (await state()).mixInstall
        if (expected.includes(status?.state)) return status
        await w.waitForTimeout(100)
      }
      throw Error('Model install timeout')
    }
    await until('invalid')
    const { unlinkSync } = await import('node:fs')
    assert.equal(readFileSync(file, 'utf8'), 'invalid')
    unlinkSync(file)
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, process.env.LIGHTMUSIC_TEST_MIX_MODEL)
    await page.getByText('Import files', { exact: true }).click()
    const status = await until('error', 'done')
    console.log('Installer', status)
    assert.equal(status.state, 'done')
    assert.deepEqual(readFileSync(file), readFileSync(process.env.LIGHTMUSIC_TEST_MIX_MODEL))
    await app.evaluate(({ dialog }, location) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [location] })
    }, location)
    await page.getByText('Copy and switch folder', { exact: true }).click()
    await page.getByText('models-test', { exact: true }).waitFor()
    await until('done')
    assert.deepEqual(readFileSync(join(location, 'skey.onnx')), readFileSync(file))
    await page.getByRole('button', { name: 'Verify or get S-KEY' }).click()
    await until('done')
    await app.evaluate(({ shell }) => {
      shell.trashItem = async (path) => {
        globalThis.mixTrashTest = path
      }
    })
    await page.getByRole('button', { name: 'Remove S-KEY' }).click()
    const prompt = w.locator('dialog.decision[open]')
    await prompt.getByText('S-KEY', { exact: true }).waitFor()
    await prompt.locator('[data-answer="cancel"]').click()
    await prompt.waitFor({ state: 'hidden' })
    assert.equal(await app.evaluate(() => globalThis.mixTrashTest), undefined)
    await page.getByRole('button', { name: 'Remove S-KEY' }).click()
    await prompt.locator('[data-answer="confirm"]').click()
    for (let i = 0; i < 25 && !(await app.evaluate(() => globalThis.mixTrashTest)); i++)
      await w.waitForTimeout(100)
    assert.equal(await app.evaluate(() => globalThis.mixTrashTest), join(location, 'skey.onnx'))
    await page.getByText('Use default', { exact: true }).click()
    await page.getByText('Default model folder', { exact: true }).waitFor()
    await set({ mixThreads: 2 })
    await send({ type: 'play', ids, index: 0 })
    const deadline = Date.now() + 13000
    while (Date.now() < deadline && !(await state()).autoMix?.models?.includes('S-KEY'))
      await w.waitForTimeout(90)
    const decision = (await state()).autoMix
    console.log('Electron worker', decision?.status, decision?.models)
    assert.deepEqual(decision?.models, ['S-KEY'])
    await send({ type: 'stop' })
  }
  await snap('automix-compact')
  assert.equal(await page.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
  await set({ mixKeyModel: false, transition: 'crossfade' })
  assert.equal(await page.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
  await w.getByRole('button', { name: 'Done', exact: true }).first().click()
  await send({ type: 'play', ids, index: 0 })
  await w.waitForFunction(async () => (await window.light.initial()).time > 0.4)
  assert.equal((await state()).displayAwake, true)
  await send({ type: 'toggle' })
  assert.equal((await state()).displayAwake, false)
  await w.waitForTimeout(220)
  await send({ type: 'toggle' })
  await send({ type: 'seek', time: 8.5, session: (await state()).session })
  await w.locator('.playback-mix-ring').waitFor()
  const result = await state()
  assert.equal(result.transitionFrom, result.session - 1)
  assert.equal(result.current, 'item-1')
  const cues = w.locator('.playback-mix-ring, .dock-card .playback-mix-card')
  assert.equal(await cues.count(), 2)
  const inspect = () => cues.evaluateAll((nodes) => nodes.map((el) => {
    const rim = el.firstElementChild
    const head = getComputedStyle(rim.lastElementChild)
    const trail = getComputedStyle(rim.firstElementChild)
    return {
      duration: el.getAnimations()[0].effect.getComputedTiming().duration,
      head: head.stroke,
      distance: head.strokeDashoffset,
      trail: trail.strokeDashoffset,
      dash: trail.strokeDasharray.match(/[\d.]+/g)?.map(Number),
      path: rim.firstElementChild.getTotalLength(),
      from: el.style.getPropertyValue('--mix-from'),
      to: el.style.getPropertyValue('--mix-to'),
      color: getComputedStyle(el).color,
      halo: getComputedStyle(rim).filter,
      light: getComputedStyle(rim).opacity,
      pointer: getComputedStyle(el).pointerEvents
    }
  }))
  const before = await inspect()
  await snap('mix-beams')
  const after = await inspect()
  assert.equal(after.length, 2)
  for (const [i, cue] of after.entries()) {
    assert.notEqual(cue.head, 'none')
    assert.ok(cue.duration > 5300 && cue.duration <= 6000)
    assert.ok(cue.path > 100)
    assert.ok(cue.dash[0] >= 185 && cue.dash[0] <= 396)
    assert.ok(Math.abs(cue.dash[0] + cue.dash[1] - 1000) < 0.01)
    assert.ok(Number(cue.light) > 0.6)
    assert.notEqual(cue.distance, before[i].distance)
    assert.notEqual(cue.distance, cue.trail)
    assert.equal(cue.pointer, 'none')
  }
  const trace = await w.locator('.playback-mix-card').evaluate((card) => {
    const svg = card.firstElementChild
    const head = svg.lastElementChild, tail = svg.firstElementChild
    const perimeter = head.getTotalLength()
    const period = Number(getComputedStyle(svg).getPropertyValue('--beam-period'))
    const points = []
    for (let i = 0; i < 32; i++) {
      const phase = i / 32
      svg.style.setProperty('--beam-travel', String(period * phase))
      const at = (offset) => head.getPointAtLength(((phase + offset + 1) % 1) * perimeter)
      points.push([head.isPointInStroke(at(0)), tail.isPointInStroke(at(-0.1)), tail.isPointInStroke(at(0.5))])
    }
    svg.style.removeProperty('--beam-travel')
    return points
  })
  assert.ok(trace.every(([head, trail, opposite]) => head && trail && !opposite), JSON.stringify(trace))
  const beats = await w.evaluate(async () => {
    const el = document.querySelector('.playback-mix-card')
    const start = performance.now()
    const readings = []
    while (performance.now() - start < 1100) {
      await new Promise(requestAnimationFrame)
      const read = (name) => Number(el.style.getPropertyValue('--beam-' + name))
      readings.push([read('travel'), read('length'), read('light')])
    }
    return readings
  })
  // 重叠前半段持续增强，此处的下降沿可区分实际底鼓响应与只看进度的包络。
  assert.ok(beats.every(([x], i) => !i || x >= beats[i - 1][0]))
  assert.ok(beats.some(([, length, light], i) =>
    beats.slice(0, i).some(([, l, b]) => l > length + 15 && b > light + 0.025)))
  await set({ theme: 'default', language: 'zh' })
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main')).setSize(1120, 720)
  })
  await snap('mix-beams-dark')
  await w.waitForFunction(() => {
    const el = document.querySelector('.playback-mix-ring')
    return el?.style.getPropertyValue('--mix-to') && el.style.getPropertyValue('--mix-from') &&
      parseFloat(getComputedStyle(el).getPropertyValue('--mix-progress')) > 60
  })
  const tinted = await inspect()
  assert.equal(tinted.length, 2)
  assert.notEqual(tinted[0].from, tinted[0].to)
  assert.equal(tinted[0].color, tinted[1].color)
  for (const [i, cue] of tinted.entries()) {
    assert.notEqual(cue.color, after[i].color)
    assert.notEqual(cue.halo, after[i].halo)
    assert.match(cue.halo, /drop-shadow/)
  }
  await snap('mix-beams-incoming')
  assert.equal(await cues.count(), 2)
  assert.ok(await w.locator('.playback-mix-card').evaluate((el) => {
    const rim = el.getBoundingClientRect()
    const song = el.parentElement.getBoundingClientRect()
    const actions = document.querySelector('.dock-card .now-actions').getBoundingClientRect()
    return rim.left < song.left && rim.right > song.right && rim.right < actions.left
  }))
  await w.keyboard.press('Shift')
  await w.locator('.playback-mix-ring').waitFor({ state: 'detached' })
  assert.equal(await cues.count(), 0)
  assert.equal((await state()).playing, true)
  const start = Date.now()
  await send({ type: 'stop' })
  assert.ok(Date.now() - start >= 390)
  assert.equal((await state()).displayAwake, false)
  assert.deepEqual(errors, [])
  await set({ transition: 'automix', mixDeviation: 7 })
  await app.close()
  app = await launch()
  const restarted = await app.firstWindow()
  await restarted.waitForSelector('main')
  const p = await restarted.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(p.mixAdapter, choice)
  assert.equal(p.mixGpu, true)
  assert.deepEqual([p.transition, p.mixStyle, p.mixDeviation], ['automix', 'dj', 7])
  assert.deepEqual(
    [p.smartTarget, p.adaptiveMix, p.stopFadeMs, p.queuePlacement, p.transcodeFallback],
    [-16, true, 390, 'insert', false]
  )
  console.log(
    'PASS adaptive overlap, cue dismissal, display lock, stop ramp, navigation, narrow layout and persistence',
    after[0].duration
  )
} finally {
  await app.close()
}
