// 无参数时只测合成信号。两个本地文件按原速完整播放，--load 开启独立的固定负载对照。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { parseFile } from 'music-metadata'
import { percent, startLoad, stopLoad, usage, waitIdle } from '../helpers/ambient-load.mjs'
import { observeAmbient, summarize } from '../helpers/ambient-observer.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'
import { spectrumTrack } from './spectrum-ui.mjs'

const args = process.argv.slice(2)
const files = args.filter(x => !x.startsWith('--'))
const local = files.length === 2
const full = local || args.includes('--natural')
const load = args.includes('--load')
assert.ok(local || (!files.length && !load))
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-ambient-full-'))
const data = {}
const ids = ['a'.repeat(64), 'b'.repeat(64)]
for (const [i, id] of ids.entries()) {
  const path = join(profile.path, i + (local ? extname(files[i]) : '.wav'))
  if (local) {
    try {
      copyFileSync(files[i], path)
    } catch (e) {
      throw Error('本地样本无法读取 ' + e.code)
    }
  } else {
    const bytes = guideWave(75 + i)
    spectrumTrack(bytes.subarray(44), 44100)
    writeFileSync(path, bytes)
  }
  const { format } = await parseFile(path, { duration: true, skipCovers: true })
  assert.ok(format.duration > 60)
  data[id] = { id, path, duration: format.duration, title: '联动测试' + i, qualityChecked: true }
}
const duration = data[ids[0]].duration
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map(id => ({ id, key: id })), current: ids[0],
  prefs: {
    language: 'zh', autoCheckUpdates: false, hotSearch: false, suggest: false,
    autoResume: false, onlineLyrics: false, output: 'browser', style: 'normal', spectrum: false,
    mode: 100, transition: 'normal', followSystemMotion: false, followOS: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
if (local) await waitIdle()
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
const workers = []
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  w.setDefaultTimeout(12000)
  await w.addInitScript(observeAmbient)
  await w.reload()
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  const click = name => w.getByRole('button', { name, exact: true }).first().click()
  const send = c => w.evaluate(c => window.light.send(c), c)
  const toggle = () => send({ type: 'toggle' })
  const seek = time => w.evaluate(async time => {
    const { session } = await window.light.initial()
    await window.light.send({ type: 'seek', session, time })
  }, time)
  const running = () => w.waitForFunction(() => window.ambientTrace.player()?.currentTime > 0)
  const preview = w.locator('.picture-preview canvas.ambient[data-scene=player][data-linked]')
  const open = async () => {
    await click('歌词选项')
    await w.getByRole('menuitem', { name: '背景', exact: true }).click()
    await preview.waitFor()
    await preview.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await w.locator('main > canvas.ambient[data-scene=player][data-linked]').waitFor()
    await w.waitForTimeout(600)
  }
  let start
  const begin = async (delay = 0) => {
    start = usage()
    await w.evaluate(ms => window.ambientTrace.start(ms), delay)
  }
  const finish = async label => {
    const trace = await w.evaluate(() => window.ambientTrace.finish())
    const result = summarize(trace)
    console.log(label, JSON.stringify({ cpu: percent(start, usage()), ...result }))
    assert.ok(result.inFlight <= 1 && !result.events.some(e => e[0] === 'error'), label)
    assert.ok(result.page.count > 2, label)
    if (label !== 'drag') assert.ok(result.preview.count > 2, label)
    return result
  }
  await send({ type: 'picture', key: 'player', value: {
    source: 'gradient', texture: 'fluid', motion: 'audio', hue: 0, saturation: 100, brightness: 100,
    blur: 0, shade: 25, strength: 100, zoom: 100, fade: 200, linkAmount: 100, fps: 60
  } })
  await click('打开播放页')
  await open()
  if (load) {
    startLoad(workers, Math.ceil(duration * 1000) + 90000)
    await Promise.all(workers.map(worker => once(worker, 'online')))
    await w.waitForTimeout(1000)
  }
  console.log('BEGIN', duration, load)
  if (full) await begin()
  await toggle()
  await running()
  if (full) {
    await w.waitForFunction(() => window.ambientTrace.ended(), null, {
      polling: 250, timeout: Math.ceil(duration * 1000) + 18000
    })
    const stats = await finish('whole')
    const ended = stats.events.filter(e => e[0] === 'ended')
    assert.equal(ended.length, 1)
    assert.ok(Math.abs(ended[0][2] - duration) < 0.2)
    assert.ok(stats.elapsed > (duration - 0.3) * 1000)
    assert.ok(stats.nodes === 1 && !stats.page.blanks && !stats.preview.blanks)
    await w.waitForFunction(async () => !(await window.light.initial()).playing, null, { polling: 200 })
    await toggle()
    await running()
  }
  await seek(30)
  await w.waitForTimeout(750)
  await begin()
  await w.waitForTimeout(2200)
  const steady = await finish('dual')
  assert.equal(steady.nodes, 1)
  assert.ok(steady.reads <= Math.max(steady.page.count, steady.preview.count) + 2)
  await begin()
  for (const time of [12, 37, 15, 31, 20, 35]) {
    await seek(time)
    await w.waitForTimeout(100)
  }
  await w.waitForFunction(() => Math.abs(window.ambientTrace.player()?.currentTime - 35) < 1.5)
  await w.waitForTimeout(600)
  const seeks = await finish('seek')
  assert.equal(seeks.events.filter(e => e[0] === 'ack').length, 6)
  await begin()
  await toggle()
  await w.waitForTimeout(3400)
  await w.evaluate(() => window.ambientTrace.mark('resume'))
  await toggle()
  await running()
  await w.waitForTimeout(1000)
  await finish('pause')
  await begin()
  for (const type of ['next', 'previous']) {
    await w.evaluate(type => window.ambientTrace.mark(type), type)
    await send({ type })
    await w.waitForFunction(async id => {
      const s = await window.light.initial()
      return s.playing && s.queue.find(item => item.key === s.current)?.id === id && s.startedSession === s.session
    }, ids[Number(type === 'next')], { polling: 100 })
    await running()
    await w.waitForTimeout(1200)
  }
  const change = await finish('switch')
  await w.keyboard.press('Escape')
  await preview.waitFor({ state: 'detached' })
  const rail = w.locator('.seek-rail input:visible').first()
  await rail.waitFor()
  await w.waitForTimeout(500)
  await begin()
  for (const ratio of [0.65, 0.24]) {
    const rect = await rail.boundingBox()
    const y = rect.y + rect.height / 2
    await w.mouse.move(rect.x + rect.width / 2, y)
    await w.mouse.down()
    await w.locator('.seek-rail input[data-dragging]').first().waitFor()
    const knob = await rail.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--knob')))
    assert.ok(knob > 0 && knob < rect.width)
    await w.mouse.move(rect.x + knob / 2 + (rect.width - knob) * ratio, y, { steps: 12 })
    const position = Number(await rail.inputValue())
    assert.ok(Math.abs(position - ratio * duration) < 2)
    await w.mouse.up()
    await w.waitForFunction(t => Math.abs(window.ambientTrace.player()?.currentTime - t) < 1, position)
    await w.waitForTimeout(500)
  }
  const drag = await finish('drag')
  assert.equal(drag.events.filter(e => e[0] === 'ack').length, 2)
  await stopLoad(workers)
  if (load) {
    await open()
    await begin()
    await w.waitForTimeout(4200)
    await finish('unloaded')
    // 单独验证两块画布一起遇到持续长帧时的降档与恢复，不计入整曲或计算负载。
    await begin()
    await w.evaluate(async () => {
      const end = performance.now() + 5500
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame)
        const until = performance.now() + 71
        while (performance.now() < until) { /* 模拟渲染线程的连续长任务 */ }
      }
    })
    const blocked = await finish('blocked')
    await begin()
    await w.waitForTimeout(5200)
    const recovered = await finish('recovered')
    for (const side of ['page', 'preview']) {
      assert.equal(blocked[side].tiers.at(-1)?.[0], 15)
      assert.ok(blocked[side].tiers.length <= 2)
      assert.equal(recovered[side].tiers.at(-1)?.[0], 30)
    }
  }
  if (!local) {
    await open()
    await begin(155)
    await w.waitForTimeout(1800)
    const slow = await finish('delayed')
    assert.ok(slow.page.count > 20 && slow.preview.count > 20)
  }
  assert.equal(change.workers, 0)
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  await stopLoad(workers)
  await app.close()
}
