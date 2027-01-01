import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const startup = '../../src/folia/visualizerStartup.mjs'
const root = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/'

// 仅从锁定的随包源码读取目标模块，执行真实适配后的方法，避免用本地实现替身掩盖缓存问题。
async function upstream(name: string) {
  const file = root + name
  const source = execFileSync('tar', ['-xOf', 'third-party/folia/folia-v0.8.6.tar.gz', file],
    { windowsHide: true, encoding: 'utf8' }).replaceAll('\r\n', '\n')
  const { adaptVisualizerStartup } = await import(startup)
  const adapt = (text: string) => adaptVisualizerStartup(text, file) as string
  return { source, adapt, code: adapt(source) }
}

it('相同首句、行数和分词仍区分后续原词、读音与时刻，等价快照共用内容键', async () => {
  const { source, adapt, code } = await upstream('songHandover.ts')
  const body = code.slice(code.indexOf('const hashWordSegments'), code.indexOf('export interface VisualizerSongCommit'))
  const key = runInNewContext(stripTypeScriptTypes(body.replace('export const', 'const')) + '\ngetLyricsSignature')
  const first = { fullText: '同', startTime: 0, words: [] }
  const second = { fullText: '天', startTime: 1, words: [{ text: '天', startTime: 1 }] }
  const lines = [first, second]
  expect(key([])).toBe('')
  expect(key(structuredClone(lines))).toBe(key(lines))
  for (const patch of [{ fullText: '云' }, { startTime: 2 }, { roman: 'a' }, { words: [{ text: '天', startTime: 1.2 }] }])
    expect(key([first, { ...second, ...patch }])).not.toBe(key(lines))
  expect(() => adapt(source + source)).toThrow()
})

it('町景暂停定位一帧内交付新行，不能取消其他重绘请求或影响连续播放', async () => {
  const { code } = await upstream('machi/createMachiRuntime.ts')
  const direct = code.slice(code.indexOf('if (targetChanged) {'), code.indexOf("} else if (target.kind === 'line' && !this.clock.paused)"))
  const request = runInNewContext('(function (paused, software, wantsFrame) {\n' +
    'const target = 3, targetChanged = true, isSoftwarePlayback = () => software\n' +
    'const state = { clock: { paused }, wantsFrame }; (function () { ' + direct + '} }).call(state)\n' +
    'return [state.boardTarget, state.wantsFrame] })')
  expect(request(true, true, false)).toEqual([3, false])
  expect(request(true, true, true)).toEqual([3, true])
  expect(request(false, true, false)).toEqual([3, true])
  expect(request(true, false, false)).toEqual([3, false])
})

it('町景软件换词时跳过值相同的镜头调校，真正修改仍唤醒绘制', async () => {
  const { code } = await upstream('machi/createMachiRuntime.ts')
  const body = code.slice(code.indexOf('    setTuning(tuning: MachiTuning)'), code.indexOf('    setRenderQuality('))
  let software = true
  const scene = runInNewContext(stripTypeScriptTypes('class Scene {\n' + body + '\n}\nnew Scene()'), {
    isSoftwarePlayback: () => software, qualityKey: () => 'same'
  })
  const tuning = { scene: 'station', motion: 2, quality: { adaptive: true } }
  const wake = vi.fn()
  Object.assign(scene, {
    tuning, wake, camera: { setCustom: vi.fn(), setMotion: vi.fn() }, customView: () => null
  })
  scene.setTuning(structuredClone(tuning))
  expect(wake).not.toHaveBeenCalled()
  scene.setTuning({ ...tuning, motion: 3 })
  expect(wake).toHaveBeenCalledOnce()
  software = false
  scene.setTuning(structuredClone(scene.tuning))
  expect(wake).toHaveBeenCalledTimes(2)
})

