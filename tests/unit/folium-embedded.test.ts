import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createLiziSession } from '../../src/folia/liziSession'

// 执行实际构建钩子的返回值，避免只验证适配器文本却没有命中注册路径。
const pluginPath = '../../third-party/folia/build-renderer.mjs'
const line = { startTime: 1, endTime: 2, fullText: '一', words: [
  { startTime: 1, endTime: 2, text: '一', syllables: [{ startTime: 1, endTime: 2, text: '一' }] }
] }
// 大型动效清单随测试模块加载，每项用例仍使用新的插件实例执行实际转换。
const { default: createPlugin } = await import(pluginPath)
async function adapt(name: string) {
  const file = resolve('third-party/folia/mods/lizi', name)
  return createPlugin().transform(readFileSync(file, 'utf8'), file) as string
}

function initializer(code: string) {
  const begin = code.indexOf('const initialize =')
  return code.slice(begin, code.indexOf('container.appendChild(root);', begin))
}

it('旧舞台只在文档就绪、换行、回拖、配色改变和清空时传递关键词', async () => {
  const code = await adapt('lizi-614-portal/client.mjs')
  const declaration = code.match(/let keywordLine,.*?;/)?.[0]
  const load = code.match(/frame\.addEventListener\('load',[\s\S]*?once: true \}\);/)?.[0]
  const start = code.indexOf('const lyricIndex = ctx.getLineIndex();')
  const update = code.slice(start, code.indexOf('} catch {}', start))
  const lines = [{ text: '甲' }, { text: '乙' }]
  let current = 0, theme = { wordColors: ['red'] }
  const keywordPayloadOf = vi.fn(line => line.text)
  const send = vi.fn()
  let ready!: () => void
  const content = { lines }
  const tick = runInNewContext(`${declaration}\n${initializer(code)}\n${load}\n() => { ${update} }`, {
    ctx: { getTheme: () => theme, getLineIndex: () => current, readLiziSong: () => content,
      lyricTime: { get: () => 0.3 }, isPaused: () => true, liziResetsClock: false }, content,
    frame: { addEventListener: (_: string, fn: () => void) => { ready = fn } },
    send, keywordPayloadOf, initPayload: () => ({ lines })
  })
  tick()
  expect(send).not.toHaveBeenCalled()
  ready()
  for (let i = 0; i < 120; i++) tick()
  current = 1
  tick()
  current = 0
  tick()
  theme = { wordColors: ['blue'] }
  tick()
  current = -1
  tick()
  tick()
  expect(keywordPayloadOf).toHaveBeenCalledTimes(4)
  expect(send.mock.calls).toEqual([
    ['tick', { time: 0.3, playing: false }], ['init', { lines, playing: false }],
    ['kw', '甲'], ['kw', '乙'], ['kw', '甲'], ['kw', '甲'], ['kw', null]
  ])
})

it('仅支持重置歌曲的动态舞台复用上下文，独立提交两侧的歌词快照', () => {
  const first = { lines: [line], song: { title: '甲' }, seed: 'a', staticMode: false, subscribe: vi.fn() }
  const next = { ...first, song: { title: '乙' }, lines: [{ ...line, fullText: '二' }], seed: 'b' }
  const id = 'lizi-674-neon-alley'
  expect(createLiziSession('lizi-581-spatial-glass', first)).toBeUndefined()
  expect(createLiziSession(id, { ...first, staticMode: true })).toBeUndefined()
  const main = createLiziSession(id, first)!
  const preview = createLiziSession(id, first)!
  const original = main.context.readLiziSong()
  expect(Object.isFrozen(original)).toBe(true)
  main.commit({ ...first, song: { ...first.song }, lines: structuredClone(first.lines) })
  expect(main.context.readLiziSong()).toBe(original)
  const lines = structuredClone(first.lines)
  lines[0].words[0].syllables[0].endTime = 1.8
  main.commit({ ...first, lines })
  expect(main.context.readLiziSong()).not.toBe(original)
  main.commit(next)
  expect(main.context.readLiziSong()).toMatchObject({ song: next.song, lines: next.lines })
  expect(preview.context.readLiziSong()).toMatchObject({ song: first.song, lines: first.lines })
  main.commit(first)
  expect(main.context.readLiziSong()).not.toBe(original)
  expect(main.context.subscribe).toBe(first.subscribe)
})

