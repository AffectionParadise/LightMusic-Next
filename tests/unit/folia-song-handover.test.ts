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

it('町景软件招牌减少纹理上传，硬件仍保留原尺寸和过滤', async () => {
  const { code } = await upstream('machi/engine/lyricScreen.ts')
  const start = code.indexOf('const canvas = isSoftwarePlayback()')
  const end = code.indexOf('return { canvas, texture,', start)
  expect(start).toBeGreaterThan(0)
  const make = runInNewContext('(software) => { const isSoftwarePlayback = () => software; ' +
    code.slice(start, end) + 'return {canvas, texture} }', {
    THREE: { CanvasTexture: class {}, LinearFilter: 'linear' }, TEXTURE_WIDTH: 1280,
    half: 435, createCanvas: (width: number, height: number) => ({ width, height })
  })
  expect(make(true)).toMatchObject({
    canvas: { width: 640, height: 436 }, texture: { generateMipmaps: false, minFilter: 'linear' }
  })
  expect(make(false)).toMatchObject({
    canvas: { width: 1280, height: 870 }, texture: { anisotropy: 8 }
  })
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
