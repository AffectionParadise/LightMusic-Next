import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createFoliumLyrics } from '../../src/folia/foliumLyrics'

const startup = '../../src/folia/visualizerStartup.mjs'
const file = 'third-party/folia/mods/community/wenflash/client.mjs'
const source = readFileSync(file, 'utf8')
const line = (text: string, translation: string) => ({
  fullText: text, translation, startTime: 1, endTime: 5,
  words: [{ text, startTime: 1, endTime: 5 }]
})

async function mount(software: boolean) {
  const { adaptVisualizerStartup } = await import(startup)
  const code = adaptVisualizerStartup(source, file)
  const begin = code.indexOf('const DEFAULTS =')
  const end = code.indexOf('export default function activate')
  expect(begin).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(begin)
  let now = 0, time = 2.5
  const engine = {
    setSong: vi.fn(), update: vi.fn(), setPalette: vi.fn(), setTheme: vi.fn(), dispose: vi.fn()
  }
  const createWenflashEngine = vi.fn(() => engine)
  const element = () => ({ style: {}, appendChild: vi.fn(), remove: vi.fn() })
  const mountWenflash = runInNewContext(code.slice(begin, end) + '\nmountWenflash', {
    createWenflashEngine, document: { createElement: element },
    fallbackColors: () => ({ palette: ['#fff'] }),
    performance: { now: () => now }, setTimeout: vi.fn()
  })
  let draw = () => {}
  const onFrame = (callback: () => void) => { draw = callback; return vi.fn() }
  const initial = {
    seed: 'a', song: { title: '曲名' }, lines: [line('风', '風')],
    lyricTime: { get: () => time }, onFrame, onResize: () => vi.fn(), onChange: () => vi.fn()
  }
  const session = createFoliumLyrics(initial)
  const dispose = await mountWenflash({}, element(), software ? session.context : initial)
  now = 400
  return {
    engine, createWenflashEngine, dispose, draw,
    seek(seconds: number) { time = seconds },
    replace(lines: typeof initial.lines) { session.commit({ ...initial, lines }) }
  }
}

it('文闪同曲原位换词，暂停在同一毫秒也重画新原词和翻译', async () => {
  const { draw, engine, createWenflashEngine, dispose, replace, seek } = await mount(true)
  draw()
  expect(createWenflashEngine).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ textureResolution: 0.5 }))
  expect(engine.update).toHaveBeenLastCalledWith(2500)
  replace([line('新', '旧译')])
  replace([line('新', '新译')])
  expect(engine.setSong).not.toHaveBeenCalled()
  draw()
  expect(engine.setSong).toHaveBeenCalledOnce()
  expect(engine.setSong.mock.calls[0][0]).toMatchObject({
    title: '曲名', lines: [{ text: '新', translation: '新译', words: [{ startMs: 1000, endMs: 5000 }] }]
  })
  expect(engine.update).toHaveBeenCalledTimes(2)
  expect(engine.update).toHaveBeenLastCalledWith(2500)
  expect(engine.setSong.mock.invocationCallOrder[0]).toBeLessThan(engine.update.mock.invocationCallOrder[1])
  draw()
  expect(engine.update).toHaveBeenCalledTimes(2)
  replace([line('新', '另一译文')])
  seek(4.5)
  draw()
  expect(engine.setSong.mock.calls[1][0].lines[0].translation).toBe('另一译文')
  expect(engine.update).toHaveBeenLastCalledWith(4500)
  replace([])
  seek(2.5)
  draw()
  expect(engine.setSong.mock.calls[2][0].lines).toEqual([])
  expect(engine.update).toHaveBeenLastCalledWith(2500)
  expect(createWenflashEngine).toHaveBeenCalledOnce()
  dispose()
  replace([line('迟', '晚')])
  draw()
  expect(engine.dispose).toHaveBeenCalledOnce()
  expect(engine.setSong).toHaveBeenCalledTimes(3)
})

it('文闪独立引擎复用同曲同色片尾，切换配色和交叠曲目时重建', async () => {
  const { adaptVisualizerStartup } = await import(startup)
  const engine = 'third-party/folia/mods/community/wenflash/vendor/wenflash-engine.mjs'
  const code = adaptVisualizerStartup(readFileSync(engine, 'utf8'), engine) as string
  const start = code.indexOf('  commitSongContext(e, n) {')
  const end = code.indexOf('\n  }', start)
  expect(start).toBeGreaterThan(0)
  const options = { paused: true, songSeed: 3, theme: { ink: 4 }, coverColors: ['白'], program: '旧' }
  const drawOverlay = vi.fn(), drawCredits = vi.fn(), clearScenes = vi.fn()
  const renderer = runInNewContext('({' + code.slice(start, end + 4) + '})', {
    isSoftwarePlayback: () => true, Ti: vi.fn(), yn: () => false
  })
  Object.assign(renderer, { options, songSwap: { active: false }, lastWidth: 300, lastHeight: 150,
    clearScenes, drawOverlay, drawCredits })
  const song = { seed: 3, theme: { ink: 4 }, coverColors: ['白'], program: '新' }
  renderer.commitSongContext(song)
  expect(options.program).toBe('新')
  expect(clearScenes).toHaveBeenCalledOnce()
  expect(drawCredits).not.toHaveBeenCalled()
  expect(drawOverlay).not.toHaveBeenCalled()
  renderer.commitSongContext({ ...song, coverColors: ['黑'] })
  expect(drawCredits).toHaveBeenCalledOnce()
  renderer.songSwap.active = true
  renderer.commitSongContext({ ...song, coverColors: ['黑'] })
  expect(drawOverlay).toHaveBeenCalledTimes(2)
  expect(drawCredits).toHaveBeenCalledTimes(2)
})