it('前后切歌清空上一首的节拍、峰值统计和关键词，重复绘制不重发初始化', async () => {
  const code = await adapt('lizi-582-tunnel/client.mjs')
  const begin = code.indexOf('const next = ctx.readLiziSong')
  const end = code.indexOf('const lyricIndex', begin)
  const update = code.slice(begin, code.lastIndexOf('try {', end))
  const first = { lines: [line], song: { title: '甲' }, seed: 'a', staticMode: false, isPaused: () => true }
  const stage = createLiziSession('lizi-582-tunnel', first)!
  const send = vi.fn()
  const { context: ctx } = stage
  const tick = runInNewContext(`
    let content = ctx.readLiziSong()
    let lastLive = 22, lastBeatAt = 19, beatIndex = 7, bassAverage = 0.9, keywordLine = 1;
    ${initializer(code)}
    () => {
      ${update}
      return { lastLive, lastBeatAt, beatIndex, bassAverage, keywordLine }
    }`, { ctx, send, seconds: 0.3, keywordReady: true, initPayload: ctx.readLiziSong })
  tick()
  expect(send).not.toHaveBeenCalled()
  stage.commit({ ...first, song: { title: '乙' } })
  expect(tick()).toEqual({ lastLive: -Infinity, lastBeatAt: -Infinity, beatIndex: 0, bassAverage: 0.2, keywordLine: undefined })
  tick()
  stage.commit(first)
  tick()
  expect(send.mock.calls).toMatchObject([
    ['tick', { time: 0.3, playing: false }], ['init', { song: { title: '乙' }, playing: false }],
    ['tick', { time: 0.3, playing: false }], ['init', { song: { title: '甲' }, playing: false }]
  ])
})

it.each(['shared/bridge.mjs', 'lizi-614-portal/client.mjs'])('%s 停绘时只发送当前歌曲的有效频段', async name => {
  const code = await adapt(name)
  const begin = code.indexOf('ctx.onLiziSignal?.(')
  const snippet = code.slice(begin, code.indexOf('ctx.onFrame(', begin))
  const content = {}
  const send = vi.fn()
  const ctx = {
    getDisplay: () => ({ showText: true }), readLiziSong: vi.fn(() => content),
    audio: { getBands: () => ({ bass: 1, lowMid: 0, mid: 0.5, vocal: 0, treble: 0.5 }) },
    onLiziSignal: vi.fn()
  }
  runInNewContext(snippet, {
    ctx, send, content, keywordReady: true, disposed: false, lastLive: 0, needsSpectrum: false,
    state: { started: true, lastLive: 0 }, clamp: (v: number) => v
  })
  const relay = ctx.onLiziSignal.mock.calls[0][0]
  expect(relay(115)).toBe(true)
  expect(relay(120)).toBe(false)
  ctx.readLiziSong.mockReturnValueOnce({})
  expect(relay(245)).toBe(false)
  expect(send.mock.calls).toEqual([['live', { playing: true, bpm: 120, level: 0.4, bass: 1, mid: 0.5, treble: 0.5 }]])
})

it('隧道停绘时按当前进度更新一次场景，恢复时只有原回调链且不积压时间', async () => {
  const code = await adapt('lizi-582-tunnel/stage.mjs')
  const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
  const drawing = html.slice(html.indexOf('var last = performance.now();'), html.indexOf('function renderWorld(dt)'))
  const start = html.indexOf('addEventListener("message", function (ev)')
  const listener = html.slice(start, html.indexOf('\n  });', start) + 6)
  const parent = {}, document = { hidden: false }
  const state = { playing: true, t: 5, frames: 0 }
  let now = 0
  let receive!: (event: object) => void
  const queued: Array<(now: number) => void> = []
  const renderWorld = vi.fn(), onLine = vi.fn()
  runInNewContext(`${drawing}\n${listener}\nrequestAnimationFrame(frame)`, {
    S: state, parent, document, THREE_OK: true, gotInit: true, curIdx: 5, idxAt: Math.floor,
    onLine, renderWorld, updateHud() {}, reportErr(error: Error) { throw error },
    performance: { now: () => now }, Date: { now: () => now },
    addEventListener(_: string, fn: typeof receive) { receive = fn },
    requestAnimationFrame(fn: (now: number) => void) { queued.push(fn) }
  })
  const signal = (time: number, age = 0, source = parent) => receive({
    source, data: { __c100: 1, type: 'live', payload: { playing: true, lmRedraw: { time, sent: now - age } } }
  })
  queued.shift()!(now = 10)
  now = 125
  signal(6.2)
  expect(state.t).toBe(6.2)
  expect(onLine).toHaveBeenCalledWith(6)
  expect(renderWorld).toHaveBeenLastCalledWith(0.05)
  signal(8)
  queued.shift()!(now = 126)
  expect(renderWorld).toHaveBeenCalledTimes(2)
  expect(queued).toHaveLength(1)
  queued.shift()!(now = 141)
  expect(state.t).toBeCloseTo(6.216)
  now = 245
  signal(10, 100)
  signal(11, 0, {})
  signal(Infinity)
  document.hidden = true
  signal(12)
  document.hidden = false
  state.playing = false
  signal(13)
  expect(state.playing).toBe(false)
  expect(renderWorld).toHaveBeenCalledTimes(3)
  state.playing = true
  signal(1.5)
  expect(state.t).toBe(1.5)
  expect(renderWorld).toHaveBeenCalledTimes(4)
  expect(queued).toHaveLength(1)
})

