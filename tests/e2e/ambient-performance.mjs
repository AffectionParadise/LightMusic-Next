// 手动运行，只接受本地曲库文件。先等候空闲，显式指定 --load 才会启动固定计算负载。
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { Worker } from 'node:worker_threads'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'

const args = process.argv.slice(2)
const files = args.filter(x => !x.startsWith('--'))
const load = args.includes('--load')
assert.ok(files.length, '需要本地歌曲文件')
const selectors = { main: 'main > canvas.ambient', preview: '.picture-preview canvas.ambient' }

function usage() {
  let idle = 0, total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += Object.values(times).reduce((a, b) => a + b, 0)
  }
  return { idle, total }
}
function percent(a, b) {
  return Math.round(100 * (1 - (b.idle - a.idle) / (b.total - a.total)))
}
async function waitIdle() {
  let before = usage(), last = 100
  for (let n = 1; n <= 200; n++) {
    await delay(3000)
    const now = usage()
    const busy = percent(before, now)
    if (last <= 30 && busy <= 30) return console.log('IDLE', last, busy)
    if (n % 10 === 0) console.log('WAIT', n * 3, busy)
    last = busy
    before = now
  }
  throw Error('未等到连续两段 3 秒 CPU 不超过 30% 的空闲时段')
}

// 只记录频谱读数时刻、画布提交时刻及幅度。统计不包含声卡、桌面合成及显示器延迟。
async function observe(w, duration, target, { block = 0, startLink } = {}) {
  const before = usage()
  const result = await w.evaluate(async ({ duration, selector, block, startLink }) => {
    const canvas = document.querySelector(selector)
    const ctx = canvas.getContext('2d')
    const audio = AnalyserNode.prototype
    const read = audio.getByteFrequencyData
    const scale = ctx.scale
    const fill = ctx.fillRect
    const start = performance.now()
    const draws = [], reads = [], nodes = new Set(), tiers = []
    let signal, last, alpha = 0, maxAlphaStep = 0
    audio.getByteFrequencyData = function (data) {
      read.call(this, data)
      if (this.fftSize === 1024) return
      const time = performance.now()
      nodes.add(this)
      reads.push(time)
      if (signal == null && data.some(v => v > 30)) signal = time
    }
    ctx.scale = function (x, y) {
      const time = performance.now()
      const fps = Number(canvas.dataset.linkFps)
      if (fps && tiers.at(-1)?.fps !== fps) tiers.push({ fps, ms: Math.round(time - start) })
      last = { time, zoom: (x - 1) * 100, lag: time - reads.at(-1), alpha: 0 }
      draws.push(last)
      scale.call(this, x, y)
    }
    ctx.fillRect = function (...params) {
      if (last) last.alpha = Math.max(last.alpha, this.globalAlpha * 100)
      fill.apply(this, params)
    }
    // 单独模拟渲染主线程繁忙。实际画布、频谱与时间戳均不替换。
    let frame
    function compete() {
      const end = performance.now() + block
      while (performance.now() < end) { /* 只占用本次测试窗口的一帧 */ }
      frame = requestAnimationFrame(compete)
    }
    try {
      if (startLink) await window.light.send(startLink)
      if (block) frame = requestAnimationFrame(compete)
      await new Promise(resolve => setTimeout(resolve, duration))
    } finally {
      if (frame) cancelAnimationFrame(frame)
      delete ctx.scale
      delete ctx.fillRect
      audio.getByteFrequencyData = read
    }
    const round = n => Number.isFinite(n) ? +n.toFixed(3) : null
    const gaps = [], steps = [], delays = []
    for (const [i, draw] of draws.entries()) {
      if (i) {
        gaps.push(draw.time - draws[i - 1].time)
        steps.push(Math.abs(draw.zoom - draws[i - 1].zoom))
        maxAlphaStep = Math.max(maxAlphaStep, Math.abs(draw.alpha - alpha))
      }
      alpha = draw.alpha
      if (Number.isFinite(draw.lag)) delays.push(draw.lag)
    }
    const p95 = values => round(values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1])
    const zoom = Math.max(...draws.map(d => d.zoom))
    const first = draws.find(d => d.time >= signal && d.zoom > 0.0001)
    const tenth = draws.find(d => d.time >= signal && d.zoom >= zoom * 0.1)
    return {
      scene: canvas.dataset.scene, reads: reads.length, nodes: nodes.size, draws: draws.length,
      fps: round(draws.length * 1000 / (performance.now() - start)), tiers,
      first: round(first?.time - signal), tenth: round(tenth?.time - signal), lag95: p95(delays),
      gap95: p95(gaps), maxGap: round(Math.max(...gaps)), zoom: round(zoom),
      step95: p95(steps), maxStep: round(Math.max(...steps)),
      alpha: round(Math.max(...draws.map(d => d.alpha))), maxAlphaStep: round(maxAlphaStep)
    }
  }, { duration, selector: selectors[target], block, startLink })
  return { ...result, cpu: percent(before, usage()) }
}