it('未接管的文闪仍使用上游画质和初始歌词', async () => {
  const { draw, createWenflashEngine, engine, dispose } = await mount(false)
  draw()
  expect(createWenflashEngine).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    textureResolution: 1.5, song: expect.objectContaining({ lines: [expect.objectContaining({ text: '风' })] })
  }))
  expect(engine.setSong).not.toHaveBeenCalled()
  dispose()
})

it('文闪上游锚点缺失或重复时中止构建', async () => {
  const { adaptVisualizerStartup } = await import(startup)
  const key = 'const song = toZiluxSong(ctx, staticIndex);'
  expect(() => adaptVisualizerStartup(source.replace(key, ''), file)).toThrow()
  expect(() => adaptVisualizerStartup(source + key, file)).toThrow()
})

it('文闪在软件模式下排队期间换稿或卸载，不再提交过期的场景', async () => {
  const { adaptVisualizerStartup } = await import(startup)
  const engine = 'third-party/folia/mods/community/wenflash/vendor/wenflash-engine.mjs'
  const code = adaptVisualizerStartup(readFileSync(engine, 'utf8'), engine) as string
  const start = code.indexOf('if (this.lmPendingSong')
  const draw = code.slice(code.lastIndexOf('  renderOnce() {', start), code.indexOf('\n  }', start) + 4)
  const frames: Array<() => void> = []
  const queue = {
    request: (_view: unknown, _gl: unknown, work: () => void) => frames.push(work), cancel: vi.fn()
  }
  const record = vi.fn()
  const renderer = runInNewContext(`({
    app: { canvas: { isConnected: true }, renderer: { gl: {}, render: record } },
    renderFrame() {}, options: { paused: true }, ${draw}
  })`, { isSoftwarePlayback: () => true, pausedFrames: () => queue, record })
  renderer.renderOnce()
  renderer.lmPendingSong = 2
  frames.shift()!()
  expect(record).not.toHaveBeenCalled()
  renderer.lmPendingSong = null
  renderer.renderOnce()
  frames.shift()!()
  expect(record).toHaveBeenCalledOnce()
  renderer.renderOnce()
  renderer.destroyed = true
  frames.shift()!()
  expect(record).toHaveBeenCalledOnce()
  expect(code).toContain('if (!e) this.lmPaint?.cancel()')
  expect(code).toContain('this.lmPaint?.cancel();\n    const e = yn() ? performance.now() : 0, n = this.sceneCache.size;')
})

it.each([true, false])('文闪软件模式 %s 同曲换词只提交最新一稿，硬件保留原绘制顺序', async software => {
  const { adaptVisualizerStartup } = await import(startup)
  const engine = 'third-party/folia/mods/community/wenflash/vendor/wenflash-engine.mjs'
  const source = readFileSync(engine, 'utf8')
  const code = adaptVisualizerStartup(source, engine) as string
  const pending = code.indexOf('if (this.lmPendingSong')
  const draw = code.slice(code.lastIndexOf('  renderOnce() {', pending), code.indexOf('\n  }', pending) + 4)
  const swap = code.slice(code.lastIndexOf('  async function J() {', code.indexOf('target.lmPendingSong = Y')), code.indexOf('  function ee()', code.indexOf('target.lmPendingSong = Y')))
  const submissions: number[] = []
  const resolvers: Array<() => void> = []
  const state = {
    isSoftwarePlayback: () => software, performance, w: false, C: 1, B: 0, E: 0,
    yn: () => false, l: {}, G: {}, A: () => ({}), z: () => ({}), time: 2.5,
    record: () => submissions.push(state.time),
    enqueue: () => new Promise<void>(resolve => resolvers.push(resolve))
  }
  const { change, renderer } = runInNewContext(`
    const c = {
      options: {paused: true}, app: {canvas:{isConnected:true}, renderer:{render:record}},
      renderFrame() {}, setTuning(){this.renderOnce()}, setSongMetadata(){this.renderOnce()},
      swapSong(){this.renderOnce(); return enqueue()},
      ${draw}
    }
    ${swap}
    ;({change:J, renderer:c})`, state)
  const earlier = change()
  state.C++
  const latest = change()
  state.time = 4.5
  renderer.renderOnce()
  resolvers[0]!()
  await earlier
  expect(state.B).toBe(0)
  if (software) expect(submissions).toEqual([])
  resolvers[1]!()
  await latest
  expect(state.B).toBe(2)
  expect(submissions).toHaveLength(software ? 1 : 8)
  expect(submissions.at(-1)).toBe(4.5)
  renderer.renderOnce()
  expect(submissions).toHaveLength(software ? 2 : 9)
})
