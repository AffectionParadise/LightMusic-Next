import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { checkHoverContrast } from './hover-contrast.mjs'
const dir = mkdtempSync(join(tmpdir(), 'next-sound-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/sound-next')
mkdirSync(shots, { recursive: true })
const id = '9'.repeat(64)
const path = join(dir, id + '.wav')
const wav = Buffer.alloc(44100 * 2 * 60 + 44)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(44100, 24)
wav.writeUInt32LE(88200, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
for (let i = 0; i < 44100 * 60; i++)
  wav.writeInt16LE(Math.round(950 * Math.sin((440 * Math.PI * 2 * i) / 44100)), 44 + i * 2)
writeFileSync(path, wav)
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: '440 Hz',
        artist: 'Test',
        duration: 60,
        qualityChecked: true
      }
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    queue: [{ key: 'entry', id }],
    current: 'entry',
    time: 0.2,
    prefs: {
      hotSearch: false,
      suggest: false,
      autoResume: false,
      effectsOn: true,
      theme: 'default',
      followOS: false,
      reduce: false,
      powerSave: false,
      onlineLyrics: false
    }
  })
)
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const state = () => w.evaluate(() => window.light.initial())
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const peak = async (freq) => {
    await w.waitForTimeout(350)
    await w.waitForFunction(
      (f) => Math.abs(+document.querySelector('#audio-system').dataset.peak - f) < 32,
      freq
    )
    console.log('PASS target', freq, 'measured', await w.locator('#audio-system').getAttribute('data-peak'))
  }
  const expectPrefs = (patch) =>
    w.waitForFunction(async (patch) => {
      const p = (await window.light.initial()).prefs
      return Object.entries(patch).every(([k, v]) => JSON.stringify(p[k]) === JSON.stringify(v))
    }, patch)
  const shot = async (name) => {
    await w.waitForTimeout(280)
    await w.screenshot({ path: join(shots, name + '.png') })
  }
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.waitForSelector('main')
  await send({ type: 'play', ids: [id] })
  await peak(440)
  await w.locator('.track-more').first().click()
  for (const [name, icon] of [
    ['播放工具', 'playbackTools'],
    ['歌曲信息', 'songInfo'],
    ['停止播放', 'stopPlayback']
  ]) {
    await w.getByRole('menuitem', { name, exact: true }).locator('[data-icon="' + icon + '"]').waitFor()
  }
  await w.keyboard.press('Escape')
  await click('音效')
  await w.locator('.tone-card').waitFor()
  await shot('tone-controls')
  async function checkTabMotion(id, animated) {
    const result = await w.locator('.studio-tabs').evaluate(async (nav, id) => {
      const from = nav.querySelector('[aria-pressed=true]')
      const to = nav.querySelector('[data-page=' + id + ']')
      const layout = () => [...nav.children].map((b) => [b.offsetLeft, b.offsetTop, b.offsetWidth])
      const read = () => [from, to].map((b) => {
        const line = getComputedStyle(b, '::after')
        return [Number(line.opacity), new DOMMatrix(line.transform === 'none' ? undefined : line.transform).a]
      })
      const before = layout()
      to.click()
      await new Promise(requestAnimationFrame)
      // Seek the real transitions to the same frame, including both pseudo-elements.
      const transitions = nav.getAnimations({ subtree: true })
      for (const t of transitions) t.currentTime = t.effect.getTiming().duration / 3
      const during = read()
      for (const t of transitions) t.finish()
      return { before, during, end: read(), after: layout() }
    }, id)
    assert.deepEqual(result.after, result.before, 'Selecting a tab moved its neighbors')
    assert.deepEqual(result.end.map(([opacity]) => opacity), [0, 1])
    if (animated) {
      for (const [opacity, scale] of result.during) {
        assert.ok(opacity > 0 && opacity < 1, 'Both indicators should fade')
        assert.ok(scale > 0.45 && scale < 1, 'Both indicators should scale')
      }
    } else assert.deepEqual(result.during, result.end)
  }
  const bounds = () =>
    w
      .locator('.studio-body')
      .evaluate((el) => [el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight])
  async function checkLayout(fullHeight = false) {
    const [width, contentWidth, height, contentHeight] = await bounds()
    assert(contentWidth <= width + 1, 'Horizontal overflow in effects')
    if (fullHeight && width >= 940 && height >= 565) {
      assert(contentHeight <= height + 1, 'Controls hidden below footer')
    }
    for (const row of await w
      .locator(
        '.studio-head, .studio-tabs, .studio-footer, .studio-mix, .studio-grid, .studio .setting-line'
      )
      .all()) {
      assert(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 2), await row.textContent())
    }
  }
  await checkLayout(true)
  const firstBand = w.locator('.eq-point[data-band="0"]')
  await w.waitForFunction(() => document.querySelector('.eq-output')?.getAttribute('d')?.includes('M'))
  await click('播放频谱')
  await w.locator('.eq-output').waitFor({ state: 'hidden' })
  await click('播放频谱')
  const point = await firstBand.boundingBox()
  const drag = async () => {
    await w.mouse.move(point.x + point.width / 2, point.y + point.height / 2)
    await w.mouse.down()
    await w.mouse.move(point.x + point.width / 2, point.y + point.height / 2 - 24, { steps: 4 })
    await w.waitForFunction(async () => (await window.light.initial()).prefs.eq[0] > 0)
  }
  await drag()
  await w.keyboard.press('Escape')
  await w.mouse.up()
  await expectPrefs({ eq: Array(10).fill(0) })
  await drag()
  await w.mouse.up()
  await firstBand.dblclick()
  await expectPrefs({ eq: Array(10).fill(0) })
  console.log('PASS spectrum toggle and graph editing, cancellation and reset')
  await click('升高一个半音')
  await expectPrefs({ pitch: 1, speed: 1 })
  const pitch = w.getByRole('slider', { name: '变调 · 半音' })
  const pitchNumber = w.locator('.tone-pitch .exact-readout')
  assert.equal(await pitchNumber.textContent(), '+1')
  await pitchNumber.click()
  await w.locator('.tone-pitch .exact-editor input').press('Escape')
  await pitch.press('End')
  await peak(880)
  await w.locator('.tone-rates').getByText('1.25×', { exact: true }).click()
  await expectPrefs({ pitch: 12, speed: 1.25 })
  const rate = await w.evaluate(async () => {
    const time = () => +document.querySelector('#audio-system').dataset.clock
    const start = time(),
      t = performance.now()
    await new Promise((r) => setTimeout(r, 1600))
    return (1000 * (time() - start)) / (performance.now() - t)
  })
  assert.ok(Math.abs(rate - 1.25) < 0.13, 'actual playback rate ' + rate)
  await peak(880)
  await w.locator('.tone-mode input').click()
  await peak(550)
  await expectPrefs({ pitch: 12, tape: true })
  assert.ok(await pitch.isDisabled())
  assert.ok(await pitchNumber.isDisabled())
  await w.locator('.tone-mode input').click()
  await peak(880)
  await click('均衡器预设')
  const menu = w.locator('.popup-menu.preset-menu')
  await menu.waitFor()
  await shot('tone-presets')
  assert.ok((await menu.locator('.preset-curve').first().boundingBox()).width >= 40)
  assert.equal(await menu.getByRole('menuitemradio').count(), 24)
  await menu.getByText('流行', { exact: true }).click()
  const pop = [1, 3, 2, 0, -1, 0, 2, 2, 1, 1]
  await expectPrefs({ eq: pop, pitch: 12, speed: 1.25, tape: false })
  await w.locator('.eq input').first().press('ArrowUp')
  await w.locator('.current-eq').getByText('自定义').waitFor()
  const custom = (await state()).prefs.eq
  await send({ type: 'saveEffect', id: 'My curve' })
  await click('恢复原调')
  await expectPrefs({ pitch: 0, speed: 1.25 })
  await peak(440)
  await click('参数均衡器')
  await expectPrefs({ parametric: true })
  await click('均衡器预设')
  await menu.getByText('My curve').click()
  await expectPrefs({ eq: custom, parametric: false, pitch: 0, speed: 1.25 })
  await click('均衡器预设')
  await menu.waitFor()
  await w.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await click('原速原调')
  await expectPrefs({ pitch: 0, speed: 1, tape: false, eq: custom })
  await w.mouse.move(0, 0)
  await set({ eq: [5, 3, 0, -3, -2, 1, 3, 5, 4, 2] })
  await shot('studio-dark')
  await checkHoverContrast(w.locator('.studio-done'))
  await set({ theme: 'day' })
  await shot('studio-light')
  await checkHoverContrast(w.locator('.studio-done'))
  await checkTabMotion('space', true)
  await set({ stereo: 30, room: 60, echo: 0.1, reverb: 8 })
  await shot('studio-space')
  await checkLayout(true)
  await click('重置混响')
  await expectPrefs({ stereo: 30, room: 45, echo: 0.1, reverb: 0 })
  await set({ room: 60, reverb: 8 })
  await click('动态与滤波')
  await shot('studio-dynamics')
  await checkLayout(true)
  await w.locator('.studio-body [data-pref=fir] input').click()
  const field = w.locator('.fx-taps')
  await field.fill('9,0')
  assert(await w.getByRole('button', { name: /应用系数/ }).isDisabled())
  await field.fill('1，0.25')
  await w.getByRole('button', { name: /应用系数/ }).click()
  await expectPrefs({ taps: [1, 0.25] })
  await w.locator('.studio-body [data-pref=firLatency] input[type=range]').press('ArrowRight')
  await expectPrefs({firLatency:1})
  await click('存为预设')
  await w.getByPlaceholder('预设名称').fill('试音室')
  await checkHoverContrast(w.locator('form .studio-done'))
  await click('存为预设')
  const entry = w.locator('.fx-saved').filter({ hasText: '试音室' })
  await entry.waitFor()
  await shot('studio-presets')
  await checkLayout()
  assert.equal(await entry.locator('.preset-curve').count(), 1)
  await click('恢复全部音效默认值')
  await expectPrefs({ stereo: 0, taps: [1], firLatency:0 })
  await entry.locator('button').first().click()
  await expectPrefs({ stereo: 30, room: 60, echo: 0.1, reverb: 8, taps: [1, 0.25],firLatency:1 })
  await w.locator('.tone-card').waitFor()
  await w.locator('[data-page=saved]').click()
  await click('删除音效预设 · 试音室')
  await w.locator('dialog.decision[open]').getByRole('button', { name: '删除', exact: true }).click()
  await entry.waitFor({ state: 'hidden' })
  await click('恢复全部音效默认值')
  await click('均衡与音调')
  await set({ eq: custom, language: 'en', theme: 'default' })
  console.log('PASS space, FIR validation, complete preset save, load and delete')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .setSize(700, 490)
  )
  await w.locator('.tone-card').getByText('Speed and pitch', { exact: true }).waitFor()
  await shot('tone-english')
  await checkLayout()
  await checkTabMotion('space', true)
  await set({ reduceFeedback: true })
  await w.locator('main.still-feedback').waitFor()
  await checkTabMotion('equalizer', false)
  await set({ reduceFeedback: false })
  await w.locator('main.still-feedback').waitFor({ state: 'detached' })
  console.log('PASS effects tab transitions, compact placement and reduced feedback')
  await w.locator('.effects-power input').click()
  await expectPrefs({ effectsOn: false })
  await w.locator('.studio[data-bypass=true]').waitFor()
  for (const id of ['space', 'dynamics', 'saved', 'equalizer']) {
    await w.locator('[data-page="' + id + '"]').click()
    await checkLayout()
  }
  await w.locator('.effects-power input').click()
  await expectPrefs({ effectsOn: true })
  assert.ok(
    await w
      .locator('.preset-picker')
      .evaluate(
        (el) => el.getBoundingClientRect().bottom <= el.closest('.body').getBoundingClientRect().bottom
      )
  )
  for (const el of await w
    .locator('.tone-card, .effects .body, .preset-picker, .tone-card .setting-line')
    .all())
    assert.ok(await el.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), await el.textContent())
  await set({ language: 'zh', speed: 1.5, pitch: 3 })
  await send({ type: 'playbackTools', session: (await state()).session, action: 'speed', value: 0.75 })
  await w.getByRole('slider', { name: '本曲速度' }).waitFor()
  await w.locator('.tone-rates').getByText('1.25×', { exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).tools.notes.speed === 1.25)
  await click('恢复全部音效默认值')
  await w.waitForFunction(async () => (await window.light.initial()).tools.notes.speed === 1)
  await expectPrefs({ speed: 1.5, pitch: 0, eq: Array(10).fill(0) })
  await w.keyboard.press('Escape')
  await w.locator('.tone-card').waitFor({ state: 'hidden' })
  await w.locator('.rate-button').first().click()
  await w.getByRole('menuitem', { name: '速度与变调', exact: true }).locator('[data-icon=speedPitch]').waitFor()
  await w.getByText('速度与变调', { exact: true }).click()
  await w.getByRole('slider', { name: '本曲速度' }).waitFor()
  await click('下一个预设')
  await expectPrefs({ eq: pop })
  await click('上一个预设')
  await expectPrefs({ eq: Array(10).fill(0) })
  assert.deepEqual(errors, [])
  console.log('PASS independent speed, tape, presets, custom curve recall and resets')
} finally {
  await app.close()
}