async function exercise(file, index) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-ambient-'))
  const path = join(profile.path, 'sample' + extname(file))
  // 先固定本轮输入，避免等候空闲期间来源目录被清理，也不把读盘时间算入启动。
  try {
    copyFileSync(file, path)
  } catch (error) {
    throw Error('无法复制本地样本 ' + index + '，' + error.code)
  }
  const { format } = await parseFile(path, { duration: true, skipCovers: true })
  assert.ok(format.duration > 60, '请选择一分钟以上的本地曲目')
  const id = 'a'.repeat(64)
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1,
    data: { [id]: { id, path, title: '联动样本', duration: format.duration, qualityChecked: true } },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    queue: [{ id, key: id }], current: id,
    prefs: {
      autoCheckUpdates: false, hotSearch: false, suggest: false, autoResume: false,
      language: 'zh', onlineLyrics: false, output: 'browser', style: 'normal',
      followSystemMotion: false, stillHome: false, spectrum: false, followOS: false
    }
  }))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  await waitIdle()
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  const workers = []
  try {
    const w = await app.firstWindow()
    const errors = []
    w.on('pageerror', e => errors.push(e.message))
    w.setDefaultTimeout(12000)
    const send = c => w.evaluate(c => window.light.send(c), c)
    const set = patch => send({ type: 'settings', patch })
    const read = () => w.evaluate(async () => {
      const { playing, session } = await window.light.initial()
      return { playing, session }
    })
    const click = name => w.getByRole('button', { name, exact: true }).first().click()
    const picture = (key, patch = {}) => ({
      type: 'picture', key, value: {
        source: 'gradient', texture: 'linear', motion: 'audio', hue: 0, brightness: 100, saturation: 100,
        blur: 0, shade: 25, strength: 100, zoom: 100, fade: 0, linkAmount: 100, fps: 60,
        linkStyle: 'blend', linkResponse: 'balanced', ...patch
      }
    })
    const report = async (name, duration, options = {}) => {
      const data = await observe(w, duration, options.target ?? 'main', options)
      console.log(index, name, JSON.stringify(data))
      return data
    }
    const run = async (name, scene, patch = {}, target = 'main') => {
      await send(picture(scene, { ...patch, motion: 'still' }))
      const surface = w.locator(selectors[target] + '[data-scene=' + scene + ']')
      await surface.waitFor({ state: 'visible' })
      await w.waitForFunction(selector => !document.querySelector(selector)?.dataset.linked, selectors[target])
      await send({ type: 'seek', session: (await read()).session, time: 30 })
      await w.waitForTimeout(650)
      const data = await report(name, 5000, { target, startLink: picture(scene, patch) })
      assert.equal(data.scene, scene)
      assert.ok(data.nodes === 1 && data.reads > 10 && data.draws > 10, name)
      assert.ok(data.zoom <= 1.901 && data.alpha <= 26.01, name)
      if (patch.linkStyle !== 'glow') assert.ok(data.zoom > 0 && data.first !== null, name)
      if (patch.linkStyle !== 'pulse') assert.ok(data.alpha > 0, name)
      return data
    }
    await w.locator('main').waitFor()
    await w.keyboard.press('Escape')
    await send({ type: 'toggle' })
    await w.waitForFunction(async () => (await window.light.initial()).playing)
    await w.waitForTimeout(1100)
    const hint = w.locator('.qs-player')
    if (await hint.isVisible()) await hint.getByRole('button', { name: '完成', exact: true }).click()
    console.log('SAMPLE', index, Math.round(format.duration), format.sampleRate)
    await run('home', 'home')
    await click('设置')
    await w.locator('.pref-grid nav [data-page="themes"]').click()
    const controls = w.locator('.picture-link-controls')
    await controls.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const preview = await report('preview', 3500, { target: 'preview' })
    assert.ok(preview.nodes === 1 && preview.zoom > 0 && preview.alpha > 0)
    await w.keyboard.press('Escape')
    await w.locator('.pref-grid').waitFor({ state: 'hidden' })
    await click('打开播放页')
    await run('player', 'player')
    await run('smooth', 'player', { linkResponse: 'smooth' })
    await run('fast', 'player', { linkResponse: 'fast' })
    await run('fluid', 'player', { texture: 'fluid' })
    await set({ style: 'sonnet' })
    await run('visual', 'visual')
    await set({ style: 'normal', powerSave: true })
    const eco = await run('saving', 'player')
    assert.ok(eco.fps <= 13)
    await set({ powerSave: false })
    await send({ type: 'toggle' })
    await w.waitForTimeout(3300)
    const paused = await report('pause', 600)
    assert.equal(paused.reads + paused.draws, 0)
    await send({ type: 'toggle' })
    const resumed = await report('resume', 2200)
    assert.ok(resumed.reads > 10 && resumed.zoom > 0)
    if (load) {
      // 固定计算线程与持续阻塞渲染帧分开测。线程只活在本轮，退出前等待全部终止。
      await send({ type: 'toggle' })
      await waitIdle()
      await send({ type: 'toggle' })
      for (let i = 0; i < Math.min(15, Math.max(1, cpus().length - 2)); i++) {
        workers.push(new Worker(`
          const deadline = Date.now() + 30000
          let x = 1
          while (Date.now() < deadline)
            for (let i = 0; i < 100000; i++) x = Math.sin(x) + 1
        `, { eval: true }))
      }
      console.log('LOAD', workers.length)
      await run('busy', 'player')
      await Promise.all(workers.map(worker => worker.terminate()))
      workers.length = 0
      await report('unloaded', 4200)
      const slow = await report('blocked', 5500, { block: 71 })
      const normal = await report('recovered', 5200)
      assert.ok(slow.tiers.some(t => t.fps === 15))
      assert.equal(slow.tiers.at(-1)?.fps, 15)
      assert.ok(slow.tiers.length <= 2)
      assert.equal(normal.tiers.at(-1)?.fps, 30)
    }
    assert.equal((await read()).playing, true)
    assert.deepEqual(errors, [])
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()))
    await app.close()
  }
}
for (const [index, file] of files.entries()) {
  await exercise(file, index + 1)
}
