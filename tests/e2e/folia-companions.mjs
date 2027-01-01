import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

import { ownApplication } from '../helpers/electron-session.mjs'
import { companionArgs, stageFiles } from '../helpers/lyric-companion-files.mjs'
import { graphics, monitor, hasStageDraw, liziLoadState, traceEmbeddedStartup } from '../helpers/folia-gpu.mjs'
import { companionHost, companionStage, sampleCompanion } from '../helpers/folia-companion-sample.mjs'
import { verifyMachine } from '../helpers/folia-machine.mjs'
import { needsWebGL2 } from '../../src/folia/graphics.ts'

// 静音数据只提供音频时钟。各副轨刻意错开分界点，避免主词的进度碰巧通过检查。
function silence() {
  const data = Buffer.alloc(44 + 44100 * 2 * 24)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(44100, 24)
  data.writeUInt32LE(88200, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  return data
}

// 固定初版清单。禁止从当前目录过滤，以免丢失的动效被静默跳过。
const ids = JSON.parse(readFileSync(new URL('../fixtures/folia-57.json', import.meta.url), 'utf8'))
assert.equal(ids.length, 57)
assert.equal(new Set(ids).size, 57)
const plainModes = new Set(['tune', 'lumiere', 'hanabi', 'machi', 'metaphor'])
const webglModes = ids.filter(id => needsWebGL2.has(id) || plainModes.has(id))
assert.equal(webglModes.length, 17)
const intelOnly = process.argv.includes('--intel-mac')
const long = {
  kana: 'そらとやま'.repeat(12),
  romanization: Array(12).fill('sora to yama').join(' '),
  translation: '天空与高山'.repeat(12)
}
const ttml =
  '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:tts="http://www.w3.org/ns/ttml#styling" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"><body><div>' +
  '<p begin="1s" end="5s">' +
  '<span begin="1s" end="5s" tts:ruby="container"><span tts:ruby="base">空</span>' +
  '<span tts:ruby="textContainer"><span begin="1s" end="2s" tts:ruby="text">そ</span>' +
  '<span begin="2s" end="5s" tts:ruby="text">ら</span></span></span>' +
  '<span ttm:role="x-roman"><span begin="1s" end="3s">so</span><span begin="3s" end="5s">ra</span></span>' +
  '<span ttm:role="x-translation"><span begin="1s" end="4s">天</span><span begin="4s" end="5s">空</span></span>' +
  '</p><p begin="6s" end="20s">' +
  '<span begin="6s" end="20s" tts:ruby="container"><span tts:ruby="base">山</span>' +
  '<span tts:ruby="textContainer"><span begin="6s" end="7s" tts:ruby="text">や</span>' +
  '<span begin="7s" end="20s" tts:ruby="text">ま</span></span></span>' +
  '<span ttm:role="x-roman"><span begin="6s" end="7.5s">ya</span><span begin="7.5s" end="20s">ma</span></span>' +
  '<span ttm:role="x-translation"><span begin="6s" end="8s">高</span><span begin="8s" end="20s">山</span></span>' +
  '</p><p begin="21s" end="23.5s">' +
  '<span begin="21s" end="23.5s" tts:ruby="container"><span tts:ruby="base">空と山</span>' +
  '<span tts:ruby="text">' + long.kana + '</span></span>' +
  '<span ttm:role="x-roman">' + long.romanization + '</span>' +
  '<span ttm:role="x-translation">' + long.translation + '</span>' +
  '</p></div></body></tt>'

// 此函数在播放器内的真实舞台文档中执行，检查文字的实际布局和每个音节的着色进度。
function inspectStage({ id, requested, time, moving, baseline, plain, input, rechecked, started = Date.now() }) {
  const stage = document.querySelector('#stage')
  const rendered = stage?.dataset.mode ?? ''
  const cap = document.querySelector('.lm-captions')
  const fail = (error) => ({
    rendered, started, ended: Date.now(),
    error,
    caption: cap
      ? {
          mode: cap.dataset.mode,
          line: cap.dataset.line,
          original: cap.dataset.original,
          progress: cap.dataset.progress
        }
      : null
  })
  // 暂停定位时音频与字幕由不同文档接收。旧行尚在时，就地等待一次变更，
  // 避免两次跨进程往返把原有 65 毫秒复读间隔拖成数秒。外层截止时间仍包含这段等待。
  function stale(error) {
    if (moving || rechecked || !cap?.parentElement) return fail(error)
    return new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {
        clearTimeout(timer)
        observer.disconnect()
        try {
          resolve(inspectStage({ id, requested, time, moving, baseline, plain, input, rechecked: true, started }))
        } catch (cause) { reject(cause) }
      })
      const timer = setTimeout(() => {
        observer.disconnect()
        resolve(fail(error))
      }, 65)
      observer.observe(cap.parentElement, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['data-line', 'data-progress', 'data-original']
      })
    })
  }
  const visible = (el) =>
    el?.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })
  if (rendered !== id || !visible(stage)) return fail('舞台未就绪或发生降级 ' + rendered)
  if (stage.querySelector('canvas[data-lm-pending]:not([inert] *)')) return fail('等待暂停定位绘制')
  const original = input?.main ?? (time >= 6 ? '山' : '空')
  if (plain && !Array.from(stage.querySelectorAll('div,span')).some(
    (n) => !n.closest('[inert]') && visible(n) && n.textContent.trim() === original &&
      n.getBoundingClientRect().width > 0 && n.getBoundingClientRect().height > 0
  )) return fail('纯文字回退未显示当前原词')
  if (!plain && id === 'machi' && !Array.from(stage.querySelectorAll('canvas')).some(
    (canvas) => !canvas.closest('[inert]') && visible(canvas) && canvas.clientWidth && canvas.clientHeight
  )) return fail('町景画布首帧不可见')
  // 代码编辑器等模组将原词封装在 Shadow DOM，宿主自身的 textContent 为空。
  const content = Array.from(stage.querySelectorAll('canvas,svg,iframe,img,span,div'))
  for (const host of content) {
    if (host.shadowRoot && !host.closest('[inert]'))
      content.push(...host.shadowRoot.querySelectorAll('canvas,svg,iframe,img,span,div'))
  }
  if (
    !content.some((n) => {
      if (n.closest('[inert]') || !visible(n)) return false
      if (n.matches('div,span') && !n.textContent?.trim() && getComputedStyle(n).backgroundImage === 'none')
        return false
      const b = n.getBoundingClientRect()
      return (
        b.width > 0 &&
        b.height > 0 &&
        b.right > 0 &&
        b.bottom > 0 &&
        b.left < innerWidth &&
        b.top < innerHeight
      )
    })
  )
    return fail('原渲染器无可见内容')
  const second = time >= 6
  if (
    !visible(cap) ||
    cap.dataset.mode !== id ||
    cap.dataset.requested !== requested ||
    cap.dataset.line !== (second ? '1' : '0') ||
    cap.dataset.original !== original
  )
    return stale(
      '主词未同步 ' + JSON.stringify(cap && [cap.dataset.mode, cap.dataset.line, cap.dataset.original])
    )
  const clock = Number.parseFloat(cap.dataset.progress)
  const start = second ? 6 : 1
  const end = second ? 20 : 5
  // 主词的时间以当前词为准。播放采样时直接反推同帧时刻。
  const splitAt = input?.wordSplit
  const from = splitAt && time >= splitAt ? splitAt : start
  const to = splitAt && time < splitAt ? splitAt : end
  const shownTime = from + ((to - from) * clock) / 100
  const ratio = (a, b) => Math.max(0, Math.min(100, (((moving ? shownTime : time) - a) * 100) / (b - a)))
  if (
    !Number.isFinite(clock) ||
    clock < 0 ||
    clock > 100 ||
    // 次句延长后，仍保持原 3 秒主词的定位容差（36 毫秒）。
    (!moving &&
      (Math.abs(clock - ratio(from, to)) > 1.2 || (second && Math.abs(shownTime - time) > 0.036)))
  )
    return stale('主词进度 ' + clock + ' / ' + ratio(from, to))
  const roles = input?.roles ?? (second
    ? { translation: ['高', '山', 8], romanization: ['ya', 'ma', 7.5], kana: ['や', 'ま', 7] }
    : { translation: ['天', '空', 4], romanization: ['so', 'ra', 3], kana: ['そ', 'ら', 2] })
  const tracks = Object.entries(roles).map(([role, words]) => ({ role, words, harmony: false }))
  if (input?.harmonyFrom && time >= input.harmonyFrom)
    tracks.push(...tracks.map(track => ({ ...track, harmony: true })))
  const shown = Array.from(cap.querySelectorAll('[data-companion]'))
  if (shown.length !== tracks.length)
    return fail('副轨行数 ' + shown.length + ' / ' + tracks.length + ' ' + shown.map(r => r.textContent).join('|'))
  const positions = []
  const progress = { original: clock }
  for (const { role, words: [left, right, split], harmony } of tracks) {
    const row = shown.find(el => el.dataset.companion === role && el.hasAttribute('data-harmony') === harmony)
    if (!visible(row) || row.textContent !== left + right)
      return fail(role + ' 正文异常 ' + row?.textContent)
    const parts = Array.from(row.querySelectorAll('[data-syllable]'))
    if (split && (parts.length !== 2 || parts[0].textContent !== left || parts[1].textContent !== right))
      return fail(role + ' 音节切分异常')
    if (row.clientWidth > 0 && row.scrollWidth > row.clientWidth + 2) return fail(role + ' 行宽溢出')
    const range = document.createRange()
    range.selectNodeContents(row)
    const b = range.getBoundingClientRect()
    if (
      b.width <= 0 ||
      b.height <= 0 ||
      b.top < -1 ||
      b.left < -1 ||
      b.right > innerWidth + 1 ||
      b.bottom > innerHeight + 1
    )
      return fail(role + ' 正文越界')
    if (
      positions.some(
        (other) =>
          Math.min(other.bottom, b.bottom) - Math.max(other.top, b.top) > 1.5 &&
          Math.min(other.right, b.right) - Math.max(other.left, b.left) > 1.5
      )
    )
      return fail(role + (harmony ? ' 和声' : ' 主唱') + ' 与其他副轨重叠 ' +
        [...positions, b].map(r => [Math.round(r.top), Math.round(r.bottom)].join('-')).join('/'))
    positions.push(b)
    const percentages = []
    for (const part of parts) {
      const raw = part.style.getPropertyValue('--progress').trim()
      const pct = Number.parseFloat(raw)
      if (!raw.endsWith('%') || !Number.isFinite(pct) || pct < 0 || pct > 100)
        return fail(role + ' 进度无效 ' + raw)
      percentages.push(pct)
      if (!visible(part)) return fail(role + ' 音节隐藏')
      const box = part.getBoundingClientRect()
      // 纯展示字幕通常禁用指针，仅探测命中区域时暂时恢复并立即还原。
      const saved = part.style.pointerEvents
      try {
        part.style.pointerEvents = 'auto'
        if (!part.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)))
          return fail(role + ' 音节被遮挡 ' + part.textContent)
      } finally {
        part.style.pointerEvents = saved
      }
    }
    // 重叠音节沿用原时长，在后一个音节真正开始时一次补齐前一个。
    const first = input?.overlap && time < split ? ratio(start, end) : ratio(start, split)
    const expected = split ? [first, ratio(split, end)] : parts.map(() => 100)
    if (percentages.some((v, i) => Math.abs(v - expected[i]) > 1.2))
      return fail(role + ' 进度 ' + percentages + ' / ' + expected)
    if (moving && percentages[0] + percentages[1] <= baseline[role][0] + baseline[role][1])
      return fail(role + ' 恢复后未推进 ' + percentages + ' / ' + baseline[role])
    progress[harmony ? 'harmony-' + role : role] = percentages
  }
  if (moving && (clock <= baseline.original || shownTime < time + 0.2 || shownTime >= end))
    return fail('恢复播放后有轨道未推进 ' + JSON.stringify(progress))
  // 保存相对坐标，宿主再用 iframe 的实际位置与缩放核对播放器控件。
  const bounds = {
    left: Math.min(...positions.map((b) => b.left)) / innerWidth,
    right: Math.max(...positions.map((b) => b.right)) / innerWidth,
    top: Math.min(...positions.map((b) => b.top)) / innerHeight,
    bottom: Math.max(...positions.map((b) => b.bottom)) / innerHeight
  }
  return { rendered, time: moving ? shownTime : time, shownTime, progress, bounds, started, ended: Date.now() }
}

