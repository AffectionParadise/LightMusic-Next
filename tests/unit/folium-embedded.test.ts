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
async function adapt(name: string) {
  const { default: createPlugin } = await import(pluginPath)
  const file = resolve('third-party/folia/mods/lizi', name)
  return createPlugin().transform(readFileSync(file, 'utf8'), file) as string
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
  const tick = runInNewContext(`${declaration}\n${load}\n() => { ${update} }`, {
    ctx: { getTheme: () => theme, getLineIndex: () => current }, content: { lines },
    frame: { addEventListener: (_: string, fn: () => void) => { ready = fn } },
    send, keywordPayloadOf, initPayload: () => '歌词'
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
    ['init', '歌词'], ['kw', '甲'], ['kw', '乙'], ['kw', '甲'], ['kw', '甲'], ['kw', null]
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
    ctx, send, content, keywordReady: true, disposed: false, lastLive: 0,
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
  const start = code.indexOf('let spectrum = null;')
  const end = code.indexOf("send('live',", start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const getSpectrum = vi.fn().mockReturnValueOnce(new Uint8Array([1, 205, 255])).mockReturnValue(null)
  const from = (stage: string) => runInNewContext(`${need}\n() => { ${code.slice(start, end)} return spectrum }`, {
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