it('霓虹雨巷复用同一画布的标题纹理，换画布或作者时才重建', async () => {
  const html = await neonHtml()
  const texture = vi.fn(() => ({ dispose: vi.fn() }))
  const fragment = html.slice(html.indexOf('var lastHudMesh'), html.indexOf('\n}', html.indexOf('function setHudText(')) + 2)
  const update = runInNewContext(`let hudMesh; ${fragment}
    (mesh, artist) => { hudMesh = mesh; setHudText('甲', artist) }`, { hudTexture: texture })
  const first = { material: { map: null } }
  update(first, '乙')
  update(first, '乙')
  expect(texture).toHaveBeenCalledTimes(1)
  update(first, '丙')
  expect(texture.mock.results[0].value.dispose).toHaveBeenCalledTimes(1)
  update({ material: { map: null } }, '丙')
  expect(texture).toHaveBeenCalledTimes(3)
})

async function neonHtml(): Promise<string> {
  const code = await adapt('lizi-674-neon-alley/stage.mjs')
  return JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, ''))
}

it('歌词回填不会擦除封面，换图、清空和重试时忽略迟到的加载结果', async () => {
  const html = await neonHtml()
  const fragment = html.slice(html.indexOf('var coverRevision'),
    html.indexOf('\n}', html.indexOf('function updateCoverShowcase(')) + 2)
  const fallback = vi.fn(), drawImage = vi.fn()
  const images: { onload: () => void; onerror: () => void }[] = []
  const draw = { drawImage, fillRect() {}, strokeRect() {}, createLinearGradient: () => ({ addColorStop() {} }) }
  const update = runInNewContext(`let coverLoadedUrl = '', coverTex = {};
    ${fragment}
    updateCoverShowcase`, {
    coverCanvas: { width: 64, getContext: () => draw }, drawCoverFallback: fallback,
    Image: class { constructor() { images.push(this) } onload() {} onerror() {} },
    SONG: { name: '甲' }, ACCENT: [0, 1, 2]
  })
  update('A')
  images[0].onload()
  update('A')
  expect(fallback).toHaveBeenCalledTimes(1)
  update('B')
  update('A')
  images[1].onload()
  images[1].onerror()
  expect(drawImage).toHaveBeenCalledTimes(1)
  expect(fallback).toHaveBeenCalledTimes(3)
  images[2].onerror()
  update('A')
  expect(images).toHaveLength(4)
  update('')
  images[3].onload()
  expect(drawImage).toHaveBeenCalledTimes(1)
})

