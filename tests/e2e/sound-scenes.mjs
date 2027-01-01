import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const root = mkdtempSync(join(tmpdir(), 'next-scene-'))
const shots = resolve('.scratch/runs/scenes')
mkdirSync(shots, { recursive: true })
const id = 'a'.repeat(64)
const path = join(root, id + '.wav')
const wav = Buffer.alloc(48000 * 2 * 90 + 44)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(48000, 24)
wav.writeUInt32LE(96000, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
for (let i = 44; i < wav.length; i += 2)
  wav.writeInt16LE(Math.round(3500 * Math.sin((Math.PI * 125 * (i - 44)) / 48000)), i)
writeFileSync(path, wav)
writeFileSync(
  join(root, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: '125 Hz',
        artist: 'Synthetic',
        duration: 90,
        qualityChecked: true
      }
    },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    queue: [{ id, key: 'entry' }],
    current: 'entry',
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      effectsOn: true,
      output: 'browser',
      theme: 'default',
      followOS: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: root, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const app = await launch()
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const set = (patch) => send({ type: 'settings', patch })
const expectPrefs = (patch) =>
  w.waitForFunction(async (patch) => {
    const p = (await window.light.initial()).prefs
    return Object.entries(patch).every(([k, v]) => JSON.stringify(p[k]) === JSON.stringify(v))
  }, patch)
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const tab = (name) => w.locator('.studio-tabs [data-page=' + name + ']').click()
const scene = (id) => w.locator('.scene-page [data-scene="' + id + '"]').click()
const snap = async (name) => {
  await w.waitForTimeout(260)
  await w.screenshot({ path: join(shots, name + '.png') })
  assert.deepEqual(
    await w
      .locator(
        '.studio-tabs,.studio-body,.scene-page,.studio-grid,.ear-chart,.fx-module,.setting-line,.listen-grid button,.studio-footer'
      )
      .evaluateAll((nodes) =>
        nodes
          .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 2)
          .map((n) => n.className || n.textContent)
      ),
    []
  )
}
// 在场景返回与直达通路之后，于限幅器处测量双声道。
async function meter() {
  await w.waitForTimeout(360)
  return w.evaluate(() =>
    window.meters.map((m) => {
      const a = new Float32Array(4096)
      m.getFloatTimeDomainData(a)
      return Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)
    })
  )
}
try {
  await w.locator('main').waitFor()
  await send({ type: 'play', ids: [id] })
  await w.waitForFunction(() => Math.abs(+document.querySelector('#audio-system').dataset.peak - 125) < 32)
  await w.evaluate(() => {
    const link = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      const result = link.apply(this, args)
      if (this instanceof AudioWorkletNode && args[0] instanceof DynamicsCompressorNode) {
        window.sceneNode = this
        if (window.meters) return result
        const ctx = this.context,
          split = ctx.createChannelSplitter(2)
        link.call(args[0], split)
        window.meters = [0, 1].map((ch) => {
          const m = ctx.createAnalyser()
          m.fftSize = 4096
          link.call(split, m, ch)
          return m
        })
      }
      return result
    }
  })
  await click('音效')
  await tab('scenes')
  await scene('deep')
  await w.waitForFunction(() => window.meters?.length === 2)
  const bass = await meter()
  await snap('scenes')
  assert.ok(
    await w
      .locator('.studio-body')
      .evaluate((n) => n.clientWidth < 920 || n.clientHeight < 545 || n.scrollHeight <= n.clientHeight + 2)
  )
  await w.locator('.effects-power input').click()
  await expectPrefs({ effectsOn: false })
  const flat = await meter()
  assert.ok(flat[0] > 0.02 && bass[0] > flat[0] * 1.18, JSON.stringify({ bass, flat }))
  await w.locator('.effects-power input').click()
  await expectPrefs({ effectsOn: true })
  const before = await w.evaluate(() => window.light.initial())
  // 返回通路静音未必触发错误。即使渲染进程尚未处理 processorerror，原信号也须到达限幅器。
  await w.evaluate(() => window.sceneNode.disconnect())
  const bypass = await meter()
  assert.ok(bypass.every((level, i) => Math.abs(level - flat[i]) < 0.005), JSON.stringify({ bypass, flat }))
  await w.evaluate(() => window.sceneNode.dispatchEvent(new Event('processorerror')))
  await w.locator('.listen-alert').waitFor()
  await scene('off')
  await w.locator('.listen-alert').waitFor({ state: 'hidden' })
  await scene('deep')
  const recovered = await meter()
  assert.ok(recovered.every((level, i) => level > flat[i] * 1.18), JSON.stringify({ recovered, flat }))

  await w.evaluate(() => {
    window.sceneNode.dispatchEvent(new ErrorEvent('error'))
    window.sceneNode.dispatchEvent(new Event('processorerror'))
  })
  await w.locator('.listen-alert').waitFor()
  await scene('cinema')
  await w.locator('.listen-alert').waitFor({ state: 'hidden' })
  const suspend = () => w.evaluate(() => window.meters[0].context.suspend())
  await suspend()
  await scene('auto')
  await w.waitForFunction(() => window.meters[0].context.state === 'running')
  const position = await w.evaluate(async () => (await window.light.initial()).time)
  await w.waitForFunction((t) => +document.querySelector('#audio-system').dataset.clock > t + 0.25, position)
  // 模拟时钟停止但状态仍为 running 的驱动。只替换状态标志，时钟和音频都是真实的。
  const frozenAt = await w.evaluate(async () => {
    const ctx = window.meters[0].context
    Object.defineProperty(ctx, 'state', { value: 'running', configurable: true })
    await ctx.suspend()
    return ctx.currentTime
  })
  await w.waitForFunction((t) => window.meters[0].context.currentTime > t + 0.25, frozenAt)
  await w.evaluate(() => { delete window.meters[0].context.state })
  const after = await w.evaluate(() => window.light.initial())
  assert.equal(after.session, before.session)
  assert.ok(after.playing && !after.error && position >= before.time)
  assert.ok((await meter()).every((level) => level > 0.02))

  await send({ type: 'toggle' })
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  await suspend()
  await scene('hall')
  await w.waitForTimeout(320)
  assert.equal(await w.evaluate(() => window.meters[0].context.state), 'suspended')
  assert.equal(await w.evaluate(async () => (await window.light.initial()).playing), false)
  await send({ type: 'toggle' })
  await w.waitForFunction(() => window.meters[0].context.state === 'running')
  assert.ok((await meter()).every((level) => level > 0.02))
  console.log('PASS silent scene return, processor error, context interruption, frozen clock and explicit pause')
  const items = await w.locator('.scene-page [data-scene]').all()
  assert.equal(items.length, 19)
  for (const item of items) {
    await item.click()
    await expectPrefs({ soundScene: await item.getAttribute('data-scene') })
    assert.equal(await item.getAttribute('aria-pressed'), 'true')
  }
  await scene('cinema')
  await w.locator('[data-pref=fidelity] input[type=range]').press('End')
  await expectPrefs({ fidelity: 100 })
  await click('重置当前场景')
  await expectPrefs({ fidelity: 38 })
  await w.locator('[data-pref=reverb] input[type=range]').press('ArrowRight')
  await expectPrefs({ reverb: 1 })
  await tab('space')
  assert.equal(await w.locator('[data-pref=reverb] input[type=range]').inputValue(), '1')
  await tab('scenes')
  await click('重置共用调节')
  await scene('off')
  await expectPrefs({ reverb: 0, subBass: 0, fidelity: 0 })
  console.log('PASS 18 scene selections, shared reverb, reset, real 125 Hz RMS', { flat, bass })
  await tab('acoustics')
  await click('入耳式')
  await expectPrefs({ deviceVoice: 'buds' })
  await click('入耳式')
  await expectPrefs({ deviceVoice: 'flat' })
  await click('创建耳纹')
  assert.ok(await w.getByRole('button', { name: '对比试听' }).isDisabled())
  await send({ type: 'toggle' })
  const slider = w.locator('.ear-editor input[type=range]')
  await slider.press('End')
  await click('对比试听')
  await w.getByRole('button', { name: '停止试听' }).waitFor()
  await w.getByRole('button', { name: '对比试听' }).waitFor()
  await w.locator('.ear-row button').nth(6).click()
  await slider.press('Home')
  await snap('personal')
  assert.ok(
    await w
      .locator('.ear-row button')
      .evaluateAll((nodes) =>
        nodes.every(
          (n) =>
            n.querySelector('i').getBoundingClientRect().bottom <
            n.querySelector('span').getBoundingClientRect().top
        )
      )
  )
  await click('保存耳纹')
  const earCurve = [4, 0, 0, 0, 0, 0, -4, 0, 0, 0, 0, 0]
  await expectPrefs({ earEnabled: true, earCurve })
  await send({ type: 'toggle' })
  await w.waitForFunction(() => window.light.initial().then((v) => v.playing))
  await w.waitForTimeout(600)
  const split = await meter()
  assert.ok(split[0] > split[1] * 2 && split[1] > 0.01, JSON.stringify(split))
  await click('编辑耳纹')
  await slider.press('Home')
  await click('取消')
  await expectPrefs({ earCurve })
  await click('桌面近场')
  await tab('scenes')
  await scene('cinema')
  await click('存为预设')
  await w.getByPlaceholder('预设名称').fill('Test')
  await click('存为预设')
  await w.locator('.fx-saved').first().waitFor()
  await click('恢复全部音效默认值')
  await expectPrefs({ soundScene: 'off', earEnabled: false, deviceVoice: 'flat', earCurve })
  await w.locator('.fx-saved button').first().click()
  await expectPrefs({ soundScene: 'cinema', deviceVoice: 'flat', earEnabled: false, earCurve })
  await tab('acoustics')
  await w.locator('[data-pref=earEnabled] input').click()
  await click('书架音箱')
  await expectPrefs({ earEnabled: true, deviceVoice: 'shelf' })
  console.log('PASS calibration, real left and right RMS, independent preset restore', split)
  const main = await app.browserWindow(w)
  await main.evaluate((win) => win.setContentSize(690, 490))
  await set({ theme: 'day', language: 'en', reduce: true })
  await click('Edit curve')
  await snap('ear-small')
  await tab('scenes')
  await snap('scenes-small')
  // 长名称换行时，按钮本身可能没有溢出，但末尾的勾选标记会压进文字区域。
  await main.evaluate((win) => win.webContents.setZoomFactor(2))
  await w.waitForFunction(() => innerWidth <= 360)
  for (const [language, id, text] of [['en', 'speaker', 'Wide speakers'], ['zh', 'cinema', '虚拟 5.1 环绕']]) {
    await set({ language })
    const option = w.locator(`.listen-grid [data-scene="${id}"]`).filter({ hasText: text })
    await option.click()
    await option.locator('svg:last-child').waitFor()
    const gaps = await option.evaluate((button) => {
      const [icon, title, check] = [...button.children].map((el) => el.getBoundingClientRect())
      return [title.left - icon.right, check.left - title.right]
    })
    assert.ok(gaps.every((gap) => gap >= 3), text + ' ' + gaps)
  }
  await main.evaluate((win) => win.webContents.setZoomFactor(1))
  await set({ language: 'en' })
  await expectPrefs({ soundScene: 'cinema', language: 'en' })
  await w.keyboard.press('Escape')
  await w.locator('.studio').waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
} catch (e) {
  await w.screenshot({ path: join(shots, 'failed.png') }).catch(() => {})
  console.log(errors)
  throw e
} finally {
  await app.close()
}
const restart = await launch()
try {
  const win = await restart.firstWindow()
  await win.locator('main').waitFor()
  const p = await win.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(p.soundScene, 'cinema')
  assert.equal(p.earEnabled, true)
  assert.equal(p.deviceVoice, 'shelf')
  assert.equal(p.earCurve[6], -4)
  await win.getByRole('button', { name: 'Effects', exact: true }).first().click()
  await win.locator('.studio-tabs [data-page=acoustics]').click()
  await win.getByRole('button', { name: 'Clear curve', exact: true }).click()
  await win.getByRole('button', { name: 'Confirm deletion', exact: true }).click()
  await win.waitForFunction(async () => {
    const p = (await window.light.initial()).prefs
    return !p.earEnabled && p.earCurve.every((v) => v === 0)
  })
  console.log('PASS bilingual narrow layout, restart and clearing personal tuning')
  // 观察实际 DSP 后分析器。先让最后一次连接失败，再验证运行中的主处理器出错时相同的旁路。
  win.on('pageerror', (e) => errors.push(e.message))
  await win.addInitScript(() => {
    const link = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      if (this instanceof AudioWorkletNode && args[0] instanceof AnalyserNode) {
        window.master = this
        window.outputMeter = args[0]
        if (!sessionStorage.getItem('masterLinked')) {
          sessionStorage.setItem('masterLinked', 'yes')
          window.linkFailed = true
          throw new DOMException('Test connection failure', 'InvalidAccessError')
        }
      }
      return link.apply(this, args)
    }
  })
  for (const startup of [true, false]) {
    await win.reload()
    await win.waitForFunction(() => !!window.outputMeter)
    assert.equal(await win.evaluate(() => !!window.linkFailed), startup)
    await win.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), id)
    // 重载时曲库状态可能还保留旧位置。两次读数前均须确认当前上下文已产出样本。
    await win.waitForFunction(() =>
      window.outputMeter.context.currentTime > 0.45 && +document.querySelector('#audio-system').dataset.clock > 0.45
    )
    const start = await win.evaluate(async () => {
      const state = await window.light.initial()
      return { session: state.session, time: state.time, render: window.outputMeter.context.currentTime }
    })
    if (!startup) await win.evaluate(() => window.master.dispatchEvent(new Event('processorerror')))
    await win.evaluate(() => window.light.send({ type: 'settings', patch: { subBass: 60, compress: true } }))
    await win.waitForFunction(
      ({ time, render }) => window.outputMeter.context.currentTime > render + 0.45 &&
        +document.querySelector('#audio-system').dataset.clock > time + 0.45,
      start
    )
    const level = await win.evaluate(() => {
      const samples = new Float32Array(window.outputMeter.fftSize)
      window.outputMeter.getFloatTimeDomainData(samples)
      return Math.max(...samples)
    })
    assert.ok(level > 0.03, 'lost master audio after ' + (startup ? 'connection failure' : 'processor error'))
    const end = await win.evaluate(() => window.light.initial())
    assert.ok(end.playing && !end.error && end.session === start.session)
  }
  assert.deepEqual(errors, [])
  console.log('PASS master DSP connection failure and live error keep the same session audible')
} finally {
  await restart.close()
}