it('町景暂停换词只更新招牌，换歌、切景、播放和硬件路径照常设置天气及颜色', async () => {
  const { source, adapt, code } = await upstream('machi/createMachiRuntime.ts')
  const method = code.slice(code.indexOf('    swapSong(song: MachiSongContext)'), code.indexOf('    setTheme(theme:'))
  let software = true
  const reset = runInNewContext(stripTypeScriptTypes('class Scene {\n' + method + '\n}\nnew Scene()'), {
    isSoftwarePlayback: () => software, buildMachiLightningTimes: (lines: string[]) => lines,
    resolveMachiSceneId: () => 'konbini', resolveMachiPalette: () => 'blue', MACHI_SCENES: { konbini: {} }
  })
  const swapSong = vi.fn(), setTarget = vi.fn(), weather = vi.fn(), wake = vi.fn()
  const next = { seed: 'a', lines: ['新'] }
  Object.assign(reset, {
    song: { seed: 'a' }, targetSceneId: 'konbini', paused: true, fadePhase: 'idle',
    stage: { swapSong }, blend: { setTarget }, refreshEnvironmentTarget: weather, wake,
    boardTarget: '旧', sceneContent: (palette: string) => palette
  })
  reset.swapSong(next)
  expect(swapSong).toHaveBeenCalledWith(next, 'blue')
  expect(reset.lightningTimes).toBe(next.lines)
  expect(reset.boardTarget).toBeNull()
  expect(reset.wantsFrame).toBe(true)
  expect(wake).toHaveBeenCalledOnce()
  expect(weather).not.toHaveBeenCalled()
  expect(setTarget).not.toHaveBeenCalled()
  reset.swapSong({ ...next, seed: 'b' })
  reset.paused = false
  reset.swapSong(reset.song)
  reset.paused = true
  reset.fadePhase = 'fading'
  reset.swapSong(reset.song)
  reset.fadePhase = 'idle'
  software = false
  reset.swapSong(reset.song)
  expect(weather).toHaveBeenCalledTimes(4)
  expect(setTarget).toHaveBeenCalledTimes(4)
  expect(() => adapt(source.replace('this.stage.swapSong(song,', 'changed('))).toThrow()
})

it('町景软件招牌减少纹理上传，硬件仍保留原尺寸和过滤', async () => {
  const { code } = await upstream('machi/engine/lyricScreen.ts')
  const start = code.indexOf('const canvas = isSoftwarePlayback()')
  const end = code.indexOf('return { canvas, texture,', start)
  expect(start).toBeGreaterThan(0)
  const getContext = vi.fn()
  const make = runInNewContext('(software) => { const isSoftwarePlayback = () => software; ' +
    code.slice(start, end) + 'return {canvas, texture} }', {
    THREE: { CanvasTexture: class {}, LinearFilter: 'linear' }, TEXTURE_WIDTH: 1280,
    half: 435, createCanvas: (width: number, height: number) => ({ width, height, getContext })
  })
  expect(make(true)).toMatchObject({
    canvas: { width: 640, height: 436 }, texture: { generateMipmaps: false, minFilter: 'linear' }
  })
  expect(getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true })
  expect(make(false)).toMatchObject({
    canvas: { width: 1280, height: 870 }, texture: { anisotropy: 8 }
  })
  expect(getContext).toHaveBeenCalledOnce()
})

it.each([true, false])('波光软件模式 %s 的背景刷新独立于歌词，静止时仍可流动', async software => {
  const file = 'third-party/folia/mods/community/wave-light/client.mjs'
  const source = readFileSync(file, 'utf8')
  const { adaptVisualizerStartup } = await import(startup)
  const code = adaptVisualizerStartup(source, file) as string
  const frame = code.slice(code.indexOf('    let lastWave ='), code.indexOf('    const startAnimation ='))
  const size = code.slice(code.indexOf('    const resizeCanvas ='), code.indexOf('\n    };', code.indexOf('    const resizeCanvas =')) + 7)
  const draw = vi.fn()
  const cv = { width: 0, height: 0 }
  let paused = true
  const step = runInNewContext('let dpr; ' + size + '\nresizeCanvas();\n' + frame + '\nframe', {
    window: { devicePixelRatio: 2 }, ctx: { isPaused: () => paused }, cv, width: 800, height: 600,
    draw, disposed: false, requestAnimationFrame: vi.fn(), isSoftwarePlayback: () => software
  })
  expect(cv).toEqual(software ? { width: 400, height: 300 } : { width: 1400, height: 1050 })
  for (const time of [0, 66, 125]) step(time)
  paused = false
  for (const time of [143, 192]) step(time)
  expect(draw.mock.calls.flat()).toEqual(software ? [0, 125, 192] : [0, 66, 125, 143, 192])
  expect(() => adaptVisualizerStartup(source.replace('let dpr = Math.min', 'let dpr = Math.max'), file)).toThrow()
})

it('字潮软件画布的尺寸、绘制与辉光共用像素比，缺失任一入口就停止构建', async () => {
  const file = 'third-party/folia/mods/community/zichao/stage.mjs'
  const source = readFileSync(file, 'utf8')
  const { adaptVisualizerStartup } = await import(startup)
  const code = adaptVisualizerStartup(source, file) as string
  expect(code.match(/const dpr = isSoftwarePlayback\(\) \? 0\.5/g)).toHaveLength(3)
  expect(() => adaptVisualizerStartup(source.replace('const dpr =', 'let dpr ='), file)).toThrow()
})