it('共享桥保留频谱舞台的数值数组，纯频段舞台不展开字节数组，静音不复用旧帧', async () => {
  const code = await adapt('shared/bridge.mjs')
  const need = code.match(/const needsSpectrum = .*?;/)?.[0]
  const reader = code.slice(code.indexOf('function readSpectrum()'), code.indexOf('let backgroundTime ='))
  const start = code.indexOf('const spectrum = needsSpectrum')
  const end = code.indexOf("send('live',", start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const getSpectrum = vi.fn().mockReturnValueOnce(new Uint8Array([1, 205, 255])).mockReturnValue(null)
  const from = (stage: string) => runInNewContext(`${need}\n${reader}\n() => { ${code.slice(start, end)} return spectrum }`, {
    config: { html: readFileSync('third-party/folia/mods/lizi/' + stage + '/stage.mjs', 'utf8') },
    ctx: { audio: { getSpectrum } }
  })
  expect(from('lizi-674-neon-alley')()).toBeNull()
  expect(getSpectrum).not.toHaveBeenCalled()
  const spectrum = from('lizi-581-spatial-glass')
  expect(spectrum()).toEqual([1, 205, 255])
  expect(spectrum()).toBeNull()
  expect(getSpectrum).toHaveBeenCalledTimes(2)
})

it.each(['lizi-582-tunnel', 'lizi-614-portal', 'lizi-674-neon-alley', 'lizi-581-spatial-glass'])(
  '%s 两个相隔 80 毫秒的中继包抵达时有轻微抖动，仍各绘制一次，恢复后不连画', async id => {
    const code = await adapt(id + '/stage.mjs')
    const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
    const start = html.indexOf('var lastDraw = performance.now()')
    const end = html.indexOf('if (position !== undefined) {', start)
    const gate = html.match(/if \(redraw && [^\n]+\) requestSignal\(redraw\);/)?.[0]
    const cancel = html.match(/if \(ev\.source === parent && [^\n]+\) cancelSignal\(\);/)?.[0]
    expect(start).toBeGreaterThan(0)
    expect(end).toBeGreaterThan(start)
    expect(gate).toBeTruthy()
    expect(cancel).toBeTruthy()
    let now = 0
    const draw = vi.fn(), request = vi.fn()
    const timers = new Map<number, () => void>()
    const events = new Map<string, () => void>()
    let counter = 0
    const schedule = vi.fn((fn: () => void, _wait: number) => {
      timers.set(++counter, fn)
      return counter
    })
    const state = { playing: true }
    const dispatch = runInNewContext(`${html.slice(start, end)} draw(now, position) }
      (redraw, type = "live") => {
        if (!redraw && type === "live") return frame(performance.now());
        const d = { type }, ev = { source: parent };
        ${cancel}
        ${gate}
      }`, {
      S: state, document: { hidden: false }, parent: {}, Date: { now: () => now },
      setTimeout: schedule, clearTimeout: (id: number) => timers.delete(id),
      addEventListener: (type: string, fn: () => void) => events.set(type, fn),
      performance: { now: () => now }, nowMs: () => now, window: { performance: true },
      draw, requestAnimationFrame: request, gotInit: true, THREE_OK: true, glReady: true, GL_OK: true,
      readySent: true, initSeen: true, renderer: {}, scene: {}, camera: {}
    })
    now = 121
    dispatch({ sent: 120, time: 1 })
    now = 196
    dispatch({ sent: 196, time: 1.076 })
    now = 200.5
    dispatch({ sent: 200, time: 1.08 })
    expect(draw.mock.calls).toEqual([[121, 1], [200.5, 1.08]])
    expect(request).not.toHaveBeenCalled()
    now = 204
    dispatch()
    now = 218
    dispatch()
    expect(request).toHaveBeenCalledTimes(2)
    expect(draw).toHaveBeenCalledTimes(3)
    now = 294
    dispatch({ sent: 280, time: 1.16 })
    expect(draw).toHaveBeenCalledTimes(3)
    now = 326
    dispatch({ sent: 300, time: 1.18 })
    now = 392
    dispatch({ sent: 380, time: 1.26 })
    expect(draw).toHaveBeenCalledTimes(4)
    expect(timers.size).toBe(1)
    now = 405
    dispatch()
    expect(timers.size).toBe(0)

    // 玻璃视窗实测首包延迟 58 毫秒，源间隔 120 毫秒，抵达间隔约 61 毫秒。
    now = 580
    dispatch({ sent: 522, time: 1.4 })
    now = 642
    dispatch({ sent: 642, time: 1.52 })
    expect(draw).toHaveBeenLastCalledWith(580, 1.4)
    expect(schedule).toHaveBeenLastCalledWith(expect.any(Function), 18)
    now = 660
    const pending = timers.get(counter)!
    timers.delete(counter)
    pending()
    expect(draw).toHaveBeenLastCalledWith(660, 1.52)
    expect(request).toHaveBeenCalledTimes(3)
    now = 862
    dispatch({ sent: 804, time: 1.74 })
    now = 924
    dispatch({ sent: 924, time: 1.86 })
    const previous = timers.get(counter)!
    now += 2
    dispatch({ sent: 926, time: 1.88 })
    expect(timers.size).toBe(1)
    now = 942
    previous()
    expect(draw).toHaveBeenLastCalledWith(862, 1.74)
    timers.get(counter)!()
    timers.delete(counter)
    expect(draw).toHaveBeenLastCalledWith(942, 1.88)
    for (const action of ['tick', 'init', 'pagehide', 'visibilitychange', 'webglcontextlost', '过期', '暂停']) {
      now += 200
      dispatch({ sent: now - 58, time: 2 })
      now += 62
      dispatch({ sent: now, time: 2.12 })
      const delayed = timers.get(counter)!
      expect(timers.size).toBe(1)
      if (action === '暂停') state.playing = false
      else if (action === '过期') now += 100
      else if (events.has(action)) events.get(action)!()
      else dispatch(null, action)
      now += 18
      timers.delete(counter)
      delayed()
      expect(draw.mock.lastCall?.[1]).toBe(2)
    }
    // 传送门双画布实测墙钟相隔 79 毫秒，宿主单调时钟已满足 80 毫秒，实际收包相隔 79.4 毫秒。
    now += 200
    const at = now
    dispatch({ sent: at, issuedAt: 2000, time: 4 })
    now += 79.4
    dispatch({ sent: at + 79, issuedAt: 2080, time: 4.08 })
    expect(draw.mock.calls.slice(-2)).toEqual([[at, 4], [now, 4.08]])
    // 反向误差也不能让不足 80 毫秒的发送取得连续补绘资格。
    now += 79.8
    dispatch({ sent: at + 159, issuedAt: 2159, time: 4.159 })
    expect(draw.mock.lastCall?.[1]).toBe(4.08)
    expect(timers.size).toBe(0)

    // 合成停顿期间只对新鲜的首包提前绘制。子帧已更新、短时重复或恢复回调都不能连画。
    now += 16
    dispatch()
    draw.mockClear()
    now += 39
    dispatch({ sent: now, time: 5, early: true })
    now += 1
    dispatch({ sent: now - 40, time: 5, early: true })
    expect(draw).not.toHaveBeenCalled()
    dispatch({ sent: now, time: 5.04, early: true })
    expect(draw).toHaveBeenCalledExactlyOnceWith(now, 5.04)
    now += 2
    dispatch()
    now += 44
    dispatch({ sent: now, time: 5.086, early: true })
    expect(draw).toHaveBeenCalledTimes(1)
    expect(timers.size).toBe(0)
    dispatch()
    expect(draw).toHaveBeenCalledTimes(2)
    now += 100
    dispatch({ sent: now - 58, time: 5.186, early: true })
    expect(draw).toHaveBeenLastCalledWith(now, 5.186)
  }
)

it.each(['lizi-582-tunnel', 'lizi-614-portal', 'lizi-674-neon-alley', 'lizi-581-spatial-glass'])(
  '%s 持续停绘时最多留一个 GPU 完成标记，恢复后只提交最新位置', async id => {
    const code = await adapt(id + '/stage.mjs')
    const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
    const start = html.indexOf('var lastDraw = performance.now()')
    const end = html.indexOf('if (position !== undefined) {', start)
    const gl = {
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, WAIT_FAILED: 3, isContextLost: vi.fn(() => false),
      fenceSync: vi.fn<() => object | null>(() => ({})), clientWaitSync: vi.fn(() => 2),
      flush: vi.fn(), deleteSync: vi.fn()
    }
    let now = 0
    const draw = vi.fn(), request = vi.fn()
    const events = new Map<string, () => void>()
    const gate = html.match(/if \(ev\.source === parent && [^\n]+\) resetSignalBudget\(\);/)?.[0]
    expect(gate).toBeTruthy()
    const dispatch = runInNewContext(`${html.slice(start, end)} draw(now, position) }
      type => {
        const d = { type }, ev = { source: parent };
        ${gate}
        if (type === "frame") frame(performance.now());
        if (type === "live") requestSignal({ sent: Date.now(), time: Date.now() / 1000 });
      }`, {
      draw, parent: {}, Date: { now: () => now }, performance: { now: () => now }, nowMs: () => now,
      window: { performance: true }, requestAnimationFrame: request, renderer: { getContext: () => gl },
      addEventListener: (type: string, fn: () => void) => events.set(type, fn)
    })
    const pulse = (ms: number, type = 'live') => { now += ms; dispatch(type) }
    for (let i = 0; i < 10; i++) pulse(100)
    expect(draw).toHaveBeenCalledTimes(10)
    expect(gl.fenceSync).not.toHaveBeenCalled()
    pulse(100)
    const first = gl.fenceSync.mock.results[0].value
    for (let i = 0; i < 15; i++) pulse(100)
    expect(gl.clientWaitSync).toHaveBeenCalledTimes(15)
    expect(gl.clientWaitSync).toHaveBeenLastCalledWith(first, 0, 0)
    expect(draw).toHaveBeenCalledTimes(11)
    expect(gl.flush).toHaveBeenCalledTimes(1)
    gl.clientWaitSync.mockReturnValueOnce(4)
    pulse(100)
    expect(draw).toHaveBeenLastCalledWith(2700, 2.7)
    expect(gl.deleteSync).toHaveBeenCalledWith(first)
    expect(gl.flush).toHaveBeenCalledTimes(2)
    expect(request).not.toHaveBeenCalled()
    pulse(20, 'frame')
    expect(request).toHaveBeenCalledTimes(1)
    expect(gl.deleteSync).toHaveBeenCalledTimes(2)
    for (const type of ['tick', 'init', 'visibilitychange', 'pagehide', 'webglcontextlost']) {
      pulse(120)
      pulse(1000)
      const sync = gl.fenceSync.mock.results.at(-1)?.value
      if (events.has(type)) events.get(type)!()
      else dispatch(type)
      expect(gl.deleteSync).toHaveBeenLastCalledWith(sync)
    }
    gl.clientWaitSync.mockReturnValueOnce(gl.WAIT_FAILED)
    pulse(120)
    pulse(1000)
    pulse(120)
    const count = gl.fenceSync.mock.calls.length
    pulse(120)
    expect(gl.fenceSync).toHaveBeenCalledTimes(count)
    expect(draw).toHaveBeenLastCalledWith(now, now / 1000)
    pulse(20, 'frame')
    gl.fenceSync.mockReturnValueOnce(null)
    pulse(120)
    pulse(1000)
    pulse(120)
    expect(gl.fenceSync).toHaveBeenCalledTimes(count + 1)
    expect(draw).toHaveBeenLastCalledWith(now, now / 1000)
  }
)

it('玻璃视窗补绘按两次实际绘制的间隔推进，常规帧和长时间挂起仍限制步长', async () => {
  const code = await adapt('lizi-581-spatial-glass/stage.mjs')
  const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
  const start = html.indexOf('var dt = (now - lastNow)', html.indexOf('function drawStage(now, position)'))
  const end = html.indexOf('if (S.playing && (now - lastTickAt)', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const step = runInNewContext(`(now, position) => { ${html.slice(start, end)} return dt }`, { lastNow: 0 })
  expect(step(120, 0)).toBeCloseTo(0.12)
  expect(step(210, 1)).toBeCloseTo(0.09)
  expect(step(226)).toBeCloseTo(0.016)
  expect(step(326)).toBeCloseTo(0.06)
  expect(step(1400, 2)).toBeCloseTo(0.06)
  expect(step(1390, 2)).toBe(0)
})

it('玻璃视窗重建前的补绘使用本次频谱副本，读取失败时不保留峰值', async () => {
  const code = await adapt('shared/bridge.mjs')
  const reader = code.slice(code.indexOf('function readSpectrum()'), code.indexOf('let backgroundTime ='))
  const begin = code.indexOf('ctx.onLiziSignal?.(')
  const hooks = code.slice(begin, code.indexOf('ctx.onFrame(', begin))
  const bytes = new Uint8Array([12, 128, 211])
  const send = vi.fn()
  const ctx = {
    getDisplay: () => ({ showText: true }), onLiziSignal: vi.fn(),
    audio: {
      getBands: () => ({ bass: 0.1, lowMid: 0, mid: 0.5, vocal: 0, treble: 0.5 }),
      getSpectrum: vi.fn().mockReturnValueOnce(bytes).mockImplementation(() => { throw Error('已关闭') })
    }
  }
  runInNewContext(reader + hooks, {
    ctx, content: ctx, send, needsSpectrum: true, disposed: false, state: { started: true, lastLive: 0 },
    clamp: (n: number) => n
  })
  const relay = ctx.onLiziSignal.mock.calls[0][0]
  const redraw = { time: 12, sent: 1000 }
  expect(relay(120, redraw)).toBe(true)
  bytes.fill(0)
  expect(send.mock.calls[0][1]).toMatchObject({ spectrum: [12, 128, 211], lmRedraw: redraw })
  expect(relay(250, redraw)).toBe(true)
  expect(send.mock.calls[1][1].spectrum).toBeNull()
})