// 长句专门检查软换行后首尾是否仍可见。逐个读取文字片段，避免只看外层容器。
function inspectLong({ expected, id }) {
  const panel = document.querySelector('.lm-captions')
  if (panel?.dataset.mode !== id || panel.dataset.original !== '空と山') return { error: '长句未切换' }
  const rects = []
  const lines = {}
  for (const [key, text] of Object.entries(expected)) {
    const row = panel.querySelector('[data-companion="' + key + '"]')
    if (!row?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || row.textContent !== text)
      return { error: '长句缺失 ' + key + ' ' + row?.textContent?.length }
    const range = document.createRange()
    range.selectNodeContents(row)
    const parts = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
    if (!parts.length || parts.some((r) => r.top < -1 || r.bottom > innerHeight + 1 ||
      r.left < -1 || r.right > innerWidth + 1)) return { error: '长句被裁切 ' + key }
    if (rects.length && Math.min(...parts.map((b) => b.top)) < Math.max(...rects.map((b) => b.bottom)) - 2)
      return { error: '长句叠行 ' + key }
    lines[key] = new Set(parts.map((b) => Math.round(b.top))).size
    rects.push(...parts)
  }
  return {
    lines,
    bounds: {
      left: Math.min(...rects.map((b) => b.left)) / innerWidth,
      right: Math.max(...rects.map((b) => b.right)) / innerWidth,
      top: Math.min(...rects.map((b) => b.top)) / innerHeight,
      bottom: Math.max(...rects.map((b) => b.bottom)) / innerHeight
    }
  }
}