it('町景同一行号换稿，不能把旧字形写回新槽，未完成的上一句转场不再生效', async () => {
  const { source, adapt, code } = await upstream('machi/engine/lyricScreen.ts')
  const content = { matchers: [], palette: {} }
  const paints: string[] = []
  const methods = code.slice(code.indexOf('    setContent('), code.indexOf('    private apply('))
  const screen = runInNewContext(stripTypeScriptTypes('class Screen {\n' + methods + '\n}') + '\nnew Screen()', {
    SWITCH_SECONDS: 0.3, performance,
    layoutMachiBoardLine: (line: { fullText: string }) => ({ text: line.fullText }),
    buildWordColorRangesFromMatchers: () => [],
    paintMachiBoard: (_canvas: unknown, data: { layout: { text: string } }) => paints.push(data.layout.text)
  })
  screen.pool = Array.from({length: 3}, () => ({ texture: {}, key: '', usedAt: 0 }))
  screen.apply = (slot: unknown) => { screen.slot = slot }
  const target = { kind: 'line', index: 0 }
  screen.setContent(content)
  screen.show(target, [{ fullText: '旧' }], true)
  screen.pendingSlot = screen.pool[1]
  screen.setContent(content)
  expect(screen.pendingSlot).toBeNull()
  screen.show(target, [{ fullText: '新' }], false)
  expect(paints).toEqual(['旧', '新'])
  expect(screen.slot.layout.text).toBe('新')
  expect(() => adapt(source.replace('this.target = null;', ''))).toThrow()
})

it.each(['konbini', 'station', 'kowloon'])('町景 %s 仅在底图信息未变化时复用静态招牌', async scene => {
  const { code } = await upstream('machi/scenes/' + scene + '/' + scene + 'Signs.ts')
  const start = code.indexOf('        const previous = this.content;')
  const body = code.slice(start, code.indexOf('\n        }', start) + 10)
  const view = { screen: { resetLyrics: vi.fn() }, content: null }
  const set = runInNewContext(stripTypeScriptTypes('(function set(content) {' + body + '\nreturn "paint"})'))
  const a = { song: { title: '歌', seed: 'a', lines: ['旧'] }, theme: {}, icons: [] }
  const b = { ...a, song: { ...a.song, lines: ['新'] } }
  expect(set.call(view, a)).toBe('paint')
  expect(set.call(view, b)).toBeUndefined()
  expect(view.content).toBe(b)
  expect(view.screen.resetLyrics).toHaveBeenCalledOnce()
  for (const patch of [{ theme: { name: '月' } }, { icons: ['sun'] }, { font: { weight: 600 } }, { song: { ...a.song, seed: 'b' } }]) {
    view.content = null
    set.call(view, b)
    expect(set.call(view, { ...a, ...patch })).toBe('paint')
  }
})

it('花笺软件绘制在同一时刻更换计划，解绑旧订阅且仅重排一次', async () => {
  const file = 'third-party/folia/mods/community/huajian/client.mjs'
  const { adaptVisualizerStartup } = await import(startup)
  const code = adaptVisualizerStartup(readFileSync(file, 'utf8'), file) as string
  const body = code.slice(code.indexOf('const incoming = ctx.readStageLines'), code.indexOf("if (quality() === 'eco' && !dirty"))
  const off = vi.fn()
  const previous = { detach: vi.fn() }
  const updated = { onUpdate: vi.fn() }
  const state = {
    ctx: { readStageLines: () => latest, lyricTime: { get: () => 4.5 } },
    attachLyrics: vi.fn(() => updated), applyPlan: vi.fn(), offUpdate: off,
    handle: previous, scenes: { rebuild: vi.fn() }, particles: { onSeek: vi.fn() },
    activeLines: ['旧'], lastTime: 4.5, clock: 4.5
  }
  const latest = ['新']
  const draw = runInNewContext('() => {' + body + '}', state)
  draw()
  draw()
  expect(off).toHaveBeenCalledOnce()
  expect(previous.detach).toHaveBeenCalledOnce()
  expect(state.attachLyrics).toHaveBeenCalledWith(latest)
  expect(state.scenes.rebuild).toHaveBeenCalledOnce()
  expect(state.applyPlan).toHaveBeenCalledOnce()
  expect(state.particles.onSeek).toHaveBeenCalledWith(4.5)
  expect(state.handle).toBe(updated)
})