const root = resolve(process.env.LIGHTMUSIC_TEST_BUILD || '.')
const dir = mkdtempSync(join(tmpdir(), '轻音副轨-'))
const profile = join(dir, 'profile')
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile,
  LIGHTMUSIC_TEST_WINDOWS: process.platform === 'win32' ? 'hidden' : 'visible'
}
delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL
const { args, desktop, software } = companionArgs(root, env)
const output = resolve('.scratch/runs')
mkdirSync(output, { recursive: true })
const report = { backend: { desktop }, rows: [] }
const save = () =>
  writeFileSync(join(output, 'folia-companions.json'), JSON.stringify(report, null, 2) + '\n')
let app
try {
  mkdirSync(profile)
  const file = join(dir, '同步')
  writeFileSync(file + '.wav', silence())
  writeFileSync(file + '.ttml', ttml)
  const inputs = stageFiles(dir)
  report.formats = inputs.map(f => f.name)
  assert.equal(new Set(report.formats).size, 28)
  assert.equal(inputs.length, 28)
  async function open(path) {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, path)
    await send({ type: 'openLyrics' })
  }
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {
        a: {
          id: 'a',
          title: '同步',
          artist: '测试',
          album: '',
          path: file + '.wav',
          filename: '同步.wav',
          duration: 24,
          format: 'WAV'
        }
      },
      lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: ['a'] }],
      prefs: {
        language: 'zh',
        followOS: false,
        autoCheckUpdates: false,
        style: 'normal',
        hotSearch: false,
        foliaRandom: false,
        onlineLyrics: false,
        wordByWord: true,
        simulateLyrics: false,
        furigana: true,
        translation: true,
        romaji: true,
        deskMode: 'dual',
        lyricHideOriginal: false,
        lyricReadingFirst: false,
        offset: 0,
        fade: 0,
        output: 'browser'
      }
    })
  )
  app = await electron.launch({ args, cwd: root, env, timeout: 45000 })
  await using appSession = ownApplication(app)
  const w = await appSession.firstWindow()
  const errors = []
  // 初始化失败可能重建后恢复，记录收到异常的阶段，不能一律归到最后一份文件。
  let phase = '启动播放器'
  let loading
  w.on('pageerror', (e) => errors.push(phase + ' ' + e.message))
  w.on('console', (m) => {
    if (loading && phase === '载入') {
      const marker = /^lm-stage-event (created|lyrics|hidden|linkProgram|drawArrays|drawElements|drawElementsInstanced|glOpen|glDone|html|parsed|painted|request|loaded|liveGL) (\d+)$/.exec(m.text())
      if (marker && loading.events.length < 24) loading.events.push([marker[1], Number(marker[2]) - loading.at])
      if (m.text().includes('Folia stage recreated')) loading.events.push(['reset', Date.now() - loading.at])
    }
    if (
      /Folia stage recreated|stage renderer failed|initialization failed|shader error|too many active webgl/i.test(
        m.text()
      )
    )
      errors.push(phase + ' ' + m.text())
  })
  w.setDefaultTimeout(10000)
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({ type: 'play', ids: ['a'], index: 0 })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system')?.dataset.clock) > 0.1)
  // 解码器首次报告时钟与主进程确认时长并非同一事件。等播放和歌词都就绪后再暂停、定位。
  await w.waitForFunction(async () => {
    const state = await window.light.initial()
    return state.playing && state.duration > 20 && state.lines.some((l) => l.roman === 'sora')
  })
  const pause = async () => {
    if ((await read()).playing) await send({ type: 'toggle' })
    await w.waitForFunction(async () => !(await window.light.initial()).playing)
  }
  await pause()
  const { session } = await read()
  await w
    .getByRole('button', { name: '打开播放页', exact: true })
    .first()
    .evaluate((el) => el.click())
  await w.waitForSelector('.lyric-scroll', { state: 'attached' })
  const platform = await app.evaluate(({ app }) => ({
    ozone: app.commandLine.getSwitchValue('ozone-platform'),
    display: !!process.env.DISPLAY,
    wayland: !!process.env.WAYLAND_DISPLAY
  }))
  report.backend = { desktop, ...platform, ...(await graphics(app, w)) }
  report.backend.viewport = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
  verifyMachine(report.backend)
  console.log('backend', report.backend)
  save()
  if (env.FOLIA_ARCH) assert.equal(report.backend.arch, env.FOLIA_ARCH)
  report.backend.softwareBudget = (await read()).softwareGraphics
  report.backend.cores = await w.evaluate(() => navigator.hardwareConcurrency)
  if (software || /SwiftShader/i.test(report.backend.renderer))
    assert.equal(report.backend.softwareBudget, true, 'SwiftShader 应使用软件渲染预算')
  if (process.platform === 'linux') {
    assert.equal(platform.ozone, desktop)
    if (desktop === 'wayland') assert.ok(!platform.display && platform.wayland)
  }
  // 合成器繁忙时动画回调可能停顿。按固定间隔核对真实音频时钟，不借用舞台时间或延长等待。
  const waitForClock = (time, moving = false) => w.waitForFunction(
    ({ time, moving, session }) => {
      const audio = document.querySelector('#audio-system')?.dataset
      if (!audio || Number(audio.session) !== session) return false
      const clock = Number(audio.clock)
      return moving ? clock > time : Math.abs(clock - time) < 0.02
    }, { time, moving, session }, { polling: 40, timeout: 10000 }
  )
  async function seek(time) {
    await send({ type: 'seek', time, session })
    await waitForClock(time)
  }
  const frame = w.locator('main > iframe.folia[data-stage-state=ready]')
  const media = () =>
    w.evaluate(async () => {
      const { playing, session, time, duration } = await window.light.initial()
      const clock = Number(document.querySelector('#audio-system')?.dataset.clock)
      return {
        clock,
        playing,
        session,
        time,
        duration,
        stage: document.querySelector('main > iframe.folia')?.dataset.stageState
      }
    })
  // 无 WebGL 的实测单列，仍核对每个入口的原词与全部副轨。不能把替代画面算作原动效。
  if (intelOnly || env.FOLIA_REQUIRE_WEBGL2 === '1') assert.ok(report.backend.pixels, '必须能实际绘制 WebGL2')
  const allowFallback = !report.backend.pixels && (desktop === 'mac-intel' || env.FOLIA_TEST_NO_GL === '1')
  if (report.backend.pixels) {
    await w.context().addInitScript(monitor)
    await w.context().addInitScript(traceEmbeddedStartup)
  }
  // 托管 Intel Mac 的软件绘制较慢，分段时固定清单次序。每段均运行全部歌词样本。
  const batch = env.FOLIA_INTEL_BATCH
  let targets = intelOnly ? webglModes
    : env.FOLIA_LOCAL_MODES && !env.CI ? env.FOLIA_LOCAL_MODES.split(',') : ids
  if (batch) {
    assert.equal(desktop, 'mac-intel')
    assert.ok(!intelOnly && report.backend.pixels && /^[1-4]$/.test(batch))
    const group = Number(batch)
    targets = ids.slice(Math.floor(ids.length * (group - 1) / 4), Math.floor(ids.length * group / 4))
    report.batch = group
  }
  // 补测与全量结果分开保存。保留町景的前后两个相邻场景和原来的文件交接顺序。
  if (env.FOLIA_MACHI_TRACE === '1') {
    report.machiTrace = true
    targets = ['sonnet', 'hanabi', 'machi', 'nebbia']
  }
  assert.ok(targets.every(id => ids.includes(id)))
  for (const requested of targets) {
    const id = allowFallback && needsWebGL2.has(requested) ? 'partita' : requested
    const plain = allowFallback && plainModes.has(id)
    const row = { id: requested, rendered: '', status: 'fail', samples: [], formats: [] }
    phase = '载入'
    try {
      await pause()
      const requestedAt = Date.now()
      loading = id.startsWith('mod:lizi-') ? { at: requestedAt, events: row.startup = [] } : null
      await send({ type: 'settings', patch: { style: requested } })
      await w.waitForFunction((mode) => window.light.initial().then(s => s.prefs.style === mode), requested)
      if (loading) loading.events.push(['pref', Date.now() - requestedAt])
      // 设置写入时旧舞台仍可能 ready。保持暂停，等目标实际挂载并完成首帧后再定位。
      const started = Date.now()
      const readyTimeout = id === 'machi' ? 21500 : 16500
      // 目标模式会先撤销旧舞台的 ready。每次读取当前文档，以免一直等待已卸载的 iframe。
      for (;;) {
        const handle = await frame.elementHandle({ timeout: readyTimeout })
        try {
          const host = await handle.contentFrame()
          if (host) {
            const ready = await host.evaluate(() => {
              const stage = document.querySelector('#stage')
              return {
                mode: stage?.dataset.mode,
                pending: !!stage?.querySelector('[data-folia-initializing]:not([inert] *)'),
                content: !!stage?.childElementCount
              }
            })
            row.rendered = ready.mode ?? ''
            if (ready.mode === id && !ready.pending && ready.content) break
          }
        } finally {
          await handle.dispose()
        }
        if (Date.now() - started >= readyTimeout) throw Error('目标舞台未就绪，当前实际模式 ' + row.rendered)
        await w.waitForTimeout(70)
      }
      loading = null
      row.readyMs = Date.now() - started
      row.requestMs = Date.now() - requestedAt
      assert.equal((await read()).playing, false, '舞台切换期间意外恢复播放')
      const trace = report.machiTrace && ['sonnet', 'machi'].includes(requested)
      if (trace) {
        const element = await frame.elementHandle({ timeout: 4000 })
        try {
          const doc = await element.contentFrame()
          assert.ok(doc)
          await doc.evaluate(() => {
            // 只保留长帧的数值。无需读取堆栈、用户文本或本机路径，也不包装实际 WebGL 调用。
            const rows = []
            if (!PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) return
            const append = entries => {
              for (const entry of entries) {
                const to = Math.round(performance.timeOrigin + entry.startTime + entry.duration)
                const cost = entry.scripts.map(s => s.duration)
                rows.push({
                  to, frameMs: Math.round(entry.duration), busyMs: Math.round(entry.blockingDuration),
                  longestScriptMs: Math.round(Math.max(0, ...cost)),
                  scriptMs: Math.round(cost.reduce((a, b) => a + b, 0)),
                  layoutMs: Math.round(entry.styleAndLayoutStart > 0 ? entry.startTime + entry.duration - entry.styleAndLayoutStart : 0)
                })
                if (rows.length > 32) rows.shift()
              }
            }
            const observer = new PerformanceObserver(list => append(list.getEntries()))
            observer.observe({ type: 'long-animation-frame' })
            window.__lmReadFrames = () => {
              append(observer.takeRecords())
              observer.disconnect()
              return rows
            }
          })
        } finally {
          await element.dispose()
        }
      }
      await using binding = companionStage()
      const probe = async (time, moving = false, input) => {
        const began = Date.now()
        const deadline = began + (row.samples.length || row.late?.length ? 2000 : 6500)
        const inspect = async host => {
          const sent = Date.now()
          const result = await host.evaluate(inspectStage, {
            id,
            requested,
            plain,
            input: input && {
              main: input.main, roles: input.roles, wordSplit: input.wordSplit,
              overlap: input.overlap, harmonyFrom: input.harmonyFrom
            },
            time,
            moving,
            baseline: moving ? row.samples.at(-1).progress : null
          })
          const received = Date.now()
          const { started, ended, ...sample } = result
          // 进程共享系统时钟。保留最慢单读在进入文档前、文档内、返回后三段耗时。
          if (trace && (!row.slowest || received - sent > row.slowest.total))
            row.read = { phase, sent, received }
          if (!row.slowest || received - sent > row.slowest.total) row.slowest = {
            total: received - sent, enter: started - sent, inspect: ended - started,
            return: received - ended, matched: !sample.error
          }
          return sample
        }
        const verify = (last) => {
          const { before, after } = last
          if (
            !last.error &&
            [before, after].some(
              (m) =>
                m.session !== session ||
                m.playing !== moving ||
                m.stage !== 'ready' ||
                !Number.isFinite(m.clock)
            )
          )
            last.error = '播放状态与采样目标不符'
          if (!last.error && !moving && [before, after].some((m) => Math.abs(m.clock - time) >= 0.02))
            last.error = '暂停定位不稳定'
          // 舞台允许在两个宿主时钟包之间插值。必须同时看到真实音频和绘制时钟前进。
          if (
            !last.error &&
            moving &&
            (before.clock < time + 0.3 ||
              after.clock < before.clock ||
              last.shownTime < before.clock - 0.12 ||
              last.shownTime > after.clock + 0.12)
          )
            last.error = '恢复播放时钟偏离 ' + last.shownTime.toFixed(3)
        }
        const missing = sample => {
          if (!row.missing) row.missing = { phase, ...sample }
        }
        let last
        do {
          last = await sampleCompanion({
            frame, stage: binding, moving, inspect, verify, missing, deadline, wait: ms => w.waitForTimeout(ms)
          })
          if (last.rendered != null) row.rendered = last.rendered
          const completed = Date.now()
          if (!last.error && completed >= deadline) last.error = '超过副轨采样时限'
          if (!last.error) {
            last.elapsed = completed - began
            delete last.error
            if (!input) row.samples.push({ ...last, moving })
            return last
          }
          if (last.caption === null) missing(last)
          if (completed + 65 >= deadline) break
          await w.waitForTimeout(65)
        } while (Date.now() < deadline)
        if (last.step) last.error += '（' + last.step + '，' + (Date.now() - began) + ' 毫秒）'
        row.failure = last
        // 仅在补测中，迟到但文字匹配的读数也记作失败。若仍能核对下一项，则继续采集文件证据。
        if (trace && !input && !moving && time !== 7 && last.rendered === requested &&
          last.error.startsWith('超过副轨采样时限') && last.step?.includes('内容已匹配')) {
          ;(row.late ??= []).push(phase + ' ' + last.error)
          return
        }
        if (!last.after) throw Error(last.error)
        throw Error(
          last.error +
            ' audio=' +
            last.before.clock +
            '→' +
            last.after.clock +
            ' playing=' +
            last.after.playing +
            ' stage=' +
            last.after.stage
        )
      }
      // 首句后只有 1 秒间奏。恢复播放前先固定在长句第 1 秒，避免慢帧跨出整句。
      for (const time of [2.5, 4.5, 6.5, 2.5, 7]) {
        phase = (row.samples.length === 3 ? '回跳 ' : '定位 ') + time
        await seek(time)
        await probe(time)
        if (process.env.FOLIA_LOCAL_SAMPLES === '1' && time === 4.5) {
          await w.screenshot({ path: join(output, 'folia-' + String(report.rows.length + 1) + '.png') })
        }
      }
      phase = '恢复播放'
      await send({ type: 'toggle' })
      await waitForClock(7.3, true)
      await probe(7, true)
      await pause()
      if (!allowFallback && webglModes.includes(requested)) {
        phase = '可见画布的 WebGL2 绘制'
        const element = await frame.elementHandle({ timeout: 4000 })
        try {
          const stage = await element.contentFrame()
          if (!stage) throw Error('舞台文档已失效')
          const until = Date.now() + 3500
          do {
            row.webglDraw = await hasStageDraw(stage)
            if (row.webglDraw) break
            await w.waitForTimeout(70)
          } while (Date.now() < until)
          assert.ok(row.webglDraw, '未检测到目标动效提交绘制')
        } finally {
          await element.dispose()
        }
      }
      phase = '长句换行'
      await seek(22)
      const handle = await frame.elementHandle({ timeout: 4000 })
      try {
        const host = await handle.contentFrame()
        const deadline = Date.now() + 3500
        do {
          row.long = await host.evaluate(inspectLong, { expected: long, id })
          if (!row.long.error) {
            const status = await handle.evaluate(companionHost, { bounds: row.long.bounds })
            row.long.error = status ? status.layout : '长句舞台已切换'
          }
          if (!row.long.error) break
          await w.waitForTimeout(70)
        } while (Date.now() < deadline)
        if (row.long.error) throw Error(row.long.error)
        if (process.env.FOLIA_LOCAL_SAMPLES === '1' && id === 'tune')
          await w.screenshot({ path: join(output, 'folia-long.png') })
      } finally {
        await handle.dispose()
      }
      // 短文件在 22 秒没有字幕。先确认长句回到第一句，再在同一时刻换文件。
      phase = '长句回跳'
      await seek(2.5)
      await probe(2.5)
      // 奇偶相邻的文件交接点相同。直接检查新正文，避免重复定位掩盖旧字幕残留。
      try {
        for (const [index, input] of inputs.entries()) {
          phase = input.name
          const result = { name: input.name, samples: [] }
          row.formats.push(result)
          try {
            await open(input.path)
            for (const time of index % 2 ? [4.5, 2.5] : [2.5, 4.5]) {
              if (result.samples.length || Math.abs((await media()).clock - time) >= 0.02) await seek(time)
              const sample = await probe(time, false, input)
              result.samples.push({ time, clock: sample.after.clock, elapsed: sample.elapsed, progress: sample.progress })
            }
          } catch (e) {
            result.error = e.message.split('\n')[0].slice(0, 230)
            console.log('未通过', requested, input.name, result.error)
            if (w.isClosed()) throw e
          }
        }
      } finally {
        phase = '恢复基准歌词'
        await open(file + '.ttml')
      }
      const bad = row.formats.filter(f => f.error)
      phase = '文件切换'
      if (bad.length) throw Error(bad.map(f => f.name + ' ' + f.error).join(' / '))
      if (row.late?.length) {
        phase = '基准超时'
        throw Error(row.late.join(' / '))
      }
      const unexpected = errors.filter(message => !plain ||
        !/initialization failed.*(requires WebGL|Error creating WebGL context)/i.test(message))
      if (unexpected.length) {
        phase = '舞台异常'
        throw Error(unexpected.join(' / '))
      }
      row.status = id !== requested ? 'fallback' : plain ? 'text' : 'pass'
    } catch (error) {
      row.media = await media().catch(() => null)
      if (!row.rendered)
        row.rendered = await w
          .frameLocator('main > iframe.folia')
          .locator('#stage')
          .getAttribute('data-mode', { timeout: 800 })
          .catch(() => '')
      let trace = ''
      if (phase === '载入' && id.startsWith('mod:lizi-')) {
        // 仅在失败已经确定后收集现场，不能靠诊断期的迟到绘制补记通过。
        const frames = w.frames().filter(f => f.url() === 'about:srcdoc')
        const states = await Promise.race([
          Promise.all(frames.map(f => f.evaluate(liziLoadState).catch(() => null))),
          new Promise(resolve => setTimeout(() => resolve(['无响应']), 800))
        ])
        trace = '子帧 ' + JSON.stringify(states.filter(Boolean)) + ' '
      }
      row.error =
        phase + ' ' + trace + [...new Set([error.message, ...errors])].join(' / ').split('\n')[0].slice(0, 400)
    }
    if (row.read) {
      const { sent, received, phase: readPhase } = row.read
      delete row.read
      const doc = w.frames().find(f => f.url().startsWith('light://folia'))
      const rows = await doc?.evaluate(() => window.__lmReadFrames?.()).catch(() => null)
      const overlaps = rows?.filter(r => r.to >= sent && r.to - r.frameMs <= received)
      const item = overlaps?.sort((a, b) => b.frameMs - a.frameMs)[0]
      row.timingTrace = { readPhase, supported: !!rows, count: overlaps?.length,
        frame: item && { ...item, to: undefined, endAfterReadStartMs: item.to - sent } }
    }
    errors.length = 0
    report.rows.push(row)
    save()
    console.log(report.rows.length, requested, row.rendered, row.status, row.error ?? '')
    if (w.isClosed()) throw Error('播放器意外关闭')
  }
  const failed = report.rows.filter((row) => row.status === 'fail')
  report.original = report.rows.filter((row) => row.status === 'pass').length
  if (report.original !== targets.length) console.log('原动效通过', report.original, '回退结果逐项另列')
  assert.equal(failed.length, 0, '未通过 ' + failed.map((row) => row.id).join(', '))
} catch (error) {
  report.error = error.message.split('\n')[0].slice(0, 400)
  throw error
} finally {
  save()
  // 连接异常时仍保留失败的场景与阶段，避免文件占用取代首个错误。
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  } catch (error) {
    console.error('副轨临时资料清理失败', error)
    process.exitCode = 1
  }
}
